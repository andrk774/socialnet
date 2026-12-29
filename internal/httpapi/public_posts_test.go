package httpapi

import (
	"slices"
	"testing"
)

func TestReviewOwnPublicPosts(t *testing.T) {
	ts := setup(t, 1000)
	author := register(t, ts, "reviewowner")
	friend := register(t, ts, "reviewfriend")
	viewer := register(t, ts, "reviewviewer")
	befriend(t, author, friend)
	create := func(person *tuser, audience string) int64 {
		return idOf(person.req("POST", p("/posts"), map[string]any{"text": "privacy fixture", "audience": audience}, 201))
	}
	review := p("/users/me/public-posts")
	empty := author.req("GET", review, nil, 200)
	if empty["count"] != float64(0) || len(empty["sample"].([]any)) != 0 {
		t.Fatal("empty review", empty)
	}
	published := make([]int64, 6)
	for i := range published {
		published[i] = create(author, "everyone")
	}
	friends := create(author, "friends")
	private := create(author, "only_me")
	unrelated := create(viewer, "everyone")
	removed := create(author, "everyone")
	author.req("DELETE", p("/posts/%d", removed), nil, 204)
	community := idOf(author.req("POST", p("/communities"), map[string]any{"slug": "privacy_review", "name": "Review"}, 201))
	groupPost := idOf(author.req("POST", p("/posts"), map[string]any{"text": "Club", "community_id": community}, 201))
	first := author.req("GET", review, nil, 200)
	selection := first["sample"].([]any)
	if first["count"] != float64(6) || len(selection) != 5 || selection[0] != float64(published[5]) {
		t.Fatal("unexpected selection", first)
	}
	confirm := map[string]any{"revision": first["revision"], "confirm": true}
	author.req("PATCH", review, map[string]any{"revision": first["revision"]}, 422)
	viewer.req("PATCH", review, confirm, 409)
	viewer.req("GET", p("/posts/%d", published[0]), nil, 200)
	// A different set of posts with the same count requires another review.
	author.req("PATCH", p("/posts/%d", published[0]), map[string]any{"audience": "only_me"}, 200)
	newest := create(author, "everyone")
	author.req("PATCH", review, confirm, 409)
	viewer.req("GET", p("/posts/%d", newest), nil, 200)
	current := author.req("GET", review, nil, 200)
	confirm["revision"] = current["revision"]
	codes := make(chan int, 2)
	for range 2 {
		go func() { code, _ := author.do("PATCH", review, author.Token, confirm); codes <- code }()
	}
	result := []int{<-codes, <-codes}
	slices.Sort(result)
	if !slices.Equal(result, []int{200, 409}) {
		t.Fatal("concurrent confirmation", result)
	}
	if current := author.req("GET", review, nil, 200); current["count"] != float64(0) {
		t.Fatal("still public", current)
	}
	for _, id := range append(published[1:], newest) {
		viewer.req("GET", p("/posts/%d", id), nil, 404)
		friend.req("GET", p("/posts/%d", id), nil, 200)
	}
	friend.req("GET", p("/posts/%d", friends), nil, 200)
	friend.req("GET", p("/posts/%d", private), nil, 404)
	friend.req("GET", p("/posts/%d", published[0]), nil, 404)
	viewer.req("GET", p("/posts/%d", groupPost), nil, 200)
	author.req("GET", p("/posts/%d", unrelated), nil, 200)
	future := create(author, "everyone")
	author.req("PATCH", review, confirm, 409)
	viewer.req("GET", p("/posts/%d", future), nil, 200)
}

func TestSharedPostRetainsAudience(t *testing.T) {
	ts := setup(t, 1000)
	owner := register(t, ts, "shareowner")
	friend := register(t, ts, "sharefriend")
	viewer := register(t, ts, "shareviewer")
	befriend(t, owner, friend)
	id := idOf(owner.req("POST", p("/posts"), map[string]any{"text": "only selected friends #selectedpost", "audience": "list", "audience_ids": []int64{friend.ID}}, 201))
	url := p("/posts/%d", id)
	friend.req("GET", url, nil, 200)
	if m := friend.req("PUT", url+"/share", nil, 200); len(m) != 1 || m["shares_count"] != float64(1) {
		t.Fatal("share returned more than a counter")
	}
	viewer.req("GET", url, nil, 404)
	viewer.req("PUT", url+"/share", nil, 404)
	friend.req("DELETE", p("/users/%d/friend", owner.ID), nil, 200)
	friend.req("GET", url, nil, 404)
	friend.req("GET", url+"/comments", nil, 404)
	friend.req("PUT", url+"/share", nil, 404)
	if got := items(friend.req("GET", p("/hashtags/selectedpost/posts"), nil, 200)); len(got) != 0 {
		t.Fatal("restricted post visible via hashtag")
	}
	if got := owner.req("GET", url, nil, 200); got["audience"] != "list" {
		t.Fatal("share changed audience")
	}
}
