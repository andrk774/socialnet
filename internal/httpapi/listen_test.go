package httpapi

import (
	"fmt"
	"testing"

	"socialnet/internal/store"
)

const listenID = "fccc4361-3064-486e-9069-a3f700000001"

func TestListenValidation(t *testing.T) {
	if !validListen(store.ListenSave{IDs: []string{listenID}}) {
		t.Fatal("single track")
	}
	for _, v := range []store.ListenSave{
		{}, {IDs: []string{"other"}}, {IDs: []string{listenID}, Index: -1}, {IDs: []string{listenID}, Index: 1},
		{IDs: []string{listenID}, PositionMS: -1}, {IDs: []string{listenID}, PositionMS: 86400001},
		{IDs: []string{listenID}, Revision: "invalid"}, {IDs: make([]string, 201)},
	} {
		if validListen(v) {
			t.Fatalf("accepted %+v", v)
		}
	}
}

func TestListenAccessAndTransfer(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "listen_host"), register(t, ts, "listen_friend")
	c := newClient(t, ts.URL)
	const base = "/api/v1/music/listen"
	friend := fmt.Sprintf("%s/%d", base, a.ID)
	ctx := t.Context()
	request := func(method, path, token string, body any, want int) map[string]any {
		t.Helper()
		code, out := c.do(method, path, token, body)
		if code != want {
			t.Fatalf("%s %s: %d %v", method, path, code, out)
		}
		return out
	}
	sql := func(query string, args ...any) {
		t.Helper()
		if _, err := s.store.Pool().Exec(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	const other = "fccc4361-3064-486e-9069-a3f700000002"
	for _, id := range []string{listenID, other} {
		if err := s.store.CreateTrack(ctx, store.NewTrack{ID: id, UploaderID: a.ID, Title: "Title", Artist: "Artist", DurationSec: 120, Size: 50, SourceSHA: []byte(id)}); err != nil {
			t.Fatal(err)
		}
	}
	request("GET", base, "", nil, 401)
	request("PUT", base, a.Token, map[string]any{"ids": []string{"bad"}}, 422)
	body := map[string]any{"ids": []string{other, listenID, other}, "index": 1, "position_ms": 9300}
	rev := request("PUT", base, a.Token, body, 200)["revision"]
	if _, err := s.store.Follow(ctx, b.ID, a.ID); err != nil {
		t.Fatal(err)
	}
	request("GET", friend, b.Token, nil, 404)
	sql("UPDATE music_listen SET playing=true,saved_at=now()-interval '25 seconds' WHERE user_id=$1", a.ID)
	stale := request("GET", base, a.Token, nil, 200)["state"].(map[string]any)
	if stale["resume_audio"] != true || stale["playing"] != false {
		t.Fatal(stale)
	}
	sql("UPDATE music_listen SET saved_at=now()-interval '11 minutes' WHERE user_id=$1", a.ID)
	if request("GET", base, a.Token, nil, 200)["state"].(map[string]any)["resume_audio"] != nil {
		t.Fatal("resumed an old session")
	}
	body["sharing"] = true
	body["revision"] = rev
	rev = request("PUT", base, a.Token, body, 200)["revision"]
	request("GET", friend, b.Token, nil, 404)
	if _, err := s.store.Follow(ctx, a.ID, b.ID); err != nil {
		t.Fatal(err)
	}
	page := request("GET", base, b.Token, nil, 200)
	if page["state"] != nil || len(page["friends"].([]any)) != 1 {
		t.Fatal(page)
	}
	live := request("GET", friend, b.Token, nil, 200)
	track := live["track"].(map[string]any)
	if len(live) != 3 || track["id"] != listenID || track["in_my_music"] != false || live["position_ms"] != float64(9300) {
		t.Fatal(live)
	}
	state := request("GET", base, a.Token, nil, 200)["state"].(map[string]any)
	if len(state["tracks"].([]any)) != 3 || state["index"] != float64(1) || state["revision"] != rev {
		t.Fatal(state)
	}
	request("PUT", base, a.Token, body, 409)
	sql("UPDATE users SET online_visibility='only_me' WHERE id=$1", a.ID)
	request("GET", friend, b.Token, nil, 404)
	request("PUT", base, a.Token, body, 403)
	sql("UPDATE users SET online_visibility='everyone', profile_visibility='only_me' WHERE id=$1", a.ID)
	request("GET", friend, b.Token, nil, 404)
	sql("UPDATE users SET profile_visibility='friends' WHERE id=$1", a.ID)
	sql("UPDATE music_listen SET saved_at=now()-interval '25 seconds' WHERE user_id=$1", a.ID)
	request("GET", friend, b.Token, nil, 404)
	body["revision"] = rev
	rev = request("PUT", base, a.Token, body, 200)["revision"]
	if err := s.store.Block(ctx, b.ID, a.ID); err != nil {
		t.Fatal(err)
	}
	request("GET", friend, b.Token, nil, 404)
	if len(request("GET", base, b.Token, nil, 200)["friends"].([]any)) != 0 {
		t.Fatal("blocked session listed")
	}
	sql("UPDATE tracks SET removed_at=now() WHERE id=$1", listenID)
	state = request("GET", base, a.Token, nil, 200)["state"].(map[string]any)
	if len(state["tracks"].([]any)) != 2 || state["position_ms"] != float64(0) || state["sharing"] != false {
		t.Fatal(state)
	}
	request("PUT", base, a.Token, body, 404)
	request("DELETE", base, a.Token, nil, 204)
	body["revision"] = rev
	body["index"] = 0
	request("PUT", base, a.Token, body, 409)
	if request("GET", base, a.Token, nil, 200)["state"] != nil {
		t.Fatal("deleted queue restored")
	}
}

func TestMusicPoll(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	host, friend := register(t, ts, "poll_host"), register(t, ts, "poll_friend")
	c := newClient(t, ts.URL)
	ctx := t.Context()
	const path = "/api/v1/music/listen"
	votes := fmt.Sprintf("%s/%d/votes", path, host.ID)
	call := func(method, url, token string, v any, want int) map[string]any {
		t.Helper()
		code, out := c.do(method, url, token, v)
		if code != want {
			t.Fatalf("%s %s: got %d want %d, %v", method, url, code, want, out)
		}
		return out
	}
	ids := []string{listenID, "fccc4361-3064-486e-9069-a3f700000002", "fccc4361-3064-486e-9069-a3f700000003", "fccc4361-3064-486e-9069-a3f700000004"}
	for _, id := range ids {
		if err := s.store.CreateTrack(ctx, store.NewTrack{ID: id, UploaderID: host.ID, Title: "Song", Artist: "Artist", DurationSec: 120, Size: 50, SourceSHA: []byte(id)}); err != nil {
			t.Fatal(err)
		}
	}
	body := map[string]any{"ids": ids, "poll": ids[1:3]}
	call("PUT", path, host.Token, body, 422)
	body["sharing"] = true
	body["revision"] = call("PUT", path, host.Token, body, 200)["revision"]
	call("GET", votes, friend.Token, nil, 404)
	if _, err := s.store.Follow(ctx, host.ID, friend.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.store.Follow(ctx, friend.ID, host.ID); err != nil {
		t.Fatal(err)
	}
	poll := call("GET", votes, friend.Token, nil, 200)
	if len(poll["options"].([]any)) != 2 || poll["track_id"] != listenID || len(poll) != 3 {
		t.Fatal(poll)
	}
	vote := map[string]any{"round": poll["round"], "track_id": ids[3]}
	call("PUT", votes, friend.Token, vote, 404)
	for _, id := range ids[1:3] {
		vote["track_id"] = id
		call("PUT", votes, friend.Token, vote, 204)
	}
	body["revision"] = call("PUT", path, host.Token, body, 200)["revision"]
	options := call("GET", votes, host.Token, nil, 200)["options"].([]any)
	leader := options[0].(map[string]any)
	if leader["id"] != ids[2] || leader["votes"] != float64(1) || leader["mine"] != false || options[1].(map[string]any)["votes"] != float64(0) {
		t.Fatal(options)
	}
	body["index"] = 3
	call("PUT", path, host.Token, body, 200)
	call("PUT", votes, friend.Token, vote, 404)
	if err := s.store.Block(ctx, host.ID, friend.ID); err != nil {
		t.Fatal(err)
	}
	call("GET", votes, friend.Token, nil, 404)
}

func TestMusicProfilePrivacy(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	host, visitor := register(t, ts, "status_host"), register(t, ts, "status_viewer")
	c := newClient(t, ts.URL)
	ctx := t.Context()
	if err := s.store.CreateTrack(ctx, store.NewTrack{ID: listenID, UploaderID: host.ID, Title: "Test", Artist: "Artist", DurationSec: 120, Size: 50, SourceSHA: []byte(listenID)}); err != nil {
		t.Fatal(err)
	}
	const base = "/api/v1/music/listen"
	live := fmt.Sprintf("%s/%d", base, host.ID)
	status := func(want bool) {
		t.Helper()
		code, out := c.do("GET", live+"?status=1", visitor.Token, nil)
		track, ok := out["status"].(map[string]any)
		if code != 200 || len(out) != 1 || ok != want || (ok && (len(track) != 3 || track["id"] != listenID)) {
			t.Fatalf("visibility %v: %d %v", want, code, out)
		}
	}
	set := func(query string) {
		t.Helper()
		if _, err := s.store.Pool().Exec(ctx, query, host.ID); err != nil {
			t.Fatal(err)
		}
	}
	body := map[string]any{"ids": []string{listenID}, "playing": true}
	save := func(want int) {
		t.Helper()
		if code, out := c.do("PUT", base, host.Token, body); code != want {
			t.Fatalf("update: %d %v", code, out)
		}
	}
	save(200)
	status(false)
	body["profile_status"] = true
	save(200)
	status(true)
	if code, _ := c.do("GET", live, visitor.Token, nil); code != 404 {
		t.Fatal("profile status exposed joint playback")
	}
	set("UPDATE music_listen SET saved_at=now()-interval '25 seconds' WHERE user_id=$1")
	status(false)
	body["playing"] = false
	save(200)
	status(false)
	body["playing"] = true
	save(200)
	set("UPDATE users SET online_visibility='only_me' WHERE id=$1")
	status(false)
	save(403)
	set("UPDATE users SET online_visibility='everyone',profile_visibility='friends' WHERE id=$1")
	status(false)
	if _, err := s.store.Follow(ctx, visitor.ID, host.ID); err != nil {
		t.Fatal(err)
	}
	status(false)
	if _, err := s.store.Follow(ctx, host.ID, visitor.ID); err != nil {
		t.Fatal(err)
	}
	status(true)
	if err := s.store.Block(ctx, host.ID, visitor.ID); err != nil {
		t.Fatal(err)
	}
	status(false)
}
