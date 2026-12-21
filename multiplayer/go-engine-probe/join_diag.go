package main

import (
	"bufio"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"os"
	"strings"
	"sync/atomic"

	"github.com/gorilla/websocket"
)

// Diagnostic-only field logging (2026-12-21, 4-player school test): one
// "HOJA_DIAG ..." stdout line per student request, join result and WebSocket
// lifecycle event, so a field run can tell network loss from host refusals.
// Remote addresses are reduced to an IPv4 /24 prefix. No names, numbers,
// tokens, seat keys or serials. Lines go through a bounded buffer and are
// dropped when it is full, so logging never blocks or delays a request,
// a tick or a broadcast; timings, queues and deadlines are unchanged.
var diagLines = make(chan string, 512)
var diagDropped atomic.Uint64
var diagConn atomic.Uint64

func init() {
	go func() {
		w := bufio.NewWriter(os.Stdout)
		for s := range diagLines {
			w.WriteString(s)
			if len(diagLines) == 0 {
				w.Flush()
			}
		}
	}()
}

func diag(format string, a ...any) {
	select {
	case diagLines <- "HOJA_DIAG " + fmt.Sprintf(format, a...) + "\n":
	default:
		diagDropped.Add(1)
	}
}

func diagPrefix(addr string) string {
	host, _, e := net.SplitHostPort(addr)
	if e != nil {
		return "unknown"
	}
	ip, e := netip.ParseAddr(host)
	if e != nil {
		return "unknown"
	}
	if ip.Is4In6() {
		ip = ip.Unmap()
	}
	if !ip.Is4() {
		return "ipv6"
	}
	b := ip.As4()
	return fmt.Sprintf("%d.%d.%d.0/24", b[0], b[1], b[2])
}

// Fixed path classes only; never echo a raw path or query.
func diagPathClass(p string) string {
	switch p {
	case "/", "/index.html":
		return "page"
	case "/match":
		return "ws"
	case "/api/config", "/api/invitation", "/api/join", "/api/self", "/api/correct":
		return strings.TrimPrefix(p, "/api/")
	}
	if strings.HasPrefix(p, "/multiplayer/") || strings.HasPrefix(p, "/art/") || strings.HasPrefix(p, "/src/") || strings.HasPrefix(p, "/shared/") {
		return "asset"
	}
	return "other"
}

// Error text from the JS host is a short fixed message; keep letters and spaces only.
func diagErrorClass(s string) string {
	var b strings.Builder
	for _, r := range s {
		if b.Len() >= 40 {
			break
		}
		if r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r == ' ' || r == '-' {
			b.WriteRune(r)
		}
	}
	if b.Len() == 0 {
		return "unknown"
	}
	return strings.ReplaceAll(b.String(), " ", "-")
}

func diagReadCause(e error) string {
	var ce *websocket.CloseError
	if errors.As(e, &ce) {
		return fmt.Sprintf("client-close code=%d", ce.Code)
	}
	var ne net.Error
	if errors.As(e, &ne) && ne.Timeout() {
		return "read-deadline"
	}
	return "read-error"
}

// Status-recording writer that keeps the WebSocket upgrade working.
type diagWriter struct {
	http.ResponseWriter
	status int
}

func (w *diagWriter) WriteHeader(code int) {
	if w.status == 0 {
		w.status = code
	}
	w.ResponseWriter.WriteHeader(code)
}

func (w *diagWriter) Write(b []byte) (int, error) {
	if w.status == 0 {
		w.status = 200
	}
	return w.ResponseWriter.Write(b)
}

func (w *diagWriter) Hijack() (net.Conn, *bufio.ReadWriter, error) {
	h, ok := w.ResponseWriter.(http.Hijacker)
	if !ok {
		return nil, nil, errors.New("hijack unsupported")
	}
	c, rw, e := h.Hijack()
	if e == nil && w.status == 0 {
		w.status = 101
	}
	return c, rw, e
}

func (w *diagWriter) Flush() {
	if f, ok := w.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}
