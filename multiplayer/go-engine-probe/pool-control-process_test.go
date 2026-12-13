package main

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"io"
	"math/big"
	"net"
	"net/http"
	"net/netip"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"hoja-engine-probe/internal/poolcontrol"
)

func TestControlChild(t *testing.T) {
	if os.Getenv("HOJA_CONTROL_TEST_CHILD") != "1" {
		return
	}
	serveHost()
}
func privateTestIP(t *testing.T) string {
	addrs, e := net.InterfaceAddrs()
	if e != nil {
		t.Fatal(e)
	}
	for _, a := range addrs {
		p, e := netip.ParsePrefix(a.String())
		if e == nil && p.Addr().Is4() && p.Addr().IsPrivate() {
			return p.Addr().String()
		}
	}
	t.Skip("no private IPv4 assigned")
	return ""
}
func freeTestPort(t *testing.T, ip string) string {
	l, e := net.Listen("tcp4", net.JoinHostPort(ip, "0"))
	if e != nil {
		t.Fatal(e)
	}
	defer l.Close()
	return l.Addr().String()
}
func TestControlSeparateProcessRestart(t *testing.T) {
	ip := privateTestIP(t)
	student := freeTestPort(t, ip)
	control := freeTestPort(t, ip)
	for control == student {
		control = freeTestPort(t, ip)
	}
	dir := t.TempDir()
	resultDir := filepath.Join(dir, "results")
	receiptDir := filepath.Join(dir, "receipts")
	key, e := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if e != nil {
		t.Fatal(e)
	}
	now := time.Now()
	template := &x509.Certificate{SerialNumber: big.NewInt(1), Subject: pkix.Name{CommonName: "isolated test"}, NotBefore: now.Add(-time.Minute), NotAfter: now.Add(time.Hour), IPAddresses: []net.IP{net.ParseIP(ip)}, KeyUsage: x509.KeyUsageDigitalSignature, ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth}}
	der, e := x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
	if e != nil {
		t.Fatal(e)
	}
	kb, e := x509.MarshalPKCS8PrivateKey(key)
	if e != nil {
		t.Fatal(e)
	}
	certPath, keyPath := filepath.Join(dir, "cert.pem"), filepath.Join(dir, "key.pem")
	if e = os.WriteFile(certPath, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}), 0600); e != nil {
		t.Fatal(e)
	}
	if e = os.WriteFile(keyPath, pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: kb}), 0600); e != nil {
		t.Fatal(e)
	}
	secret := []byte(strings.Repeat("k", 32))
	poolPath, configPath := filepath.Join(dir, "pool.json"), filepath.Join(dir, "control.json")
	pool, _ := json.Marshal(map[string]any{"id": "game-1", "network": "synthetic", "secret": base64.StdEncoding.EncodeToString([]byte(strings.Repeat("p", 32)))})
	cfg, _ := json.Marshal(controlConfig{Bind: control, Cert: certPath, Key: keyPath, ControlSecret: base64.StdEncoding.EncodeToString(secret), ReceiptDir: receiptDir})
	if e = os.WriteFile(poolPath, pool, 0600); e != nil {
		t.Fatal(e)
	}
	if e = os.WriteFile(configPath, cfg, 0600); e != nil {
		t.Fatal(e)
	}
	roots := x509.NewCertPool()
	cert, e := x509.ParseCertificate(der)
	if e != nil {
		t.Fatal(e)
	}
	roots.AddCert(cert)
	pin := sha256.Sum256(der)
	client := &http.Client{Transport: &http.Transport{Proxy: nil, TLSClientConfig: &tls.Config{MinVersion: tls.VersionTLS12, RootCAs: roots, VerifyConnection: func(cs tls.ConnectionState) error {
		if sha256.Sum256(cs.PeerCertificates[0].Raw) != pin {
			return fmt.Errorf("pin mismatch")
		}
		return nil
	}}}, Timeout: 2 * time.Second}
	studentClient := &http.Client{Transport: &http.Transport{Proxy: nil}, Timeout: 2 * time.Second}
	executable, e := os.Executable()
	if e != nil {
		t.Fatal(e)
	}
	var childOutput bytes.Buffer
	start := func() *exec.Cmd {
		p := exec.Command(executable, "-test.run=^TestControlChild$")
		p.Env = append(os.Environ(), "HOJA_CONTROL_TEST_CHILD=1", "HOJA_STUDENT_BIND="+student, "HOJA_POOL_CONFIG="+poolPath, "HOJA_CONTROL_CONFIG="+configPath, "HOJA_RESULT_DIR="+resultDir, "HOJA_HOST_SEATS=3", "HOJA_REUSABLE_HOST_CANDIDATE=1")
		p.Stdout = &childOutput
		p.Stderr = io.Discard
		if e := p.Start(); e != nil {
			t.Fatal(e)
		}
		return p
	}
	stop := func(p *exec.Cmd) {
		if p != nil && p.Process != nil {
			_ = p.Process.Kill()
			_ = p.Wait()
		}
	}
	var p *exec.Cmd
	defer func() { stop(p) }()
	boot := func() string {
		deadline := time.Now().Add(15 * time.Second)
		for time.Now().Before(deadline) {
			r, e := studentClient.Get("http://" + student + "/pool/v1/hello")
			if e == nil {
				var v poolIdentity
				e = json.NewDecoder(r.Body).Decode(&v)
				r.Body.Close()
				if e == nil && safeSessionID.MatchString(v.Boot) {
					return v.Boot
				}
			}
			time.Sleep(50 * time.Millisecond)
		}
		t.Fatal("student listener did not start")
		return ""
	}
	var seq int
	call := func(hostBoot, action, cmd, res string, payload any) poolcontrol.Response {
		seq++
		raw := signedControl(secret, hostBoot, cmd, fmt.Sprintf("%048x", seq), action, res, payload)
		r, e := client.Post("https://"+control+poolcontrol.Path, "application/json", bytes.NewReader(raw))
		if e != nil {
			t.Fatal(e)
		}
		defer r.Body.Close()
		if r.StatusCode != 200 {
			t.Fatalf("control HTTP %d", r.StatusCode)
		}
		var out poolcontrol.Response
		if e = json.NewDecoder(r.Body).Decode(&out); e != nil {
			t.Fatal(e)
		}
		return out
	}
	p = start()
	firstBoot := boot()
	r, e := studentClient.Get("http://" + student + "/")
	if e != nil || r.StatusCode != 200 {
		t.Fatal("direct student listener unavailable")
	}
	r.Body.Close()
	reservation := strings.Repeat("e", 48)
	cmd := strings.Repeat("f", 48)
	current := call(firstBoot, "status", strings.Repeat("1", 48), "", map[string]any{})
	var state struct {
		SessionID string `json:"sessionId"`
	}
	if current.Status != "ok" || json.Unmarshal(current.Payload, &state) != nil {
		t.Fatal("status")
	}
	setup := map[string]any{"sessionId": state.SessionID, "reservationId": reservation, "mode": "individual", "classes": []any{map[string]any{"label": "synthetic", "capacity": 2}}, "durationMs": 10000, "expected": nil}
	a := call(firstBoot, "setup", cmd, reservation, setup)
	b := call(firstBoot, "setup", cmd, reservation, setup)
	if a.Status != "ok" || b.Status != "ok" || !bytes.Equal(a.Payload, b.Payload) {
		t.Fatal("setup receipt")
	}
	var bound struct {
		SessionID string `json:"sessionId"`
	}
	if json.Unmarshal(a.Payload, &bound) != nil || !safeSessionID.MatchString(bound.SessionID) {
		t.Fatal("bound session")
	}
	inv := call(firstBoot, "invitations", strings.Repeat("2", 48), reservation, map[string]any{})
	var invites struct {
		Classes []struct {
			EntryToken string `json:"entryToken"`
		} `json:"classes"`
	}
	if inv.Status != "ok" || json.Unmarshal(inv.Payload, &invites) != nil || len(invites.Classes) != 1 || invites.Classes[0].EntryToken == "" {
		t.Fatal("invitation")
	}
	for i, name := range []string{"Alpha", "Beta"} {
		body, _ := json.Marshal(map[string]any{"entryToken": invites.Classes[0].EntryToken, "number": i + 1, "name": name})
		resp, e := studentClient.Post("http://"+student+"/api/join", "application/json", bytes.NewReader(body))
		if e != nil {
			t.Fatal(e)
		}
		resp.Body.Close()
		if resp.StatusCode != 200 {
			t.Fatalf("student join %d", resp.StatusCode)
		}
	}
	prepare := call(firstBoot, "prepare", strings.Repeat("3", 48), reservation, map[string]any{"sessionId": bound.SessionID, "delayMs": 0})
	if prepare.Status != "ok" {
		t.Fatalf("prepare %s", prepare.Status)
	}
	deadline := time.Now().Add(20 * time.Second)
	finished := false
	for time.Now().Before(deadline) {
		v := call(firstBoot, "status", fmt.Sprintf("%048x", 1000+seq), reservation, map[string]any{})
		var snap struct {
			Phase string `json:"phase"`
		}
		if v.Status == "ok" && json.Unmarshal(v.Payload, &snap) == nil && snap.Phase == "finished" {
			finished = true
			break
		}
		time.Sleep(100 * time.Millisecond)
	}
	if !finished {
		t.Fatal("synthetic game did not finish")
	}
	// Real played Bubble result: do not rearm before ACK; rearm same boot after ACK.
	nextReservation:=hostToken()
	if v:=call(firstBoot,"status",hostToken(),nextReservation,map[string]any{});v.Status!="rejected"{t.Fatal("rearm before ACK",v.Status)}
	oldResult:=call(firstBoot,"results",hostToken(),reservation,map[string]any{"resultId":bound.SessionID+"-1"})
	var oldRecord struct{Digest string};if oldResult.Status!="ok"||json.Unmarshal(oldResult.Payload,&oldRecord)!=nil{t.Fatal("old result")}
	if v:=call(firstBoot,"resultAck",hostToken(),reservation,map[string]any{"resultId":bound.SessionID+"-1","digest":oldRecord.Digest});v.Status!="ok"{t.Fatal("ACK",v.Status)}
	nextStatus:=call(firstBoot,"status",hostToken(),nextReservation,map[string]any{})
	var nextState struct{SessionID string;Joined int}
	if nextStatus.Status!="ok"||json.Unmarshal(nextStatus.Payload,&nextState)!=nil||nextState.SessionID==bound.SessionID||nextState.Joined!=0{t.Fatal("fresh status",nextStatus.Status)}
	if v:=call(firstBoot,"status",hostToken(),reservation,map[string]any{});v.Status!="rejected"{t.Fatal("old reservation accepted",v.Status)}
	nextSetup:=map[string]any{"sessionId":nextState.SessionID,"reservationId":nextReservation,"mode":"individual","classes":[]any{map[string]any{"label":"synthetic","capacity":2}},"durationMs":10000,"expected":nil}
	if v:=call(firstBoot,"setup",hostToken(),nextReservation,nextSetup);v.Status!="ok"{t.Fatal("new setup",v.Status)}
	body,_:=json.Marshal(map[string]any{"entryToken":invites.Classes[0].EntryToken,"number":1,"name":"Old"})
	rej,e:=studentClient.Post("http://"+student+"/api/join","application/json",bytes.NewReader(body));if e!=nil{t.Fatal(e)};rej.Body.Close();if rej.StatusCode==200{t.Fatal("old QR accepted")}
	if v:=call(firstBoot,"results",hostToken(),reservation,map[string]any{"resultId":bound.SessionID+"-1"});v.Status!="ok"||!bytes.Equal(v.Payload,oldResult.Payload){t.Fatal("old result changed")}
	stop(p)
	p = nil
	readyLine := ""
	for _, line := range strings.Split(childOutput.String(), "\n") {
		if strings.HasPrefix(line, "GO_HOST_READY ") {
			readyLine = line
		}
	}
	if !strings.HasSuffix(strings.TrimSpace(readyLine), " control") {
		t.Fatal("control-mode readiness exposed or omitted")
	}
	childOutput.Reset()
	p = start()
	nextBoot := boot()
	if nextBoot == firstBoot {
		t.Fatal("boot did not change")
	}
	stale := call(nextBoot, "setup", cmd, reservation, setup)
	if stale.Status != "stale-boot" {
		t.Fatalf("old receipt: %s", stale.Status)
	}
	result := call(nextBoot, "results", strings.Repeat("4", 48), reservation, map[string]any{"resultId": bound.SessionID + "-1"})
	var recovered struct {
		RecordJSON string `json:"recordJson"`
		Digest     string `json:"digest"`
	}
	if result.Status != "ok" || json.Unmarshal(result.Payload, &recovered) != nil || recovered.RecordJSON == "" || len(recovered.Digest) != 64 {
		t.Fatal("old result recovery")
	}
	ack := call(nextBoot, "resultAck", strings.Repeat("5", 48), reservation, map[string]any{"resultId": bound.SessionID + "-1", "digest": recovered.Digest})
	if ack.Status != "ok" {
		t.Fatalf("result ACK: %s", ack.Status)
	}
}

