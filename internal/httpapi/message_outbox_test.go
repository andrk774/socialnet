package httpapi

import (
	"sync"
	"testing"
)

func TestMessageOutboxIdempotency(t *testing.T) {
	ts := setup(t, 1000)
	alice, bob := register(t, ts, "outalice"), register(t, ts, "outbob")
	key := "1268f85b-f64a-4c22-9515-1a983f7b5cc4"
	request := map[string]any{"body": "offline message", "client_id": key}
	first := alice.req("POST", p("/users/%d/messages", bob.ID), request, 201)
	conv := int64(first["conversation_id"].(float64))
	second := alice.req("POST", p("/conversations/%d/messages", conv), request, 200)
	if first["id"] != second["id"] {
		t.Fatal("retry created duplicate", first, second)
	}
	alice.req("POST", p("/conversations/%d/messages", conv), map[string]any{"body": "changed", "client_id": key}, 409)
	alice.req("POST", p("/conversations/%d/messages", conv), map[string]any{"body": "invalid", "client_id": "bad"}, 422)
	bob.req("POST", p("/conversations/%d/messages", conv), request, 201)
	got := items(alice.req("GET", p("/conversations/%d/messages", conv), nil, 200))
	if len(got) != 2 {
		t.Fatalf("expected one message per sender: %v", got)
	}
}

func TestMessageOutboxConcurrentRetry(t *testing.T) {
	ts := setup(t, 1000)
	alice, bob := register(t, ts, "parallelalice"), register(t, ts, "parallelbob")
	first := alice.req("POST", p("/users/%d/messages", bob.ID), map[string]any{"body": "fixture"}, 201)
	conv := int64(first["conversation_id"].(float64))
	var wg sync.WaitGroup
	type result struct {
		code int
		data map[string]any
	}
	results := make(chan result, 8)
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			code, data := alice.do("POST", p("/conversations/%d/messages", conv), alice.Token, map[string]any{"body": "concurrent", "client_id": "2268f85b-f64a-4c22-9515-1a983f7b5cc4"})
			results <- result{code, data}
		}()
	}
	wg.Wait()
	close(results)
	created := 0
	var id any
	for r := range results {
		if r.code == 201 {
			created++
		} else if r.code != 200 {
			t.Fatalf("unexpected response %d: %v", r.code, r.data)
		}
		if id == nil {
			id = r.data["id"]
		}
		if id != r.data["id"] {
			t.Fatal("duplicate message")
		}
	}
	if created != 1 {
		t.Fatalf("created %d times", created)
	}
}
