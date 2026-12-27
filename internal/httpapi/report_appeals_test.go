package httpapi

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestVKReportAppealSeparation(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "alice"), register(t, ts, "bob"), register(t, ts, "carol")
	mod, m2 := register(t, ts, "moder"), register(t, ts, "reviewer")
	for _, m := range []*tuser{mod, m2} {
		if err := setTestRole(t, s, m.ID, "moderator"); err != nil {
			t.Fatal(err)
		}
	}
	post := idOf(a.req("POST", p("/posts"), map[string]any{"text": "review sample"}, 201))
	req := map[string]any{"target_type": "post", "target_id": post, "reason": "Авторство"}
	id := idOf(b.req("POST", p("/reports"), req, 201))
	id2 := idOf(c.req("POST", p("/reports"), req, 201))
	mine := p("/reports/mine")
	if len(items(a.req("GET", mine, nil, 200))) != 0 {
		t.Fatal("target can read reporters")
	}
	appeal := p("/reports/%d/appeal", id)
	msg := map[string]any{"text": "Пожалуйста, проверьте ещё раз"}
	b.req("POST", appeal, msg, 404)
	mod.req("POST", p("/mod/reports/%d/resolve", id), map[string]any{"action": "dismiss", "note": "internal-memo", "explanation": "private-b"}, 204)
	for _, u := range []*tuser{b, c} {
		list := items(u.req("GET", mine, nil, 200))
		raw, _ := json.Marshal(list)
		if len(list) != 1 || strings.Contains(string(raw), "internal-memo") || strings.Contains(string(raw), "private-b") != (u == b) {
			t.Fatalf("receipt privacy %s", raw)
		}
	}
	c.req("POST", appeal, msg, 404)
	b.req("POST", appeal, msg, 204)
	b.req("POST", appeal, msg, 404)
	b.req("GET", p("/mod/appeals"), nil, 403)
	if len(items(mod.req("GET", p("/mod/appeals"), nil, 200))) != 0 || len(items(m2.req("GET", p("/mod/appeals"), nil, 200))) != 1 {
		t.Fatal("independent reviewer")
	}
	response := map[string]any{"action": "reopened", "reply": "Повторная проверка"}
	review := p("/mod/reports/%d/review-appeal", id)
	mod.req("POST", review, response, 409)
	m2.req("POST", review, response, 204)
	m2.req("POST", review, response, 409)
	r := items(b.req("GET", mine, nil, 200))[0].(map[string]any)
	if r["status"] != "open" || r["appeal_reply"] != response["reply"] {
		t.Fatalf("reopen %v", r)
	}
	c.req("POST", p("/reports/%d/appeal", id2), msg, 204)
	m2.req("POST", p("/mod/reports/%d/review-appeal", id2), map[string]any{"action": "upheld", "reply": "Решение подтверждено"}, 204)
	m2.req("POST", p("/mod/reports/%d/resolve", id), map[string]any{"action": "hide"}, 204)
	b.req("GET", p("/posts/%d", post), nil, 404)
	if items(c.req("GET", mine, nil, 200))[0].(map[string]any)["appeal_state"] != "upheld" {
		t.Fatal("wrong second decision")
	}
}
