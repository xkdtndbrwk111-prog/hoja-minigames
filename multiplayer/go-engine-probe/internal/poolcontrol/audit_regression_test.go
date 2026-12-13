package poolcontrol

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"
)

// These assertions reverse the vulnerable-behaviour expectations in the
// independent audit. The original reproduction is kept outside this tree.
func TestAuditRegressionClockAndPreReservation(t *testing.T) {
	host := time.UnixMilli(1800000000000)
	key := []byte(strings.Repeat("k", 32))
	for _, offset := range []time.Duration{-6 * time.Second, -3 * time.Second, -200 * time.Millisecond, -time.Millisecond, 0, time.Millisecond, 200 * time.Millisecond, 3 * time.Second, 6 * time.Second} {
		q := signed(key, host.Add(offset))
		q.ExpiresAt = q.IssuedAt + 5000
		q.Action = "capabilities"
		q.ReservationID = ""
		q.Payload = json.RawMessage(`{}`)
		sign(&q, key)
		_, e := Verify(encode(q), key, q.ServerID, q.HostBoot, host)
		want := offset >= -3*time.Second && offset <= 3*time.Second
		if (e == nil) != want {
			t.Fatalf("offset=%s accepted=%v want=%v", offset, e == nil, want)
		}
		if want {
			cache, _ := NewNonceCache(1)
			if e = cache.Accept(q, host); e != nil {
				t.Fatalf("nonce disagreed at %s", offset)
			}
			if cache.Accept(q, host) == nil {
				t.Fatal("nonce reused")
			}
		}
	}
}

func TestAuditRegressionCaseFoldEnvelope(t *testing.T) {
	now := time.UnixMilli(1800000000000)
	key := []byte(strings.Repeat("k", 32))
	q := signed(key, now)
	for _, raw := range []string{
		strings.Replace(string(encode(q)), `"action":"status"`, `"Action":"shell","action":"status"`, 1),
		strings.Replace(string(encode(q)), `"action":"status"`, `"Action":"status"`, 1),
	} {
		if _, e := Verify([]byte(raw), key, q.ServerID, q.HostBoot, now); e == nil {
			t.Fatal("case-folded envelope accepted")
		}
	}
}

func TestAuditRegressionBoundResponseRejectsSubstitution(t *testing.T) {
	now := time.UnixMilli(1800000000000)
	key := []byte(strings.Repeat("k", 32))
	q := signed(key, now)
	r, e := SignBoundResponse(key, q, "ok", json.RawMessage(`{"phase":"waiting"}`))
	if e != nil {
		t.Fatal(e)
	}
	wire, _ := json.Marshal(r)
	if _, e = VerifyBoundResponse(wire, key, q); e != nil {
		t.Fatal(e)
	}
	other := q
	other.Nonce = strings.Repeat("e", 48)
	sign(&other, key)
	if _, e = VerifyBoundResponse(wire, key, other); e == nil {
		t.Fatal("response accepted for a different request")
	}
	for name, mutate := range map[string]func(*Response){
		"command": func(x *Response) { x.CommandID = strings.Repeat("e", 48) },
		"server":  func(x *Response) { x.ServerID = "other" },
		"boot":    func(x *Response) { x.HostBoot = strings.Repeat("e", 48) },
		"status":  func(x *Response) { x.Status = "rejected" },
		"payload": func(x *Response) { x.Payload = json.RawMessage(`{"phase":"finished"}`) },
		"request": func(x *Response) { x.RequestMAC = strings.Repeat("f", 64) },
		"mac":     func(x *Response) { x.MAC = strings.Repeat("f", 64) },
	} {
		t.Run(name, func(t *testing.T) {
			x := r
			mutate(&x)
			raw, _ := json.Marshal(x)
			if _, e := VerifyBoundResponse(raw, key, q); e == nil {
				t.Fatal("tampered response accepted")
			}
		})
	}
	bad := []byte(strings.Replace(string(wire), `"status":"ok"`, `"Status":"ok","status":"ok"`, 1))
	if _, e = VerifyBoundResponse(bad, key, q); e == nil {
		t.Fatal("case variant accepted")
	}
}

func TestAuditRegressionLargeIndividualResults(t *testing.T) {
	key := []byte(strings.Repeat("k", 32))
	q := signed(key, time.UnixMilli(1800000000000))
	// Exercise 20 separately fetched 150-seat records; the API intentionally
	// does not expose an unbounded all-results response.
	row := map[string]any{"id": strings.Repeat("f", 48), "name": "홍길동", "status": "out", "score": 12345, "padding": strings.Repeat("x", 220)}
	rows := make([]map[string]any, 150)
	for i := range rows {
		rows[i] = row
	}
	for i := 0; i < 20; i++ {
		record, _ := json.Marshal(map[string]any{"resultId": fmt.Sprintf("r%d", i), "rows": rows})
		payload, _ := json.Marshal(map[string]any{"recordJson": string(record)})
		if len(payload) <= 32768 {
			t.Fatal("large payload path not exercised")
		}
		r, e := SignBoundResponse(key, q, "ok", payload)
		if e != nil {
			t.Fatal(e)
		}
		wire, _ := json.Marshal(r)
		if _, e = VerifyBoundResponse(wire, key, q); e != nil {
			t.Fatal(e)
		}
	}
}

