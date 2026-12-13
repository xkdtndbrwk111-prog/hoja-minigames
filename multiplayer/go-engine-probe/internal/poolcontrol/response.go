package poolcontrol

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
)

type Response struct {
	Schema        int             `json:"schema"`
	ServerID      string          `json:"serverId"`
	HostBoot      string          `json:"hostBoot"`
	CommandID     string          `json:"commandId"`
	Status        string          `json:"status"`
	Payload       json.RawMessage `json:"payload"`
	PayloadSHA256 string          `json:"payloadSha256"`
	MAC           string          `json:"mac"`
	RequestMAC    string          `json:"requestMac,omitempty"`
}

// SignBoundResponse ties a response to the full authenticated request MAC.
func SignBoundResponse(key []byte, q Request, status string, payload json.RawMessage) (Response, error) {
	if !hash64.MatchString(q.MAC) {
		return Response{}, errors.New("invalid request MAC")
	}
	r, e := SignResponse(key, q.ServerID, q.HostBoot, q.CommandID, status, payload)
	if e != nil {
		return Response{}, e
	}
	r.RequestMAC = q.MAC
	raw, e := json.Marshal([]any{"hoja-pool-control-response-v1", r.Schema, r.ServerID, r.HostBoot, r.CommandID, r.Status, r.PayloadSHA256, r.RequestMAC})
	if e != nil {
		return Response{}, e
	}
	m := hmac.New(sha256.New, key)
	_, _ = m.Write(raw)
	r.MAC = hex.EncodeToString(m.Sum(nil))
	return r, nil
}

// VerifyBoundResponse verifies a bounded, strict response against the exact
// request sent by the client. It does not perform TLS certificate pinning.
func VerifyBoundResponse(raw, key []byte, q Request) (Response, error) {
	bad := func() (Response, error) { return Response{}, errors.New("invalid control response") }
	if len(raw) == 0 || len(raw) > 140000 || len(key) != 32 || !hash64.MatchString(q.MAC) || uniqueJSON(raw) != nil {
		return bad()
	}
	var fields map[string]json.RawMessage
	if json.Unmarshal(raw, &fields) != nil {
		return bad()
	}
	allowed := map[string]bool{"schema": true, "serverId": true, "hostBoot": true, "commandId": true, "status": true, "payload": true, "payloadSha256": true, "mac": true, "requestMac": true}
	if len(fields) != len(allowed) {
		return bad()
	}
	for k := range fields {
		if !allowed[k] {
			return bad()
		}
	}
	var r Response
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	if d.Decode(&r) != nil || d.Decode(new(any)) != io.EOF || r.Schema != 1 || r.ServerID != q.ServerID || r.HostBoot != q.HostBoot || r.CommandID != q.CommandID || r.RequestMAC != q.MAC || r.Status == "" || len(r.Status) > 32 || len(r.Payload) == 0 || len(r.Payload) > 131072 || r.Payload[0] != '{' || !hash64.MatchString(r.PayloadSHA256) || !hash64.MatchString(r.MAC) {
		return bad()
	}
	sum := sha256.Sum256(r.Payload)
	if !hmac.Equal([]byte(hex.EncodeToString(sum[:])), []byte(r.PayloadSHA256)) {
		return bad()
	}
	canonical, e := json.Marshal([]any{"hoja-pool-control-response-v1", r.Schema, r.ServerID, r.HostBoot, r.CommandID, r.Status, r.PayloadSHA256, r.RequestMAC})
	if e != nil {
		return bad()
	}
	m := hmac.New(sha256.New, key)
	_, _ = m.Write(canonical)
	given, e := hex.DecodeString(r.MAC)
	if e != nil || !hmac.Equal(given, m.Sum(nil)) {
		return bad()
	}
	return r, nil
}

// SignResponse signs the JSON wire payload using a distinct response domain.
func SignResponse(key []byte, server, boot, command, status string, payload json.RawMessage) (Response, error) {
	var r Response
	if len(key) != 32 || server == "" || !id48.MatchString(boot) || !id48.MatchString(command) || status == "" || len(status) > 32 || len(payload) == 0 || len(payload) > 131072 || payload[0] != '{' || uniqueJSON(payload) != nil {
		return r, errors.New("invalid control response")
	}
	canonical, e := json.Marshal(payload)
	if e != nil {
		return r, errors.New("invalid control response")
	}
	sum := sha256.Sum256(canonical)
	r = Response{Schema: 1, ServerID: server, HostBoot: boot, CommandID: command, Status: status, Payload: append(json.RawMessage(nil), canonical...), PayloadSHA256: hex.EncodeToString(sum[:])}
	raw, e := json.Marshal([]any{"hoja-pool-control-response-v1", r.Schema, r.ServerID, r.HostBoot, r.CommandID, r.Status, r.PayloadSHA256})
	if e != nil {
		return Response{}, e
	}
	m := hmac.New(sha256.New, key)
	_, _ = m.Write(raw)
	r.MAC = hex.EncodeToString(m.Sum(nil))
	return r, nil
}

