package httpapi

import (
	"crypto/sha256"
	"fmt"
	"testing"
	"time"
)

func TestPhotoHashCache(t *testing.T) {
	var c photoHashCache
	stamp := time.Now()
	key := photoHashKey{"first", 3, stamp}
	h := sha256.Sum256([]byte("abc"))
	c.remember(key, h)
	if v, ok := c.lookup(key); !ok || v != h {
		t.Fatal("digest not found")
	}
	for _, k := range []photoHashKey{{"other", 3, stamp}, {"first", 4, stamp}, {"first", 3, stamp.Add(time.Second)}} {
		if _, ok := c.lookup(k); ok {
			t.Fatal("stale digest")
		}
	}
	for i := range 2200 {
		c.remember(photoHashKey{fmt.Sprint(i), 3, stamp}, h)
	}
	if len(c.sums) > 2048 {
		t.Fatal("unbounded cache")
	}
}
