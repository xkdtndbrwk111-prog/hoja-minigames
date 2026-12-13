// Isolated audit bench (not production, no network listener).
// One goja Runtime per air hockey match, all running the same compiled canonical script.
// usage: go run . <script.js> [seconds]
package main

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"os"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/dop251/goja"
)

var chars = []string{"HOJA", "NAHANSANG", "SUMAKSAE", "CHILJIDO_ELDER", "MURYEONG_KING", "BANGASAYUSANG", "GWANGGAETO_KING"}
var stages = []string{"basic", "posts", "patrol", "speed", "items"}

type match struct {
	vm         *goja.Runtime
	step, snap goja.Callable
}

func must(e error) {
	if e != nil {
		panic(e)
	}
}

func newMatch(p *goja.Program, i int) *match {
	vm := goja.New()
	_, err := vm.RunProgram(p)
	must(err)
	_, err = vm.RunString(fmt.Sprintf("__init(%d,'%s','%s','%s')", i+1, chars[i%7], chars[(i+3)%7], stages[i%5]))
	must(err)
	s, _ := goja.AssertFunction(vm.Get("__step"))
	n, _ := goja.AssertFunction(vm.Get("__snap"))
	return &match{vm, s, n}
}

func (m *match) tick(k int) int {
	_, err := m.step(goja.Undefined(), m.vm.ToValue(k))
	must(err)
	if k%2 != 0 {
		return 0
	}
	b := 0
	for p := 0; p < 2; p++ { // one view per player at 60 Hz
		v, err := m.snap(goja.Undefined())
		must(err)
		b += len(v.String())
	}
	return b
}

func q(a []float64, p float64) float64 { sort.Float64s(a); return a[int(float64(len(a)-1)*p)] }

func heapMiB() float64 {
	runtime.GC()
	var s runtime.MemStats
	runtime.ReadMemStats(&s)
	return float64(s.HeapAlloc) / 1048576
}

func bench(p *goja.Program, n, seconds, workers int) {
	h0 := heapMiB()
	t0 := time.Now()
	ms := make([]*match, n)
	for i := range ms {
		ms[i] = newMatch(p, i)
	}
	create := time.Since(t0)
	heap := heapMiB() - h0
	ticks := seconds * 120
	lat := make([]float64, 0, ticks)
	bytes := 0
	var mu sync.Mutex
	var cpu0 = cpuSeconds()
	start := time.Now()
	for k := 0; k < ticks; k++ {
		t := time.Now()
		if workers <= 1 {
			for _, m := range ms {
				bytes += m.tick(k)
			}
		} else {
			var wg sync.WaitGroup
			for w := 0; w < workers; w++ {
				wg.Add(1)
				go func(w int) {
					defer wg.Done()
					b := 0
					for i := w; i < n; i += workers {
						b += ms[i].tick(k)
					}
					mu.Lock()
					bytes += b
					mu.Unlock()
				}(w)
			}
			wg.Wait()
		}
		lat = append(lat, float64(time.Since(t).Microseconds()))
	}
	wall := time.Since(start).Seconds()
	cpu := cpuSeconds() - cpu0
	fmt.Printf("| %d | %d | %.1f | %.1f | %.0f | %.0f | %.0f | %.2f | %.0f | %.1f |\n", n, workers,
		cpu/float64(seconds)*100, wall/float64(seconds)*100, q(lat, .5), q(lat, .99), q(lat, 1), float64(bytes)*8/float64(seconds)/1e6,
		float64(create.Milliseconds())/float64(n), heap/float64(n))
}

// usage: bench <script.js> [seconds] [mode]
//   mode "all" (default): digests + N=1,5,10,15,30 single goroutine + 15,30 parallel
//   mode "sustain:N:workers": N matches for <seconds>, one line per 10 s window (thermal drift)
func main() {
	src, err := os.ReadFile(os.Args[1])
	must(err)
	seconds := 30
	if len(os.Args) > 2 {
		seconds, _ = strconv.Atoi(os.Args[2])
	}
	mode := "all"
	if len(os.Args) > 3 {
		mode = os.Args[3]
	}
	p, err := goja.Compile("hockey-bench.js", string(src), false)
	must(err)
	if strings.HasPrefix(mode, "field:") {
		field(p, mode, seconds)
		return
	}
	if strings.HasPrefix(mode, "indep:") {
		n, _ := strconv.Atoi(strings.Split(mode, ":")[1])
		independent(p, n, seconds)
		return
	}
	if strings.HasPrefix(mode, "sustain:") {
		f := strings.Split(mode, ":")
		n, _ := strconv.Atoi(f[1])
		w, _ := strconv.Atoi(f[2])
		sustain(p, n, seconds, w)
		return
	}
	// Determinism / engine parity: compare these lines with goja-node-ref.mjs output.
	for i := 0; i < 7; i++ {
		m := newMatch(p, i)
		for k := 0; k < 120*30; k++ {
			_, err := m.step(goja.Undefined(), m.vm.ToValue(k))
			must(err)
		}
		d, _ := m.vm.RunString("__digest()")
		ph, _ := m.vm.RunString("phase+' '+scores")
		sum := sha256.Sum256([]byte(d.String()))
		fmt.Printf("digest seed=%d %s %s %s phase=%s\n", i+1, chars[i], stages[i%5], hex.EncodeToString(sum[:])[:16], ph.String())
	}
	fmt.Printf("\ngoja bench %ds, %s/%s, NumCPU=%d, %s\n", seconds, runtime.GOOS, runtime.GOARCH, runtime.NumCPU(), runtime.Version())
	fmt.Println("| 경기 수 | 고루틴 | CPU (1코어 대비 %) | 벽시계 (실시간 대비 %) | 틱 묶음 p50 µs | p99 µs | 최대 µs | 60Hz 상태 Mbps | 경기 생성 ms | 경기당 힙 MiB |")
	fmt.Println("|---|---|---|---|---|---|---|---|---|---|")
	for _, n := range []int{1, 5, 10, 15, 30} {
		bench(p, n, seconds, 1)
	}
	w := runtime.NumCPU()
	for _, n := range []int{15, 30} {
		bench(p, n, seconds, w)
	}
}

// Real-time paced: ticks are scheduled at 120 Hz wall clock (like the host), so idle time is real idle
// and thermal behaviour resembles a live server. Reports per-10 s window: busy %, p99/max batch, late ticks.
func sustain(p *goja.Program, n, seconds, workers int) {
	ms := make([]*match, n)
	for i := range ms {
		ms[i] = newMatch(p, i)
	}
	fmt.Printf("sustain n=%d workers=%d seconds=%d NumCPU=%d %s\n", n, workers, seconds, runtime.NumCPU(), runtime.Version())
	fmt.Println("| 구간 s | CPU (1코어 대비 %) | 틱 묶음 p50 µs | p99 µs | 최대 µs | 예산(8333µs) 초과 틱 | 최대 밀림 ms |")
	fmt.Println("|---|---|---|---|---|---|---|")
	start := time.Now()
	period := time.Second / 120
	var lat []float64
	over, maxLag := 0, 0.0
	cpu0 := cpuSeconds()
	win := 0
	for k := 0; k < seconds*120; k++ {
		due := start.Add(time.Duration(k) * period)
		if d := time.Until(due); d > 0 {
			time.Sleep(d)
		} else if l := float64(-d) / 1e6; l > maxLag {
			maxLag = l
		}
		t := time.Now()
		var wg sync.WaitGroup
		for w := 0; w < workers; w++ {
			wg.Add(1)
			go func(w int) {
				defer wg.Done()
				for i := w; i < n; i += workers {
					ms[i].tick(k)
				}
			}(w)
		}
		wg.Wait()
		us := float64(time.Since(t).Microseconds())
		lat = append(lat, us)
		if us > 8333 {
			over++
		}
		if (k+1)%1200 == 0 {
			win++
			cpu := cpuSeconds() - cpu0
			fmt.Printf("| %d-%d | %.1f | %.0f | %.0f | %.0f | %d | %.1f |\n", (win-1)*10, win*10, cpu/10*100, q(lat, .5), q(lat, .99), q(lat, 1), over, maxLag)
			lat, over, maxLag, cpu0 = lat[:0], 0, 0, cpuSeconds()
		}
	}
}

// Proposed host shape: every match is its own goroutine with its own 120 Hz schedule (no cross-match barrier).
// Lag = how late a tick starts versus its due time; MatchRoom rejects input when lag > 100 ms.
func independent(p *goja.Program, n, seconds int) {
	ms := make([]*match, n)
	for i := range ms {
		ms[i] = newMatch(p, i)
	}
	fmt.Printf("independent n=%d seconds=%d NumCPU=%d %s\n", n, seconds, runtime.NumCPU(), runtime.Version())
	type rec struct{ dur, lag []float64 }
	recs := make([]rec, n)
	period := time.Second / 120
	start := time.Now().Add(20 * time.Millisecond)
	cpu0 := cpuSeconds()
	var wg sync.WaitGroup
	for i := range ms {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			// stagger matches inside one tick so they do not all wake at once
			off := time.Duration(i) * period / time.Duration(n)
			for k := 0; k < seconds*120; k++ {
				due := start.Add(off + time.Duration(k)*period)
				d := time.Until(due)
				if d > 0 {
					time.Sleep(d)
					d = 0
				}
				t := time.Now()
				ms[i].tick(k)
				recs[i].dur = append(recs[i].dur, float64(time.Since(t).Microseconds()))
				recs[i].lag = append(recs[i].lag, float64(-d)/1e6)
			}
		}(i)
	}
	wg.Wait()
	cpu := cpuSeconds() - cpu0
	var dur, lag []float64
	over := 0
	for _, r := range recs {
		dur = append(dur, r.dur...)
		lag = append(lag, r.lag...)
	}
	for _, l := range lag {
		if l > 100 {
			over++
		}
	}
	fmt.Println("| 경기 수 | CPU (1코어 대비 %) | 경기 틱 p50 µs | p99 µs | 최대 µs | 시작 밀림 p99 ms | 최대 밀림 ms | 100ms 초과 틱 |")
	fmt.Println("|---|---|---|---|---|---|---|---|")
	fmt.Printf("| %d | %.1f | %.0f | %.0f | %.0f | %.1f | %.1f | %d |\n", n, cpu/float64(seconds)*100, q(dur, .5), q(dur, .99), q(dur, 1), q(lag, .99), q(lag, 1), over)
}
