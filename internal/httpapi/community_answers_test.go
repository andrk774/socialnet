package httpapi

import (
	"socialnet/internal/store"
	"testing"
)

func TestCommunityAnswers(t *testing.T) {
	ts := setup(t, 1000)
	a, b := register(t, ts, "sourcea"), register(t, ts, "sourceb")
	cid := idOf(a.req("POST", p("/communities"), map[string]any{"name": "Sources", "slug": "sources"}, 201))
	wiki := p("/communities/%d/sections/wiki", cid)
	a.req("POST", wiki, map[string]any{"title": "Rules", "body": "Northcamp at dawn"}, 200)
	_, doc := uploadFile(t, ts, a, "/api/v1/documents", "map.txt", []byte("Northcamp parking"), nil)
	post := idOf(a.req("POST", p("/posts"), map[string]any{"community_id": cid, "text": "Northcamp schedule", "document_ids": []any{doc["id"]}}, 201))
	find := func(n int) {
		res := b.req("POST", p("/communities/%d/answers", cid), map[string]any{"query": "NORTHCAMP"}, 200)
		if len(res["sources"].([]any)) != n || res["answer"] != "" {
			t.Fatal(res)
		}
	}
	find(3)
	a.req("PUT", wiki+"/permissions", map[string]any{"read_role": "member", "write_role": "editor"}, 200)
	find(2)
	a.req("DELETE", p("/posts/%d", post), nil, 204)
	find(0)
	src := []store.CommunitySource{{URL: "/p/1"}}
	if answer, _ := citedAnswer(`{"answer":"bogus","source":2}`, src); answer != "" {
		t.Fatal("bad citation")
	}
	if answer, _ := citedAnswer(`{"answer":"dawn","source":1}`, src); answer != "dawn" {
		t.Fatal("citation")
	}
}
