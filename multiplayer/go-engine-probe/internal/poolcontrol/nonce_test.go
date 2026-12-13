package poolcontrol

import (
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestNonceConcurrentReplayAndCapacity(t *testing.T) {
	now := time.UnixMilli(1800000000000)
	c, e := NewNonceCache(1)
	if e != nil {
		t.Fatal(e)
	}
	q := Request{Nonce: strings.Repeat("a", 48), IssuedAt: now.UnixMilli(), ExpiresAt: now.Add(time.Second).UnixMilli()}
	var successes atomic.Int64
	var wg sync.WaitGroup
	for i := 0; i < 32; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if c.Accept(q, now) == nil {
				successes.Add(1)
			}
		}()
	}
	wg.Wait()
	if successes.Load() != 1 {
		t.Fatalf("accepted %d times", successes.Load())
	}
	other := Request{Nonce: strings.Repeat("b", 48), IssuedAt: now.UnixMilli(), ExpiresAt: now.Add(5 * time.Second).UnixMilli()}
	if c.Accept(other, now) == nil {
		t.Fatal("capacity exceeded")
	}
	other.IssuedAt = now.Add(4 * time.Second).UnixMilli()
	other.ExpiresAt = now.Add(5 * time.Second).UnixMilli()
	if c.Accept(other, now.Add(4*time.Second)) != nil {
		t.Fatal("expired entry not removed")
	}
}

