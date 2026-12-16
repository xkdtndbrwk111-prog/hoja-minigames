package main

import (
	"bytes"
	"crypto/hmac"
	"crypto/tls"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/netip"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"hoja-engine-probe/internal/poolcontrol"
)

type controlConfig struct {
	Bind          string `json:"bind"`
	Cert          string `json:"cert"`
	Key           string `json:"key"`
	ControlSecret string `json:"controlSecret"`
	ReceiptDir    string `json:"receiptDir"`
}
type controlService struct {
	// Candidate class backend; existing single-room path remains the default.
	class *hockeyClassControl
	reusable bool
	executeMu sync.Mutex
	h        *matchHost
	cfg      controlConfig
	secret   []byte
	nonces   *poolcontrol.NonceCache
	receipts *controlReceipts
	ln       net.Listener
	srv      *http.Server
	rateMu   sync.Mutex
	window   time.Time
	requests int
}

func strictDecode(b []byte, v any) error {
	d := json.NewDecoder(bytes.NewReader(b))
	d.DisallowUnknownFields()
	if e := d.Decode(v); e != nil {
		return e
	}
	if d.Decode(new(any)) != io.EOF {
		return errors.New("trailing JSON")
	}
	return nil
}
func controlBind(bind string) (netip.Addr, error) {
	h, p, e := net.SplitHostPort(bind)
	if e != nil {
		return netip.Addr{}, e
	}
	ip, e := netip.ParseAddr(h)
	n, ne := strconv.Atoi(p)
	if e != nil || !ip.Is4() || !ip.IsPrivate() || ne != nil || n < 1024 || n > 65535 || strconv.Itoa(n) != p {
		return netip.Addr{}, errors.New("invalid control bind")
	}
	return ip, nil
}
func writableControlDir(dir string) error {
	f, e := os.CreateTemp(dir, ".control-write-probe-")
	if e != nil {
		return e
	}
	name := f.Name()
	defer os.Remove(name)
	if _, e = f.Write([]byte{0}); e != nil {
		f.Close()
		return e
	}
	if e = f.Sync(); e != nil {
		f.Close()
		return e
	}
	if e = f.Close(); e != nil {
		return e
	}
	if e = os.Remove(name); e != nil {
		return e
	}
	return syncDir(dir)
}
func overlapsDir(a, b string) bool {
	a, e := filepath.EvalSymlinks(a)
	if e != nil {
		return true
	}
	b, e = filepath.EvalSymlinks(b)
	if e != nil {
		return true
	}
	inside := func(x, y string) bool {
		rel, e := filepath.Rel(x, y)
		return e != nil || rel == "." || (!strings.HasPrefix(rel, ".."+string(os.PathSeparator)) && rel != "..")
	}
	return inside(a, b) || inside(b, a)
}
func openControl(h *matchHost, file string) (*controlService, error) {
	if h.pool == nil || h.store == nil {
		return nil, errors.New("control requires pool and result store")
	}
	st, e := os.Stat(file)
	if e != nil || !st.Mode().IsRegular() || st.Mode().Perm()&0077 != 0 {
		return nil, errors.New("unsafe control config")
	}
	raw, e := os.ReadFile(file)
	if e != nil || len(raw) > 8192 {
		return nil, errors.New("control config unavailable")
	}
	var cfg controlConfig
	if strictDecode(raw, &cfg) != nil {
		return nil, errors.New("invalid control config")
	}
	ip, e := controlBind(cfg.Bind)
	if e != nil || ip.String() != h.pool.ident.Endpoint.IP || cfg.Bind == net.JoinHostPort(h.pool.ident.Endpoint.IP, strconv.Itoa(h.pool.ident.Endpoint.Port)) {
		return nil, errors.New("control bind mismatch")
	}
	secret, e := base64.StdEncoding.DecodeString(cfg.ControlSecret)
	if e != nil || len(secret) != 32 || hmac.Equal(secret, h.pool.key) {
		return nil, errors.New("invalid control secret")
	}
	if cfg.ReceiptDir == "" || filepath.Clean(cfg.ReceiptDir) == filepath.Clean(h.store.dir) {
		return nil, errors.New("invalid receipt directory")
	}
	keyInfo, e := os.Stat(cfg.Key)
	if e != nil || !keyInfo.Mode().IsRegular() || keyInfo.Mode().Perm()&0077 != 0 {
		return nil, errors.New("unsafe control private key")
	}
	pair, e := tls.LoadX509KeyPair(cfg.Cert, cfg.Key)
	if e != nil || len(pair.Certificate) == 0 {
		return nil, errors.New("invalid control certificate")
	}
	leaf, e := x509.ParseCertificate(pair.Certificate[0])
	if e != nil || leaf.VerifyHostname(ip.String()) != nil || time.Now().Before(leaf.NotBefore) || !time.Now().Before(leaf.NotAfter) {
		return nil, errors.New("invalid control certificate")
	}
	receipts, e := openControlReceipts(cfg.ReceiptDir)
	if e != nil {
		return nil, e
	}
	if overlapsDir(receipts.dir, h.store.dir) || writableControlDir(receipts.dir) != nil || writableControlDir(h.store.dir) != nil {
		return nil, errors.New("control storage unavailable")
	}
	nonces, e := poolcontrol.NewNonceCache(1024)
	if e != nil {
		return nil, e
	}
	ln, e := net.Listen("tcp4", cfg.Bind)
	if e != nil {
		return nil, e
	}
	c := &controlService{h: h, cfg: cfg, secret: secret, receipts: receipts, nonces: nonces, ln: ln, reusable: os.Getenv("HOJA_REUSABLE_HOST_CANDIDATE")=="1"}
	c.srv = &http.Server{Handler: c.handler(), TLSConfig: &tls.Config{MinVersion: tls.VersionTLS12, Certificates: []tls.Certificate{pair}}, ReadHeaderTimeout: 3 * time.Second, ReadTimeout: 5 * time.Second, WriteTimeout: 10 * time.Second, IdleTimeout: 10 * time.Second, MaxHeaderBytes: 8192}
	return c, nil
}
func (c *controlService) close() { _ = c.srv.Close(); _ = c.ln.Close() }
func (c *controlService) start(admin net.Listener) {
	go func() {
		if e := c.srv.ServeTLS(c.ln, "", ""); e != nil && e != http.ErrServerClosed {
			_ = admin.Close()
		}
	}()
}
func (c *controlService) handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		_, hasOrigin := r.Header["Origin"]
		if r.Method != "POST" || r.URL.Path != poolcontrol.Path || r.URL.RawQuery != "" || r.Host != c.cfg.Bind || hasOrigin {
			http.Error(w, "forbidden", 403)
			return
		}
		for k := range r.Header {
			lk := strings.ToLower(k)
			if lk == "forwarded" || strings.HasPrefix(lk, "x-forwarded-") || strings.HasPrefix(lk, "proxy-") || lk == "x-real-ip" || lk == "via" {
				http.Error(w, "forbidden", 403)
				return
			}
		}
		c.rateMu.Lock()
		now := time.Now()
		if now.Sub(c.window) >= time.Second {
			c.window = now
			c.requests = 0
		}
		c.requests++
		allowed := c.requests <= 32
		c.rateMu.Unlock()
		if !allowed {
			http.Error(w, "unavailable", 429)
			return
		}
		raw, e := io.ReadAll(http.MaxBytesReader(w, r.Body, 65536))
		if e != nil {
			http.Error(w, "forbidden", 403)
			return
		}
		q, e := poolcontrol.Verify(raw, c.secret, c.h.pool.ident.ID, c.h.boot, now)
		if e != nil || c.nonces.Accept(q, now) != nil {
			http.Error(w, "forbidden", 403)
			return
		}
		status, payload := c.execute(q)
		response, e := poolcontrol.SignBoundResponse(c.secret, q, status, payload)
		if e != nil {
			http.Error(w, "unavailable", 503)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(response)
	})
}

type controlHostStatus struct {
	HostBoot    string `json:"hostBoot"`
	SessionID   string `json:"sessionId"`
	Reservation *struct {
		ReservationID  string `json:"reservationId"`
		PriorSessionID string `json:"priorSessionId"`
		SetupDigest    string `json:"setupDigest"`
	} `json:"reservation"`
	Phase         string            `json:"phase"`
	Round         int               `json:"round"`
	StartAt       *float64          `json:"startAt"`
	AdmissionOpen bool              `json:"admissionOpen"`
	Roster        []json.RawMessage `json:"roster"`
	Connected     int               `json:"connected"`
}

func (c *controlService) status() (controlHostStatus, error) {
	var s controlHostStatus
	r, e := c.h.call("teacherStatus", "", nil)
	if e != nil || !r.OK || json.Unmarshal(r.Body, &s) != nil || s.HostBoot != c.h.boot || !safeSessionID.MatchString(s.SessionID) {
		return s, errors.New("host status unavailable")
	}
	return s, nil
}
func object(v any) json.RawMessage { b, _ := json.Marshal(v); return b }
// Extra scoped admission is an isolated opt-in; legacy game modes and the
// verified Bubble/Hockey host are not promoted by this candidate.
func extraScopedEnabled(game string, seats int) bool {
 return os.Getenv("HOJA_EXTRA_SCOPED_CANDIDATE")=="1"&&seats<=22&&(game=="infinite-stairs"||game=="fish-bread"||game=="dance")&&validExtraGame(game,seats)
}
func scopedControlEnabled(game string,seats int) bool {
 return os.Getenv("HOJA_SCOPED_ADMISSION_CANDIDATE")=="1"&&(game=="puzzle-bubble"||extraScopedEnabled(game,seats))
}
func (c *controlService) execute(q poolcontrol.Request) (string, json.RawMessage) {
	c.executeMu.Lock();defer c.executeMu.Unlock()
	if c.class != nil { return c.class.execute(q, c.receipts) }
	if q.Action == "capabilities" {
		if string(q.Payload) != "{}" {
			return "rejected", object(map[string]any{})
		}
		if c.h.gameID!="puzzle-bubble"{duration:=map[string]int{"infinite-stairs":40000,"fish-bread":120000,"dance":63000}[c.h.gameID];if duration==0{return "rejected",object(map[string]any{})};return "ok",object(map[string]any{"schema":1,"games":[]string{c.h.gameID},"modes":map[string]bool{"individual":true},"maxClasses":1,"maxSeats":c.h.capacity,"maxRounds":1,"formats":[]string{"single"},"cancelWaiting":false,"end":false,"rematch":false,"resultAck":true,"durationMs":duration})}
		return "ok", object(map[string]any{"schema": 1, "games": []string{"puzzle-bubble"}, "linkedRoster": true, "modes": map[string]bool{"individual": true, "class": true, "team": false}, "maxClasses": 2, "maxSeats": c.h.capacity, "maxRounds": 1, "formats": []string{"single"}, "cancelWaiting": false, "end": false, "rematch": false, "resultAck": true})
	}
	if status, payload, found := c.receipts.check(q); found {
		return status, payload
	}
	if q.Action == "cancel-waiting" {
		return "unsupported", object(map[string]any{})
	}
	if q.Action == "results" || q.Action == "resultAck" {
		session, e := c.receipts.recoveryBinding(q.ReservationID)
		if e != nil {
			return "rejected", object(map[string]any{})
		}
		var v struct {
			ResultID string `json:"resultId"`
			Digest   string `json:"digest,omitempty"`
		}
		if strictDecode(q.Payload, &v) != nil || v.ResultID != session+"-1" {
			return "rejected", object(map[string]any{})
		}
		c.h.mu.Lock()
		record, e := c.h.store.read(v.ResultID)
		if e != nil {
			c.h.mu.Unlock()
			return "unavailable", object(map[string]any{})
		}
		if q.Action == "results" {
			if v.Digest != "" {
				c.h.mu.Unlock()
				return "rejected", object(map[string]any{})
			}
			b, e := os.ReadFile(filepath.Join(c.h.store.dir, v.ResultID+".json"))
			c.h.mu.Unlock()
			if e != nil || len(b) > 100000 {
				return "unavailable", object(map[string]any{})
			}
			payload := object(map[string]any{"recordJson": string(b), "resultId": record.ResultID, "sessionId": record.SessionID, "digest": record.Digest})
			if len(payload) > 131072 {
				return "unavailable", object(map[string]any{})
			}
			return "ok", payload
		}
		c.h.mu.Unlock()
		if v.Digest != record.Digest {
			return "rejected", object(map[string]any{})
		}
		return c.receipts.transact(q, func() (string, json.RawMessage) {
			c.h.mu.Lock()
			defer c.h.mu.Unlock()
			if c.h.store.ack(v.ResultID, v.Digest) != nil {
				return "quarantined", nil
			}
			return "ok", object(map[string]any{"accepted": true})
		})
	}
	s, e := c.status()
	if e != nil {
		return "unavailable", object(map[string]any{})
	}
	if q.Action == "status" {
		if string(q.Payload) != "{}" {
			return "rejected", object(map[string]any{})
		}
		if s.Reservation != nil && s.Reservation.ReservationID != q.ReservationID {
			if !c.reusable||(c.h.gameID!="puzzle-bubble"&&!(extraScopedEnabled(c.h.gameID,c.h.capacity)&&os.Getenv("HOJA_EXTRA_SCOPED_REARM_CANDIDATE")=="1"))||!safeSessionID.MatchString(q.ReservationID)||c.receipts.knownReservation(q.ReservationID)||s.Phase!="finished"{
				return "rejected", object(map[string]any{})
			}
			c.h.mu.Lock()
			record,err:=c.h.store.read(s.SessionID+"-1")
			var ack []byte
			if err==nil{ack,err=os.ReadFile(filepath.Join(c.h.store.dir,s.SessionID+"-1.ack"))}
			if err!=nil||string(ack)!=record.Digest{c.h.mu.Unlock();return "rejected",object(map[string]any{})}
			reply,err:=c.h.callLocked("rearm","",object(map[string]string{"sessionId":s.SessionID,"reservationId":s.Reservation.ReservationID}))
			c.h.mu.Unlock()
			if err!=nil||!reply.OK{return "unavailable",object(map[string]any{})}
			s,e=c.status();if e!=nil||s.Reservation!=nil||s.SessionID==record.SessionID||s.Phase!="waiting"{return "unavailable",object(map[string]any{})}
		}
		if c.reusable&&s.Reservation==nil&&q.ReservationID!=""&&c.receipts.knownReservation(q.ReservationID){return "rejected",object(map[string]any{})}
		return "ok", object(map[string]any{"hostBoot": s.HostBoot, "sessionId": s.SessionID, "reservation": s.Reservation, "phase": s.Phase, "round": s.Round, "startAt": s.StartAt, "admissionOpen": s.AdmissionOpen, "joined": len(s.Roster), "connected": s.Connected})
	}
	if q.Action == "setup" {
		var v struct {
			SessionID     string `json:"sessionId"`
			ReservationID string `json:"reservationId"`
			Mode          string `json:"mode"`
            GameID string `json:"gameId,omitempty"`
            Scoped bool `json:"scoped,omitempty"`
			Classes       []struct {
				Label    string `json:"label"`
				Capacity int    `json:"capacity"`
				Roster   []struct {
					Number int    `json:"number"`
					Name   string `json:"name"`
				} `json:"roster"`
			} `json:"classes"`
			DurationMS int  `json:"durationMs"`
			Expected   *int `json:"expected"`
		}
		if c.reusable&&s.Reservation==nil&&c.receipts.knownReservation(q.ReservationID){return "rejected",object(map[string]any{})}
		if strictDecode(q.Payload, &v) != nil || v.ReservationID != q.ReservationID || !safeSessionID.MatchString(v.SessionID) || (c.h.gameID!="puzzle-bubble"&&v.GameID!=c.h.gameID) || (v.GameID!=""&&v.GameID!=c.h.gameID) {
			return "rejected", object(map[string]any{})
		}
		if v.Scoped&&(!scopedControlEnabled(c.h.gameID,c.h.capacity)||v.Mode!="individual"||len(v.Classes)!=1||len(v.Classes[0].Roster)!=v.Classes[0].Capacity){return "rejected",object(map[string]any{})}
		return c.receipts.transact(q, func() (string, json.RawMessage) {
			r, e := c.h.call("setup", "", q.Payload)
			if e != nil {
				return "quarantined", nil
			}
			if !r.OK {
				return "rejected", object(map[string]any{})
			}
			return "ok", r.Body
		})
	}
	if s.Reservation == nil || s.Reservation.ReservationID != q.ReservationID {
		return "rejected", object(map[string]any{})
	}
	switch q.Action {
	case "scopedSeat":
        // Secret response is never inserted in general durable control receipts.
        var v struct{SessionID string `json:"sessionId"`; ClassID string `json:"classId"`; Number int `json:"number"`; RequestID string `json:"requestId"`}
        if !scopedControlEnabled(c.h.gameID,c.h.capacity)||strictDecode(q.Payload,&v)!=nil||v.SessionID!=s.SessionID||v.ClassID!="A"||v.Number<1||v.Number>150||!safeSessionID.MatchString(v.RequestID){break}
        reply,err:=c.h.call("scopedSeat","",q.Payload);if err!=nil{return "unavailable",object(map[string]any{})};if reply.OK{return "ok",reply.Body}
	case "invitations":
		if string(q.Payload) != "{}" {
			break
		}
		r, e := c.h.call("invitations", "", nil)
		if e == nil && r.OK {
			return "ok", r.Body
		}
	case "prepare":
		var v struct {
			SessionID string `json:"sessionId"`
			DelayMS   int    `json:"delayMs"`
		}
		if strictDecode(q.Payload, &v) != nil || v.SessionID != s.SessionID {
			break
		}
		return c.receipts.transact(q, func() (string, json.RawMessage) {
			r, e := c.h.call("prepare", "", q.Payload)
			if e != nil {
				return "quarantined", nil
			}
			if !r.OK {
				return "rejected", object(map[string]any{})
			}
			return "ok", r.Body
		})
	}
	return "rejected", object(map[string]any{})
}

