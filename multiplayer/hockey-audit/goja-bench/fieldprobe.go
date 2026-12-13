package main

// Field probe: the same per-match 120 Hz goja workload as `indep`, plus a LAN echo
// server and/or client, logging one JSON line per wall-clock second. A missing second
// in the log means the process itself was frozen (CPU suspend), not merely late.
//
//   field:<matches>:<listenPort>:<peer host:port or ->
//   port 0 = no server, peer "-" = no client.

import (
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"os"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/dop251/goja"
)

type fieldStats struct {
	mu        sync.Mutex
	ticks     int
	lagMax    float64
	lag100    int
	rtt       []float64
	sent      int
	recv      int
	reconnect int
	downMs    float64
}

func field(p *goja.Program, mode string, seconds int) {
	parts := strings.SplitN(mode, ":", 4)
	n, _ := strconv.Atoi(parts[1])
	port, _ := strconv.Atoi(parts[2])
	peer := parts[3]
	st := &fieldStats{}
	var conns, serverRx int64
	stop := time.Now().Add(time.Duration(seconds) * time.Second)

	if port > 0 {
		ln, err := net.Listen("tcp", ":"+strconv.Itoa(port))
		must(err)
		go func() {
			for {
				c, err := ln.Accept()
				if err != nil {
					return
				}
				atomic.AddInt64(&conns, 1)
				go func(c net.Conn) {
					defer func() { c.Close(); atomic.AddInt64(&conns, -1) }()
					b := make([]byte, 16)
					for {
						if _, err := io.ReadFull(c, b); err != nil {
							return
						}
						atomic.AddInt64(&serverRx, 1)
						if _, err := c.Write(b); err != nil {
							return
						}
					}
				}(c)
			}
		}()
	}
	if peer != "-" {
		go fieldClient(peer, st, stop)
	}
	ms := make([]*match, n)
	for i := range ms {
		ms[i] = newMatch(p, i)
	}
	period := time.Second / 120
	start := time.Now().Add(20 * time.Millisecond)
	for i := range ms {
		go func(i int) {
			off := time.Duration(i) * period / time.Duration(n)
			for k := 0; time.Now().Before(stop); k++ {
				due := start.Add(off + time.Duration(k)*period)
				d := time.Until(due)
				if d > 0 {
					time.Sleep(d)
					d = 0
				}
				ms[i].tick(k)
				lag := float64(-d) / 1e6
				st.mu.Lock()
				st.ticks++
				if lag > st.lagMax {
					st.lagMax = lag
				}
				if lag > 100 {
					st.lag100++
				}
				st.mu.Unlock()
			}
		}(i)
	}
	enc := json.NewEncoder(os.Stdout)
	cpu0 := cpuSeconds()
	for now := range time.Tick(time.Second) {
		if now.After(stop) {
			break
		}
		st.mu.Lock()
		row := map[string]any{"t": now.Unix(), "n": n, "ticks": st.ticks, "lagMax": round1(st.lagMax), "lag100": st.lag100,
			"conns": atomic.LoadInt64(&conns), "srvRx": atomic.SwapInt64(&serverRx, 0), "heap": round1(heapMiB())}
		c := cpuSeconds()
		row["cpu"] = round1((c - cpu0) * 100)
		cpu0 = c
		if peer != "-" {
			r := append([]float64(nil), st.rtt...)
			sort.Float64s(r)
			row["sent"], row["recv"], row["reconnect"], row["downMs"] = st.sent, st.recv, st.reconnect, round1(st.downMs)
			if len(r) > 0 {
				row["rttP50"], row["rttMax"] = round1(r[len(r)/2]), round1(r[len(r)-1])
			}
			st.rtt, st.sent, st.recv, st.downMs = st.rtt[:0], 0, 0, 0
		}
		st.ticks, st.lagMax, st.lag100 = 0, 0, 0
		st.mu.Unlock()
		enc.Encode(row)
	}
	fmt.Println(`{"done":true}`)
}

func round1(v float64) float64 { return float64(int64(v*10+0.5)) / 10 }

// 20 Hz pings; 3 s without an echo = connection considered dead and redialled.
func fieldClient(peer string, st *fieldStats, stop time.Time) {
	base := time.Now()
	var seq uint64
	for time.Now().Before(stop) {
		t0 := time.Now()
		c, err := net.DialTimeout("tcp", peer, 2*time.Second)
		if err != nil {
			time.Sleep(500 * time.Millisecond)
			st.mu.Lock()
			st.downMs += float64(time.Since(t0).Milliseconds())
			st.mu.Unlock()
			continue
		}
		var last atomic.Int64
		last.Store(int64(time.Since(base)))
		done := make(chan struct{})
		go func() {
			b := make([]byte, 16)
			for {
				if _, err := io.ReadFull(c, b); err != nil {
					close(done)
					return
				}
				now := time.Since(base)
				last.Store(int64(now))
				sent := time.Duration(binary.LittleEndian.Uint64(b[8:]))
				st.mu.Lock()
				st.recv++
				st.rtt = append(st.rtt, float64(now-sent)/1e6)
				st.mu.Unlock()
			}
		}()
		tk := time.NewTicker(50 * time.Millisecond)
	loop:
		for time.Now().Before(stop) {
			select {
			case <-done:
				break loop
			case <-tk.C:
			}
			if time.Since(base)-time.Duration(last.Load()) > 3*time.Second {
				break
			}
			b := make([]byte, 16)
			seq++
			binary.LittleEndian.PutUint64(b, seq)
			binary.LittleEndian.PutUint64(b[8:], uint64(time.Since(base)))
			c.SetWriteDeadline(time.Now().Add(time.Second))
			if _, err := c.Write(b); err != nil {
				break
			}
			st.mu.Lock()
			st.sent++
			st.mu.Unlock()
		}
		tk.Stop()
		c.Close()
		if !time.Now().Before(stop) {
			return
		}
		st.mu.Lock()
		st.reconnect++
		st.mu.Unlock()
	}
}

var _ = goja.New
