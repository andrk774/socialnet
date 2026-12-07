package httpapi

import (
	"fmt"
	"testing"
)

func TestPlatformPrograms(t *testing.T) {
	ts, _, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "alice"), register(t, ts, "bob"), register(t, ts, "carl")
	for _, kind := range []string{"testers", "crowd"} {
		base := p("/programs/" + kind)
		id := idOf(a.req("POST", base, map[string]any{"title": "Project", "instructions": "Follow the instructions", "version": "1.0"}, 201))
		project := base + fmt.Sprintf("/%d", id)
		c.req("PATCH", project, map[string]any{"status": "closed"}, 403)
		data := map[string]any{"answer": "label A"}
		if kind == "testers" {
			data = map[string]any{"title": "Bug", "steps": "Open page", "expected": "Content", "actual": "Blank", "environment": "Browser", "version": "1.0"}
		}
		a.req("POST", project+"/submissions", data, 409)
		b.req("POST", project+"/submissions", map[string]any{"unknown": "bad"}, 422)
		sid := idOf(b.req("POST", project+"/submissions", data, 201))
		if kind == "crowd" {
			b.req("POST", project+"/submissions", data, 409)
		}
		if len(items(c.req("GET", project+"/submissions", nil, 200))) != 0 {
			t.Fatal("other participant saw private answer")
		}
		if len(items(a.req("GET", project+"/submissions", nil, 200))) != 1 {
			t.Fatal("owner cannot review")
		}
		review := project + fmt.Sprintf("/submissions/%d", sid)
		b.req("PATCH", review, map[string]any{"status": "accepted"}, 403)
		a.req("PATCH", review, map[string]any{"status": "accepted", "review": "Checked"}, 200)
		got := items(b.req("GET", project+"/submissions", nil, 200))[0].(map[string]any)
		if got["status"] != "accepted" || got["review"] != "Checked" {
			t.Fatal(got)
		}
		a.req("PATCH", project, map[string]any{"status": "closed"}, 200)
		c.req("POST", project+"/submissions", data, 409)
		c.req("GET", p("/programs/unknown"), nil, 404)
	}
}
