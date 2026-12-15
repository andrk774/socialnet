package httpapi

import "testing"

func TestRecommendationPolicyValidation(t *testing.T) {
	for _, value := range []recommendationPolicy{
		{Mode: "balanced", Rollout: 1, Revision: 1},
		{Mode: "other", Revision: 1},
		{Mode: "recent", Rollout: -1, Revision: 1},
		{Mode: "diverse", Rollout: 101, Revision: 1},
		{Mode: "recent", Rollout: 10},
	} {
		if value.valid() {
			t.Fatal(value)
		}
	}
}
func TestRecommendationPolicyRollout(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	admin, reader, author := register(t, ts, "policyadmin"), register(t, ts, "policyreader"), register(t, ts, "policyauthor")
	if err := setTestRole(t, s, admin.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	path := p("/admin/recommendations")
	reader.req("GET", path, nil, 403)
	reader.req("PUT", path, map[string]any{}, 403)
	current := admin.req("GET", path, nil, 200)
	if current["mode"] != "balanced" || current["rollout"] != float64(0) {
		t.Fatal(current)
	}
	first := idOf(author.req("POST", p("/posts"), map[string]any{"text": "#hike Lake"}, 201))
	second := idOf(author.req("POST", p("/posts"), map[string]any{"text": "City"}, 201))
	author.req("POST", p("/posts"), map[string]any{"text": "Private", "audience": "only_me"}, 201)
	reader.req("PUT", p("/feed/preferences"), map[string]any{"topics": []string{"hike"}}, 200)
	check := func(id int64) {
		t.Helper()
		posts := items(reader.req("GET", p("/feed?mode=recommendations"), nil, 200))
		if len(posts) != 2 || idOf(posts[0].(map[string]any)) != id {
			t.Fatal(posts)
		}
	}
	check(first)
	current["mode"] = "recent"
	current["rollout"] = 101
	admin.req("PUT", path, current, 422)
	current["rollout"] = 100
	updated := admin.req("PUT", path, current, 200)
	admin.req("PUT", path, current, 409)
	check(second)
	updated["rollout"] = 0
	admin.req("PUT", path, updated, 200)
	check(first)
}
