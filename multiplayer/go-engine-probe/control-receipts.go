package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"sort"
	"sync"

	"hoja-engine-probe/internal/poolcontrol"
)

// Intent is flushed before execution. A pending intent is never replayed.
type controlReceipt struct {
	Schema        int             `json:"schema"`
	CommandID     string          `json:"commandId"`
	Action        string          `json:"action"`
	ReservationID string          `json:"reservationId"`
	PayloadSHA256 string          `json:"payloadSha256"`
	HostBoot      string          `json:"hostBoot"`
	Status        string          `json:"status"`
	Payload       json.RawMessage `json:"payload,omitempty"`
}
type controlReceiptFile struct {
	Schema  int              `json:"schema"`
	Records []controlReceipt `json:"records"`
	Digest  string           `json:"digest"`
}
type controlReceipts struct {
	mu      sync.Mutex
	dir     string
	records map[string]controlReceipt
	fault   bool
}

func receiptDigest(records []controlReceipt) string {
	b, _ := json.Marshal(records)
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
}
func validReceipt(r controlReceipt) bool {
	if r.Schema != 1 || !safeSessionID.MatchString(r.CommandID) || !safeSessionID.MatchString(r.ReservationID) || !safeSessionID.MatchString(r.HostBoot) || len(r.PayloadSHA256) != 64 {
		return false
	}
	if _, e := hex.DecodeString(r.PayloadSHA256); e != nil {
		return false
	}
	switch r.Action {
	case "setup", "prepare", "resultAck":
	default:
		return false
	}
	switch r.Status {
	case "pending":
		return len(r.Payload) == 0
	case "ok", "rejected":
		return len(r.Payload) > 0 && len(r.Payload) <= 32768 && json.Valid(r.Payload)
	default:
		return false
	}
}
func openControlReceipts(dir string) (*controlReceipts, error) {
	if dir == "" {
		return nil, errors.New("missing control receipt directory")
	}
	if e := os.MkdirAll(dir, 0700); e != nil {
		return nil, e
	}
	info, e := os.Stat(dir)
	if e != nil || !info.IsDir() || info.Mode().Perm()&0077 != 0 {
		return nil, errors.New("unsafe control receipt directory")
	}
	s := &controlReceipts{dir: dir, records: map[string]controlReceipt{}}
	raw, e := os.ReadFile(filepath.Join(dir, "control-receipts.json"))
	if errors.Is(e, os.ErrNotExist) {
		if e = syncDir(dir); e != nil {
			return nil, e
		}
		return s, nil
	}
	if e != nil || len(raw) > 4*1024*1024 {
		return nil, errors.New("control receipt store unavailable")
	}
	var f controlReceiptFile
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	if d.Decode(&f) != nil || d.Decode(new(any)) != io.EOF || f.Schema != 1 || f.Records == nil || f.Digest != receiptDigest(f.Records) {
		return nil, errors.New("corrupt control receipt store")
	}
	for _, r := range f.Records {
		if !validReceipt(r) || s.records[r.CommandID].CommandID != "" {
			return nil, errors.New("invalid control receipt")
		}
		s.records[r.CommandID] = r
	}
	return s, nil
}
func (s *controlReceipts) persist() error {
	records := make([]controlReceipt, 0, len(s.records))
	for _, r := range s.records {
		records = append(records, r)
	}
	sort.Slice(records, func(i, j int) bool { return records[i].CommandID < records[j].CommandID })
	f := controlReceiptFile{Schema: 1, Records: records, Digest: receiptDigest(records)}
	b, e := json.Marshal(f)
	if e != nil {
		return e
	}
	return atomicFile(s.dir, "control-receipts.json", b)
}
func (s *controlReceipts) check(q poolcontrol.Request) (string, json.RawMessage, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	empty := json.RawMessage(`{}`)
	if s.fault {
		return "storage-fault", empty, true
	}
	if old, ok := s.records[q.CommandID]; ok {
		if old.Action != q.Action || old.ReservationID != q.ReservationID || old.PayloadSHA256 != q.PayloadSHA256 {
			return "conflict", empty, true
		}
		if old.HostBoot != q.HostBoot {
			return "stale-boot", json.RawMessage(`{"quarantined":true}`), true
		}
		if old.Status == "pending" {
			return "quarantined", empty, true
		}
		return old.Status, append(json.RawMessage(nil), old.Payload...), true
	}
	for _, old := range s.records {
		if old.ReservationID == q.ReservationID && (old.Status == "pending" || (old.HostBoot != q.HostBoot && q.Action != "results" && q.Action != "resultAck")) {
			return "quarantined", empty, true
		}
	}
	return "", nil, false
}

// knownReservation fences old setup IDs even after a host has been rearmed.
func (s *controlReceipts) knownReservation(id string) bool {
 s.mu.Lock(); defer s.mu.Unlock()
 if s.fault { return true }
 for _, r := range s.records { if r.ReservationID == id && r.Action == "setup" { return true } }
 return false
}

// recoveryBinding proves which durable result session belonged to a reservation.
func (s *controlReceipts) recoveryBinding(reservation string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.fault {
		return "", errors.New("receipt storage fault")
	}
	session := ""
	for _, r := range s.records {
		if r.ReservationID != reservation {
			continue
		}
		if r.Status == "pending" {
			return "", errors.New("ambiguous reservation")
		}
		if r.Action != "setup" || r.Status != "ok" {
			continue
		}
		var b struct {
			ReservationID  string `json:"reservationId"`
			PriorSessionID string `json:"priorSessionId"`
			SetupDigest    string `json:"setupDigest"`
			SessionID      string `json:"sessionId"`
			HostBoot       string `json:"hostBoot"`
		}
		if strictDecode(r.Payload, &b) != nil || b.ReservationID != reservation || b.HostBoot != r.HostBoot || b.SetupDigest != r.PayloadSHA256 || !safeSessionID.MatchString(b.SessionID) || !safeSessionID.MatchString(b.PriorSessionID) {
			return "", errors.New("corrupt binding")
		}
		if session != "" && session != b.SessionID {
			return "", errors.New("conflicting binding")
		}
		session = b.SessionID
	}
	if session == "" {
		return "", errors.New("binding unavailable")
	}
	return session, nil
}

// transact serializes all mutations. Even a failed operation receives a stable
// rejection; a storage failure or interrupted operation quarantines its intent.
func (s *controlReceipts) transact(q poolcontrol.Request, exec func() (string, json.RawMessage)) (string, json.RawMessage) {
	s.mu.Lock()
	defer s.mu.Unlock()
	failure := func(st string) (string, json.RawMessage) { return st, json.RawMessage(`{}`) }
	if s.fault {
		return failure("storage-fault")
	}
	if old, ok := s.records[q.CommandID]; ok {
		if old.Action != q.Action || old.ReservationID != q.ReservationID || old.PayloadSHA256 != q.PayloadSHA256 {
			return failure("conflict")
		}
		if old.HostBoot != q.HostBoot {
			return "stale-boot", json.RawMessage(`{"quarantined":true}`)
		}
		if old.Status == "pending" {
			return failure("quarantined")
		}
		return old.Status, append(json.RawMessage(nil), old.Payload...)
	}
	for _, old := range s.records {
		if old.ReservationID == q.ReservationID && (old.Status == "pending" || (old.HostBoot != q.HostBoot && q.Action != "resultAck")) {
			return failure("quarantined")
		}
	}
	if len(s.records) >= 10000 {
		return failure("storage-fault")
	}
	r := controlReceipt{Schema: 1, CommandID: q.CommandID, Action: q.Action, ReservationID: q.ReservationID, PayloadSHA256: q.PayloadSHA256, HostBoot: q.HostBoot, Status: "pending"}
	s.records[q.CommandID] = r
	if e := s.persist(); e != nil {
		s.fault = true
		return failure("storage-fault")
	}
	status, payload := exec()
	if (status != "ok" && status != "rejected") || len(payload) == 0 || len(payload) > 32768 || !json.Valid(payload) {
		s.fault = true
		return failure("quarantined")
	}
	r.Status = status
	r.Payload = append(json.RawMessage(nil), payload...)
	s.records[q.CommandID] = r
	if e := s.persist(); e != nil {
		s.fault = true
		return failure("quarantined")
	}
	return status, payload
}

