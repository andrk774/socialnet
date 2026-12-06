package httpapi

import (
	"fmt"
	"net/url"
	"testing"
	"time"
)

func TestAuditHundredMessageRetriesConverge(t *testing.T) {
	ts, srv, _ := setupFull(t, 10000)
	// Exercise convergence of 200 requests without exhausting the production
	// anti-spam burst. Rate-limit behavior is covered by separate tests.
	srv.msgLimiter = newIPRateLimiter(1000, 250)
	a, b := register(t, ts, "audit_sender"), register(t, ts, "audit_recipient")
	start := time.Now()
	var conv int64
	expected := map[int64]string{}
	for i := 0; i < 100; i++ {
		body := fmt.Sprintf("Синхронизация %03d 👋", i)
		payload := map[string]any{"body": body, "client_id": fmt.Sprintf("00000000-0000-4000-8000-%012d", i)}
		original := a.req("POST", p("/users/%d/messages", b.ID), payload, 201)
		conv = int64(original["conversation_id"].(float64))
		id := int64(original["id"].(float64))
		expected[id] = body
		// A lost ACK causes the independent retry to resend the same operation ID.
		replay := a.req("POST", p("/conversations/%d/messages", conv), payload, 200)
		if replay["id"] != original["id"] {
			t.Fatal("retry duplicated operation")
		}
	}
	got := map[int64]string{}
	path := p("/conversations/%d/messages?limit=50", conv)
	for {
		page := b.req("GET", path, nil, 200)
		for _, raw := range items(page) {
			m := raw.(map[string]any)
			id := int64(m["id"].(float64))
			if _, duplicate := got[id]; duplicate {
				t.Fatal("pagination duplicate")
			}
			got[id] = m["body"].(string)
		}
		if page["next_cursor"] == nil {
			break
		}
		path = p("/conversations/%d/messages?limit=50&before=%d", conv, int64(page["next_cursor"].(float64)))
	}
	if len(got) != 100 {
		t.Fatalf("got %d/100", len(got))
	}
	for id, body := range expected {
		if got[id] != body {
			t.Fatal("lost or corrupted text")
		}
	}
	t.Logf("100 operations + 100 retries, recipient paginated convergence: %s; HTTP synthetic clients, not Android", time.Since(start))
}

func TestAuditSearchTreatsSQLSyntaxAsData(t *testing.T) {
	ts := setup(t, 1000)
	a := register(t, ts, "auditsearch")
	register(t, ts, "auditother")
	for _, input := range []string{"' OR 1=1 --", "'); DROP TABLE users; --", "%_", "' UNION SELECT password_hash FROM users --"} {
		response := a.req("GET", p("/search?q=%s", url.QueryEscape(input)), nil, 200)
		if len(items(response)) != 0 {
			t.Fatalf("unexpected rows for literal input %q", input)
		}
	}
	if len(items(a.req("GET", p("/search?q=auditother"), nil, 200))) != 1 {
		t.Fatal("legitimate search changed")
	}
	a.req("GET", p("/users/me"), nil, 200)
}
