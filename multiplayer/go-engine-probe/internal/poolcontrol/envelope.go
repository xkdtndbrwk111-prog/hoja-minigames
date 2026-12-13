// Package poolcontrol defines the candidate control-plane signature format.
// It does not start a listener or execute game commands.
package poolcontrol

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"regexp"
	"time"
)

const Path = "/pool/v1/control"
const maxBody = 65536

var id48 = regexp.MustCompile(`^[a-f0-9]{48}$`)
var hash64 = regexp.MustCompile(`^[a-f0-9]{64}$`)

type Request struct {
	Schema        int             `json:"schema"`
	ServerID      string          `json:"serverId"`
	HostBoot      string          `json:"hostBoot"`
	CommandID     string          `json:"commandId"`
	Nonce         string          `json:"nonce"`
	ExpiresAt     int64           `json:"expiresAt"`
	Action        string          `json:"action"`
	ReservationID string          `json:"reservationId"`
	Payload       json.RawMessage `json:"payload"`
	PayloadSHA256 string          `json:"payloadSha256"`
	MAC           string          `json:"mac"`
}

// Verify checks authenticity and framing only. Callers must separately enforce
// TLS, Host, replay protection, rate limits, action authorization and binding.
// The digest covers the exact JSON payload bytes in the envelope.
func Verify(raw, key []byte, server, boot string, now time.Time) (Request, error) {
	var q Request
	bad := func() (Request, error) { return Request{}, errors.New("invalid control envelope") }
	if len(raw) == 0 || len(raw) > maxBody || len(key) != 32 || server == "" || !id48.MatchString(boot) {
		return bad()
	}
	// Reject duplicate keys before struct decoding, including nested payload keys.
	if err := uniqueJSON(raw); err != nil {
		return bad()
	}
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	if d.Decode(&q) != nil || d.Decode(new(any)) != io.EOF {
		return bad()
	}
	if q.Schema != 1 || q.ServerID != server || q.HostBoot != boot || !id48.MatchString(q.CommandID) || !id48.MatchString(q.Nonce) || !id48.MatchString(q.ReservationID) || !hash64.MatchString(q.PayloadSHA256) || !hash64.MatchString(q.MAC) || q.ExpiresAt <= now.UnixMilli() || q.ExpiresAt > now.Add(5*time.Second).UnixMilli() {
		return bad()
	}
	switch q.Action {
	case "capabilities", "status", "setup", "invitations", "prepare", "cancel-waiting", "results", "resultAck":
	default:
		return bad()
	}
	if len(q.Payload) == 0 || q.Payload[0] != '{' {
		return bad()
	}
	sum := sha256.Sum256(q.Payload)
	if !hmac.Equal([]byte(hex.EncodeToString(sum[:])), []byte(q.PayloadSHA256)) {
		return bad()
	}
	canonical, err := json.Marshal([]any{"hoja-pool-control-v1", "POST", Path, q.Schema, q.ServerID, q.HostBoot, q.CommandID, q.Nonce, q.ExpiresAt, q.Action, q.ReservationID, q.PayloadSHA256})
	if err != nil {
		return bad()
	}
	m := hmac.New(sha256.New, key)
	_, _ = m.Write(canonical)
	given, err := hex.DecodeString(q.MAC)
	if err != nil || !hmac.Equal(given, m.Sum(nil)) {
		return bad()
	}
	return q, nil
}

func uniqueJSON(raw []byte) error {
	d := json.NewDecoder(bytes.NewReader(raw))
	d.UseNumber()
	var walk func() error
	walk = func() error {
		t, e := d.Token()
		if e != nil {
			return e
		}
		delim, ok := t.(json.Delim)
		if !ok {
			return nil
		}
		switch delim {
		case '{':
			seen := map[string]bool{}
			for d.More() {
				k, e := d.Token()
				if e != nil {
					return e
				}
				s, ok := k.(string)
				if !ok || seen[s] {
					return errors.New("duplicate key")
				}
				seen[s] = true
				if e = walk(); e != nil {
					return e
				}
			}
			end, e := d.Token()
			if e != nil || end != json.Delim('}') {
				return errors.New("bad object")
			}
		case '[':
			for d.More() {
				if e := walk(); e != nil {
					return e
				}
			}
			end, e := d.Token()
			if e != nil || end != json.Delim(']') {
				return errors.New("bad array")
			}
		default:
			return errors.New("bad delimiter")
		}
		return nil
	}
	if e := walk(); e != nil {
		return e
	}
	if _, e := d.Token(); e != io.EOF {
		return errors.New("trailing value")
	}
	return nil
}

