package poolcontrol

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"strings"
	"testing"
)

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

