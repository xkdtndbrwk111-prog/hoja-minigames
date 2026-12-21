package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func TestJoinDiagRedactsAddressesAndErrors(t *testing.T) {
	for in, want := range map[string]string{"172.30.2.41:51234": "172.30.2.0/24", "[::ffff:10.1.2.3]:9": "10.1.2.0/24", "[fe80::1]:9": "ipv6", "bad": "unknown"} {
		if got := diagPrefix(in); got != want {
			t.Fatalf("%s: %s", in, got)
		}
	}
	if got := diagErrorClass("number occupied"); got != "number-occupied" {
		t.Fatal(got)
	}
	if got := diagErrorClass(strings.Repeat("a1b2", 40) + "\n<script>"); strings.ContainsAny(got, "0123456789<>\n") || len(got) > 40 {
		t.Fatal(got)
	}
	for p, want := range map[string]string{"/": "page", "/match": "ws", "/api/join": "join", "/multiplayer/x.mjs": "asset", "/etc/passwd": "other"} {
		if got := diagPathClass(p); got != want {
			t.Fatal(p, got)
		}
	}
}

// The status wrapper must keep the WebSocket upgrade (Hijacker) working.
func TestJoinDiagWriterKeepsWebSocketUpgrade(t *testing.T) {
	up := websocket.Upgrader{}
	srv := httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		w := &diagWriter{ResponseWriter: rw}
		c, e := up.Upgrade(w, r, nil)
		if e != nil {
			return
		}
		if w.status != 101 {
			t.Error("status", w.status)
		}
		c.WriteMessage(websocket.TextMessage, []byte("ok"))
		c.Close()
	}))
	defer srv.Close()
	c, _, e := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(srv.URL, "http"), nil)
	if e != nil {
		t.Fatal(e)
	}
	defer c.Close()
	c.SetReadDeadline(time.Now().Add(3 * time.Second))
	if _, m, e := c.ReadMessage(); e != nil || string(m) != "ok" {
		t.Fatal(e)
	}
}

// Logging never blocks: a full buffer drops lines.
func TestJoinDiagNeverBlocks(t *testing.T) {
	done := make(chan struct{})
	go func() {
		for i := 0; i < 5000; i++ {
			diag("load %d", i)
		}
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("diag blocked")
	}
}
