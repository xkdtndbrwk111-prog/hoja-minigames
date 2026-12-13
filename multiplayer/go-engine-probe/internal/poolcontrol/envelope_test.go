package poolcontrol

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func signed(key []byte, now time.Time) Request {
	q := Request{Schema: 1, ServerID: "game-1", HostBoot: strings.Repeat("a", 48), CommandID: strings.Repeat("b", 48), Nonce: strings.Repeat("c", 48), IssuedAt: now.UnixMilli(), ExpiresAt: now.Add(4 * time.Second).UnixMilli(), Action: "status", ReservationID: strings.Repeat("d", 48), Payload: json.RawMessage(`{"x":1}`)}
	sign(&q, key)
	return q
}
func sign(q *Request, key []byte) {
	s := sha256.Sum256(q.Payload)
	q.PayloadSHA256 = hex.EncodeToString(s[:])
	b, _ := json.Marshal([]any{"hoja-pool-control-v1", "POST", Path, q.Schema, q.ServerID, q.HostBoot, q.CommandID, q.Nonce, q.IssuedAt, q.ExpiresAt, q.Action, q.ReservationID, q.PayloadSHA256})
	m := hmac.New(sha256.New, key)
	m.Write(b)
	q.MAC = hex.EncodeToString(m.Sum(nil))
}
func TestClockSkewAndEmptyReservation(t *testing.T) {
	now := time.UnixMilli(1800000000000)
	key := []byte(strings.Repeat("k", 32))
	for _, offset := range []int64{-6000, -3000, -200, -1, 0, 1, 200, 3000, 6000} {
		q := signed(key, now)
		q.IssuedAt = now.UnixMilli() + offset
		q.ExpiresAt = q.IssuedAt + 5000
		q.ReservationID = ""
		sign(&q, key)
		_, e := Verify(encode(q), key, q.ServerID, q.HostBoot, now)
		want := offset >= -3000 && offset <= 3000
		if (e == nil) != want {
			t.Fatalf("offset %d accepted=%v", offset, e == nil)
		}
	}
	q := signed(key, now)
	raw := []byte(strings.Replace(string(encode(q)), `"schema":1`, `"Schema":1`, 1))
	if _, e := Verify(raw, key, q.ServerID, q.HostBoot, now); e == nil {
		t.Fatal("case variant accepted")
	}
}
func encode(q Request) []byte { b, _ := json.Marshal(q); return b }
func TestVerifyRejectsTamperingAndBadFraming(t *testing.T) {
	now := time.UnixMilli(1800000000000)
	key := []byte(strings.Repeat("k", 32))
	q := signed(key, now)
	if _, e := Verify(encode(q), key, q.ServerID, q.HostBoot, now); e != nil {
		t.Fatal(e)
	}
	cases := map[string]func(*Request){
		"wrong boot":      func(x *Request) { x.HostBoot = strings.Repeat("e", 48) },
		"expired":         func(x *Request) { x.ExpiresAt = now.UnixMilli() },
		"too far":         func(x *Request) { x.ExpiresAt = now.Add(6 * time.Second).UnixMilli() },
		"payload tamper":  func(x *Request) { x.Payload = json.RawMessage(`{"x":2}`) },
		"unknown action":  func(x *Request) { x.Action = "shell"; sign(x, key) },
		"malformed nonce": func(x *Request) { x.Nonce = "bad"; sign(x, key) },
	}
	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			x := q
			mutate(&x)
			if _, e := Verify(encode(x), key, q.ServerID, q.HostBoot, now); e == nil {
				t.Fatal("accepted")
			}
		})
	}
	if _, e := Verify(encode(q), []byte(strings.Repeat("z", 32)), q.ServerID, q.HostBoot, now); e == nil {
		t.Fatal("wrong key accepted")
	}
	for _, raw := range [][]byte{[]byte(strings.Replace(string(encode(q)), `"schema":1`, `"schema":1,"schema":1`, 1)), []byte(strings.Replace(string(encode(q)), `"x":1`, `"x":1,"x":1`, 1)), append(encode(q), []byte(` {}`)...), make([]byte, maxBody+1)} {
		if _, e := Verify(raw, key, q.ServerID, q.HostBoot, now); e == nil {
			t.Fatal("invalid JSON accepted")
		}
	}
}

