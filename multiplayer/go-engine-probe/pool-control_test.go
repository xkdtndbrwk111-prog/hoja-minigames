package main

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"hoja-engine-probe/internal/poolcontrol"
)

func signedControl(key []byte, boot, cmd, nonce, action, res string, payload any) []byte {
	return signedControlAt(key, boot, cmd, nonce, action, res, payload, time.Now())
}
func signedControlAt(key []byte, boot, cmd, nonce, action, res string, payload any, now time.Time) []byte {
	p, _ := json.Marshal(payload)
	sum := sha256.Sum256(p)
	q := poolcontrol.Request{Schema: 1, ServerID: "game-1", HostBoot: boot, CommandID: cmd, Nonce: nonce, IssuedAt: now.UnixMilli(), ExpiresAt: now.Add(4 * time.Second).UnixMilli(), Action: action, ReservationID: res, Payload: p, PayloadSHA256: hex.EncodeToString(sum[:])}
	b, _ := json.Marshal([]any{"hoja-pool-control-v1", "POST", poolcontrol.Path, q.Schema, q.ServerID, q.HostBoot, q.CommandID, q.Nonce, q.IssuedAt, q.ExpiresAt, q.Action, q.ReservationID, q.PayloadSHA256})
	mac := hmac.New(sha256.New, key)
	mac.Write(b)
	q.MAC = hex.EncodeToString(mac.Sum(nil))
	b, _ = json.Marshal(q)
	return b
}
func TestControlReceiptsDurability(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "receipts")
	s, e := openControlReceipts(dir)
	if e != nil {
		t.Fatal(e)
	}
	q := poolcontrol.Request{CommandID: strings.Repeat("a", 48), ReservationID: strings.Repeat("b", 48), HostBoot: strings.Repeat("c", 48), Action: "setup", PayloadSHA256: strings.Repeat("d", 64)}
	var count atomic.Int32
	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			status, _ := s.transact(q, func() (string, json.RawMessage) { count.Add(1); return "ok", json.RawMessage(`{"session":"same"}`) })
			if status != "ok" {
				t.Errorf("status %s", status)
			}
		}()
	}
	wg.Wait()
	if count.Load() != 1 {
		t.Fatalf("executed %d", count.Load())
	}
	s, e = openControlReceipts(dir)
	if e != nil {
		t.Fatal(e)
	}
	q.HostBoot = strings.Repeat("e", 48)
	status, _, found := s.check(q)
	if !found || status != "stale-boot" {
		t.Fatal("old boot was not fenced")
	}
	q.PayloadSHA256 = strings.Repeat("f", 64)
	status, _, found = s.check(q)
	if !found || status != "conflict" {
		t.Fatal("changed payload accepted")
	}
	q.PayloadSHA256 = strings.Repeat("d", 64)
	q.Action = "prepare"
	if status, _, _ = s.check(q); status != "conflict" {
		t.Fatal("changed action accepted")
	}
	q.Action = "setup"
	q.ReservationID = strings.Repeat("9", 48)
	if status, _, _ = s.check(q); status != "conflict" {
		t.Fatal("changed reservation accepted")
	}
	p := filepath.Join(dir, "control-receipts.json")
	if e = os.WriteFile(p, []byte(`{"schema":99}`), 0600); e != nil {
		t.Fatal(e)
	}
	if _, e = openControlReceipts(dir); e == nil {
		t.Fatal("corrupt store accepted")
	}
}
func TestControlPendingQuarantine(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "receipts")
	s, e := openControlReceipts(dir)
	if e != nil {
		t.Fatal(e)
	}
	q := poolcontrol.Request{CommandID: strings.Repeat("a", 48), ReservationID: strings.Repeat("b", 48), HostBoot: strings.Repeat("c", 48), Action: "prepare", PayloadSHA256: strings.Repeat("d", 64)}
	status, _ := s.transact(q, func() (string, json.RawMessage) { return "quarantined", nil })
	if status != "quarantined" {
		t.Fatal(status)
	}
	s, e = openControlReceipts(dir)
	if e != nil {
		t.Fatal(e)
	}
	q.CommandID = strings.Repeat("e", 48)
	status, _, ok := s.check(q)
	if !ok || status != "quarantined" {
		t.Fatal("pending reservation was not fenced")
	}
}
func TestControlTLSActualRequests(t *testing.T) {
	h, e := newMatchHost(3, 30000)
	if e != nil {
		t.Fatal(e)
	}
	defer h.shutdown()
	h.store, e = openResultStore(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	h.pool = &poolDiscovery{ident: poolIdentity{ID: "game-1", Boot: h.boot}, key: []byte(strings.Repeat("p", 32))}
	receipts, e := openControlReceipts(filepath.Join(t.TempDir(), "receipts"))
	if e != nil {
		t.Fatal(e)
	}
	nonces, _ := poolcontrol.NewNonceCache(100)
	key := []byte(strings.Repeat("k", 32))
	c := &controlService{h: h, secret: key, receipts: receipts, nonces: nonces}
	ts := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { c.handler().ServeHTTP(w, r) }))
	ts.StartTLS()
	defer ts.Close()
	c.cfg.Bind = ts.Listener.Addr().String()
	cert := ts.Certificate()
	pin := sha256.Sum256(cert.Raw)
	roots := x509.NewCertPool()
	roots.AddCert(cert)
	client := &http.Client{Transport: &http.Transport{Proxy: nil, TLSClientConfig: &tls.Config{MinVersion: tls.VersionTLS12, RootCAs: roots, VerifyConnection: func(cs tls.ConnectionState) error {
		if sha256.Sum256(cs.PeerCertificates[0].Raw) != pin {
			return fmt.Errorf("pin")
		}
		return nil
	}}}, Timeout: 5 * time.Second}
	wrongPinClient := &http.Client{Transport: &http.Transport{Proxy: nil, TLSClientConfig: &tls.Config{RootCAs: roots, VerifyConnection: func(cs tls.ConnectionState) error { return fmt.Errorf("pin mismatch") }}}, Timeout: 5 * time.Second}
	if resp, e := wrongPinClient.Get(ts.URL); e == nil {
		resp.Body.Close()
		t.Fatal("wrong TLS pin accepted")
	}
	for i, offset := range []time.Duration{-6 * time.Second, -2500 * time.Millisecond, -200 * time.Millisecond, -time.Millisecond, 0, time.Millisecond, 200 * time.Millisecond, 2500 * time.Millisecond, 6 * time.Second} {
		raw := signedControlAt(key, h.boot, fmt.Sprintf("%048x", 100+i), fmt.Sprintf("%048x", 200+i), "capabilities", "", map[string]any{}, time.Now().Add(offset))
		time.Sleep(10 * time.Millisecond)
		resp, e := client.Post(ts.URL+poolcontrol.Path, "application/json", bytes.NewReader(raw))
		if e != nil {
			t.Fatal(e)
		}
		resp.Body.Close()
		want := http.StatusOK
		if offset <= -6*time.Second || offset >= 6*time.Second {
			want = http.StatusForbidden
		}
		if resp.StatusCode != want {
			t.Fatalf("clock offset %s got %d want %d", offset, resp.StatusCode, want)
		}
	}
	for i, kind := range []string{"host", "origin", "forwarded", "oversized"} {
		raw := signedControl(key, h.boot, fmt.Sprintf("%048x", 300+i), fmt.Sprintf("%048x", 400+i), "capabilities", "", map[string]any{})
		if kind == "oversized" {
			raw = bytes.Repeat([]byte("x"), 65537)
		}
		req, _ := http.NewRequest("POST", ts.URL+poolcontrol.Path, bytes.NewReader(raw))
		switch kind {
		case "host":
			req.Host = "other.invalid"
		case "origin":
			req.Header.Set("Origin", "https://example.invalid")
		case "forwarded":
			req.Header.Set("X-Forwarded-For", "127.0.0.1")
		}
		resp, e := client.Do(req)
		if e != nil {
			t.Fatal(e)
		}
		resp.Body.Close()
		if resp.StatusCode != 403 {
			t.Fatalf("%s accepted", kind)
		}
	}
	replay := signedControl(key, h.boot, strings.Repeat("6", 48), strings.Repeat("7", 48), "capabilities", "", map[string]any{})
	for i := 0; i < 2; i++ {
		resp, e := client.Post(ts.URL+poolcontrol.Path, "application/json", bytes.NewReader(replay))
		if e != nil {
			t.Fatal(e)
		}
		resp.Body.Close()
		want := 200
		if i == 1 {
			want = 403
		}
		if resp.StatusCode != want {
			t.Fatal("replay guard")
		}
	}
	res := strings.Repeat("d", 48)
	var n atomic.Int32
	call := func(action, cmd string, payload any) (poolcontrol.Response, int) {
		nonce := fmt.Sprintf("%048x", n.Add(1))
		raw := signedControl(key, h.boot, cmd, nonce, action, res, payload)
		r, e := client.Post(ts.URL+poolcontrol.Path, "application/json", bytes.NewReader(raw))
		if e != nil {
			t.Fatal(e)
		}
		defer r.Body.Close()
		b, _ := io.ReadAll(r.Body)
		var out poolcontrol.Response
		if r.StatusCode == 200 {
			if e = json.Unmarshal(b, &out); e != nil {
				t.Fatal(e)
			}
			var sent poolcontrol.Request
			if json.Unmarshal(raw, &sent) != nil || out.RequestMAC != sent.MAC || out.CommandID != sent.CommandID || out.ServerID != sent.ServerID || out.HostBoot != sent.HostBoot {
				t.Fatal("response not bound to request")
			}
			rawMAC, _ := json.Marshal([]any{"hoja-pool-control-response-v1", out.Schema, out.ServerID, out.HostBoot, out.CommandID, out.Status, out.PayloadSHA256, out.RequestMAC})
			m := hmac.New(sha256.New, key)
			m.Write(rawMAC)
			sum := sha256.Sum256(out.Payload)
			if out.MAC != hex.EncodeToString(m.Sum(nil)) || out.PayloadSHA256 != hex.EncodeToString(sum[:]) {
				t.Fatal("bad response signature")
			}
		}
		return out, r.StatusCode
	}
	r, code := call("status", strings.Repeat("1", 48), map[string]any{})
	if code != 200 || r.Status != "ok" {
		t.Fatal("status failed")
	}
	var status struct {
		SessionID string `json:"sessionId"`
	}
	if json.Unmarshal(r.Payload, &status) != nil || !safeSessionID.MatchString(status.SessionID) {
		t.Fatal("invalid status")
	}
	before, _ := call("prepare", strings.Repeat("8", 48), map[string]any{"sessionId": status.SessionID, "delayMs": 0})
	if before.Status != "rejected" {
		t.Fatal("prepare accepted before setup")
	}
	setup := map[string]any{"sessionId": status.SessionID, "reservationId": res, "mode": "individual", "classes": []any{map[string]any{"label": "synthetic", "capacity": 2}}, "durationMs": 30000, "expected": nil}
	mismatched := map[string]any{"sessionId": status.SessionID, "reservationId": strings.Repeat("e", 48), "mode": "individual", "classes": []any{map[string]any{"label": "synthetic", "capacity": 2}}, "durationMs": 30000, "expected": nil}
	blocked, _ := call("setup", strings.Repeat("c", 48), mismatched)
	if blocked.Status != "rejected" {
		t.Fatal("envelope/payload reservation mismatch accepted")
	}
	cmd := strings.Repeat("2", 48)
	parallel := func(action, id string, payload any) poolcontrol.Response {
		results := make([]poolcontrol.Response, 4)
		var wg sync.WaitGroup
		for i := range results {
			wg.Add(1)
			go func(i int) { defer wg.Done(); results[i], _ = call(action, id, payload) }(i)
		}
		wg.Wait()
		for _, r := range results {
			if r.Status != "ok" || !bytes.Equal(r.Payload, results[0].Payload) {
				t.Fatalf("%s duplicate receipt unstable", action)
			}
		}
		return results[0]
	}
	first := parallel("setup", cmd, setup)
	var bound struct {
		SessionID string `json:"sessionId"`
	}
	if json.Unmarshal(first.Payload, &bound) != nil {
		t.Fatal("setup session")
	}
	wrong := signedControl(key, h.boot, strings.Repeat("9", 48), strings.Repeat("a", 48), "invitations", strings.Repeat("e", 48), map[string]any{})
	wrongResp, e := client.Post(ts.URL+poolcontrol.Path, "application/json", bytes.NewReader(wrong))
	if e != nil {
		t.Fatal(e)
	}
	var denied poolcontrol.Response
	e = json.NewDecoder(wrongResp.Body).Decode(&denied)
	wrongResp.Body.Close()
	if e != nil || denied.Status != "rejected" {
		t.Fatal("cross-reservation invitation accepted")
	}
	inv, e := h.call("invitations", "", nil)
	if e != nil || !inv.OK {
		t.Fatal("invitation")
	}
	var seats struct {
		Classes []struct {
			EntryToken string `json:"entryToken"`
		} `json:"classes"`
	}
	if json.Unmarshal(inv.Body, &seats) != nil || len(seats.Classes) != 1 {
		t.Fatal("invitation body")
	}
	for i, name := range []string{"Alpha", "Beta"} {
		raw, _ := json.Marshal(map[string]any{"entryToken": seats.Classes[0].EntryToken, "number": i + 1, "name": name})
		r, e := h.call("join", "", raw)
		if e != nil || !r.OK {
			t.Fatal("join")
		}
	}
	parallel("prepare", strings.Repeat("b", 48), map[string]any{"sessionId": bound.SessionID, "delayMs": 0})
	setup["durationMs"] = 40000
	conflict, _ := call("setup", cmd, setup)
	if conflict.Status != "conflict" {
		t.Fatal("different setup accepted")
	}
	req, _ := http.NewRequest("GET", ts.URL+"/api/admin/setup", nil)
	resp, e := client.Do(req)
	if e != nil {
		t.Fatal(e)
	}
	resp.Body.Close()
	if resp.StatusCode != 403 {
		t.Fatal("admin exposed")
	}
	bad := signedControl([]byte(strings.Repeat("z", 32)), h.boot, strings.Repeat("3", 48), strings.Repeat("4", 48), "status", res, map[string]any{})
	resp, e = client.Post(ts.URL+poolcontrol.Path, "application/json", bytes.NewReader(bad))
	if e != nil {
		t.Fatal(e)
	}
	resp.Body.Close()
	if resp.StatusCode != 403 {
		t.Fatal("wrong secret accepted")
	}
}
func TestControlBindRejectsNonPrivate(t *testing.T) {
	for _, v := range []string{"127.0.0.1:1234", "0.0.0.0:1234", "169.254.1.2:1234", "8.8.8.8:1234", "224.0.0.1:1234"} {
		if _, e := controlBind(v); e == nil {
			t.Fatalf("accepted %s", v)
		}
	}
}

func TestControlStartupRejectsMissingTLSAndReusedSecret(t *testing.T) {
	root := t.TempDir()
	store, e := openResultStore(filepath.Join(root, "results"))
	if e != nil {
		t.Fatal(e)
	}
	secret := []byte(strings.Repeat("p", 32))
	h := &matchHost{boot: strings.Repeat("a", 48), store: store, pool: &poolDiscovery{ident: poolIdentity{ID: "game-1", Endpoint: poolEndpoint{IP: "192.168.44.33", Port: 28862}}, key: secret}}
	cfg := controlConfig{Bind: "192.168.44.33:28863", Cert: filepath.Join(root, "missing-cert"), Key: filepath.Join(root, "missing-key"), ControlSecret: base64.StdEncoding.EncodeToString(secret), ReceiptDir: filepath.Join(root, "receipts")}
	file := filepath.Join(root, "control.json")
	write := func() {
		b, _ := json.Marshal(cfg)
		if e = os.WriteFile(file, b, 0600); e != nil {
			t.Fatal(e)
		}
	}
	write()
	if _, e = openControl(h, file); e == nil {
		t.Fatal("reused discovery key accepted")
	}
	cfg.ControlSecret = base64.StdEncoding.EncodeToString([]byte(strings.Repeat("k", 32)))
	write()
	if _, e = openControl(h, file); e == nil {
		t.Fatal("missing TLS key accepted")
	}
}

// Synthetic durable records exercise recovery; this is not a played match.
func TestControlResultRecoveryAfterBoot(t *testing.T) {
	dir := t.TempDir()
	store, e := openResultStore(filepath.Join(dir, "results"))
	if e != nil {
		t.Fatal(e)
	}
	receipts, e := openControlReceipts(filepath.Join(dir, "receipts"))
	if e != nil {
		t.Fatal(e)
	}
	oldBoot, newBoot := strings.Repeat("a", 48), strings.Repeat("b", 48)
	reservation, session, prior := strings.Repeat("c", 48), strings.Repeat("d", 48), strings.Repeat("e", 48)
	digest := strings.Repeat("f", 64)
	q := poolcontrol.Request{CommandID: strings.Repeat("1", 48), ReservationID: reservation, HostBoot: oldBoot, Action: "setup", PayloadSHA256: digest}
	receipt := object(map[string]any{"reservationId": reservation, "priorSessionId": prior, "setupDigest": digest, "sessionId": session, "hostBoot": oldBoot})
	if status, _ := receipts.transact(q, func() (string, json.RawMessage) { return "ok", receipt }); status != "ok" {
		t.Fatal(status)
	}
	rows := make([]map[string]any, 150)
	for i := range rows {
		rows[i] = map[string]any{"id": fmt.Sprintf("synthetic-%d", i), "score": i, "padding": strings.Repeat("x", 250)}
	}
	for round := 1; round <= 6; round++ {
		raw := object(map[string]any{"round": round, "reason": "time-limit", "rows": rows})
		if e = store.save(completedRound{SessionID: session, Result: raw}); e != nil {
			t.Fatal(e)
		}
	}
	original, e := os.ReadFile(filepath.Join(store.dir, session+"-1.json"))
	if e != nil {
		t.Fatal(e)
	}
	rec, e := store.read(session + "-1")
	if e != nil {
		t.Fatal(e)
	}
	// A fresh host and reopened stores represent a process restart, not room resumption.
	h := &matchHost{boot: newBoot, store: store}
	reopened, e := openControlReceipts(receipts.dir)
	if e != nil {
		t.Fatal(e)
	}
	c := &controlService{h: h, receipts: reopened}
	read := poolcontrol.Request{CommandID: strings.Repeat("2", 48), ReservationID: reservation, HostBoot: newBoot, Action: "results", Payload: object(map[string]any{"resultId": session + "-1"})}
	status, payload := c.execute(read)
	if status != "ok" {
		t.Fatalf("recovery %s", status)
	}
	var got struct {
		RecordJSON string `json:"recordJson"`
		Digest     string `json:"digest"`
	}
	if json.Unmarshal(payload, &got) != nil || got.RecordJSON != string(original) || got.Digest != rec.Digest {
		t.Fatal("original result mismatch")
	}
	if len(payload) <= 32768 {
		t.Fatal("large-record response limit not exercised")
	}
	read.ServerID = "game-1"
	read.MAC = strings.Repeat("a", 64)
	if _, e = poolcontrol.SignBoundResponse([]byte(strings.Repeat("k", 32)), read, "ok", payload); e != nil {
		t.Fatal("large response cannot be signed", e)
	}
	ack := poolcontrol.Request{CommandID: strings.Repeat("3", 48), ReservationID: reservation, HostBoot: newBoot, Action: "resultAck", Payload: object(map[string]any{"resultId": session + "-1", "digest": rec.Digest}), PayloadSHA256: strings.Repeat("9", 64)}
	if status, _ = c.execute(ack); status != "ok" {
		t.Fatalf("ack %s", status)
	}
	if status, _ = c.execute(ack); status != "ok" {
		t.Fatalf("duplicate ack %s", status)
	}
}

// Regression for the original audit's 1..4 logging-only loop: six distinct
// persisted reservations are each retrieved from the actual control handler.
func TestAuditRegressionRetrieveSixStoredLargeResults(t *testing.T) {
	root := t.TempDir()
	store, e := openResultStore(filepath.Join(root, "results"))
	if e != nil {
		t.Fatal(e)
	}
	receipts, e := openControlReceipts(filepath.Join(root, "receipts"))
	if e != nil {
		t.Fatal(e)
	}
	oldBoot, newBoot := strings.Repeat("a", 48), strings.Repeat("b", 48)
	rows := make([]map[string]any, 150)
	for i := range rows {
		rows[i] = map[string]any{"id": fmt.Sprintf("s-%d", i), "score": i, "padding": strings.Repeat("x", 250)}
	}
	for i := 0; i < 6; i++ {
		reservation, session, prior := fmt.Sprintf("%048x", i+100), fmt.Sprintf("%048x", i+200), fmt.Sprintf("%048x", i+300)
		setupDigest := strings.Repeat("d", 64)
		q := poolcontrol.Request{CommandID: fmt.Sprintf("%048x", i+400), ReservationID: reservation, HostBoot: oldBoot, Action: "setup", PayloadSHA256: setupDigest}
		payload := object(map[string]any{"reservationId": reservation, "priorSessionId": prior, "setupDigest": setupDigest, "sessionId": session, "hostBoot": oldBoot})
		if status, _ := receipts.transact(q, func() (string, json.RawMessage) { return "ok", payload }); status != "ok" {
			t.Fatal(status)
		}
		if e = store.save(completedRound{SessionID: session, Result: object(map[string]any{"round": 1, "reason": "time-limit", "rows": rows})}); e != nil {
			t.Fatal(e)
		}
	}
	reopened, e := openControlReceipts(receipts.dir)
	if e != nil {
		t.Fatal(e)
	}
	c := &controlService{h: &matchHost{boot: newBoot, store: store}, receipts: reopened}
	key := []byte(strings.Repeat("k", 32))
	for i := 0; i < 6; i++ {
		reservation, session := fmt.Sprintf("%048x", i+100), fmt.Sprintf("%048x", i+200)
		q := poolcontrol.Request{ServerID: "game-1", HostBoot: newBoot, CommandID: fmt.Sprintf("%048x", i+500), ReservationID: reservation, Action: "results", MAC: strings.Repeat("e", 64), Payload: object(map[string]any{"resultId": session + "-1"})}
		status, payload := c.execute(q)
		if status != "ok" || len(payload) <= 32768 {
			t.Fatalf("record %d unavailable or too small", i)
		}
		var got struct {
			RecordJSON string `json:"recordJson"`
		}
		if json.Unmarshal(payload, &got) != nil {
			t.Fatal("invalid response")
		}
		original, e := os.ReadFile(filepath.Join(store.dir, session+"-1.json"))
		if e != nil || got.RecordJSON != string(original) {
			t.Fatalf("record %d changed", i)
		}
		response, e := poolcontrol.SignBoundResponse(key, q, status, payload)
		if e != nil {
			t.Fatal(e)
		}
		wire, _ := json.Marshal(response)
		if _, e = poolcontrol.VerifyBoundResponse(wire, key, q); e != nil {
			t.Fatal(e)
		}
	}
}

