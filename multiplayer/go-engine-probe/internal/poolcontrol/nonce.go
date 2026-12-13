package poolcontrol

import (
	"errors"
	"sync"
	"time"
)

// NonceCache is a bounded in-process replay guard. It is intentionally not a
// mutation receipt store; process restarts must issue a new host boot ID.
type NonceCache struct {
	mu      sync.Mutex
	entries map[string]int64
	limit   int
}

func NewNonceCache(limit int) (*NonceCache, error) {
	if limit < 1 || limit > 65536 {
		return nil, errors.New("invalid nonce limit")
	}
	return &NonceCache{entries: make(map[string]int64), limit: limit}, nil
}

// Accept must be called only after the envelope signature is verified.
func (c *NonceCache) Accept(q Request, now time.Time) error {
	if c == nil || !id48.MatchString(q.Nonce) || q.IssuedAt < now.Add(-3*time.Second).UnixMilli() || q.IssuedAt > now.Add(3*time.Second).UnixMilli() || q.ExpiresAt <= q.IssuedAt || q.ExpiresAt-q.IssuedAt > 5000 || q.ExpiresAt+3000 <= now.UnixMilli() {
		return errors.New("invalid nonce")
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	for nonce, expiry := range c.entries {
		if expiry <= now.UnixMilli() {
			delete(c.entries, nonce)
		}
	}
	if _, ok := c.entries[q.Nonce]; ok {
		return errors.New("replayed nonce")
	}
	if len(c.entries) >= c.limit {
		return errors.New("nonce capacity")
	}
	c.entries[q.Nonce] = q.ExpiresAt + 3000
	return nil
}

