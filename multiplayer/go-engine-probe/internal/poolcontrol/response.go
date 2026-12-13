package poolcontrol

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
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

