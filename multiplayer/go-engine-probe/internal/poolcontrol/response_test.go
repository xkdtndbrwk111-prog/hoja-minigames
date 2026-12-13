package poolcontrol

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"strings"
	"testing"
	"time"
)

// Vector values generated independently with Node.js crypto and JSON.stringify.
func TestCrossLanguageVector(t *testing.T) {
	key := []byte(strings.Repeat("k", 32))
	boot := strings.Repeat("a", 48)
	cmd := strings.Repeat("b", 48)
	q := Request{Schema: 1, ServerID: "game-1", HostBoot: boot, CommandID: cmd, Nonce: strings.Repeat("c", 48), IssuedAt: 1800000000000, ExpiresAt: 1800000004000, Action: "status", ReservationID: strings.Repeat("d", 48), Payload: json.RawMessage(`{"x":1}`), PayloadSHA256: "5041bf1f713df204784353e82f6a4a535931cb64f1f4b4a5aeaffcb720918b22", MAC: "ed8f3441bf441142bdf430835c54bb821bcd0ab7e338f6bfbb570f3a387512a1"}
	raw, _ := json.Marshal(q)
	if _, e := Verify(raw, key, "game-1", boot, time.UnixMilli(1800000000000)); e != nil {
		t.Fatal(e)
	}
	response, e := SignResponse(key, "game-1", boot, cmd, "ok", q.Payload)
	if e != nil {
		t.Fatal(e)
	}
	if response.MAC != "f843f4954b8b10adb8e4b7f19da597eac6d1d13a80e76b8f9f345e99bf413c43" {
		t.Fatal("response vector mismatch")
	}
	bound, e := SignBoundResponse(key, q, "ok", q.Payload)
	if e != nil || bound.RequestMAC != q.MAC || bound.MAC != "16f6f881e64dcda47cac554fbda766917104bc70bf30048c29b0ba43e60daef4" {
		t.Fatal("bound response vector mismatch")
	}
}

func TestResponseDigestMatchesWirePayload(t *testing.T) {
	r, e := SignResponse([]byte(strings.Repeat("k", 32)), "server", strings.Repeat("a", 48), strings.Repeat("b", 48), "ok", json.RawMessage(`{ "x": "<>&" }`))
	if e != nil {
		t.Fatal(e)
	}
	b, e := json.Marshal(r)
	if e != nil {
		t.Fatal(e)
	}
	var decoded Response
	if e = json.Unmarshal(b, &decoded); e != nil {
		t.Fatal(e)
	}
	sum := sha256.Sum256(decoded.Payload)
	if hex.EncodeToString(sum[:]) != decoded.PayloadSHA256 {
		t.Fatal("wire digest mismatch")
	}
	if _, e = SignResponse([]byte(strings.Repeat("k", 32)), "server", strings.Repeat("a", 48), strings.Repeat("b", 48), "ok", json.RawMessage(`{"x":1,"x":2}`)); e == nil {
		t.Fatal("duplicate keys accepted")
	}
}

