package httpapi

import (
	"crypto/sha256"
	"encoding/hex"
	"net/netip"
	"os"
	"strings"
	"testing"

	"github.com/oschwald/maxminddb-golang/v2"
	"socialnet/internal/store"
)

func TestActivityLocation(t *testing.T) {
	loop := netip.MustParseAddr("::ffff:127.0.0.1")
	local := netip.MustParseAddr("fd00::1")
	ip := netip.MustParseAddr("81.2.69.160")
	if loginPlace(nil, nil) != "" || loginPlace(nil, &ip) != "" || loginPlace(nil, &loop) != "Локальное устройство" || loginPlace(nil, &local) != "Внутренняя сеть" {
		t.Fatal("network classification")
	}
	if path := os.Getenv("SOCIAL_TEST_CITY_DB"); path != "" {
		t.Log("checking offline City test record")
		db, e := maxminddb.Open(path)
		if e != nil {
			t.Fatal(e)
		}
		defer db.Close()
		if place := loginPlace(db, &ip); !strings.Contains(place, "Лондон") && !strings.Contains(place, "London") {
			t.Fatalf("test city %s", place)
		}
	}
}

func TestStaffActivityReviews(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	boss, staff, u, other := register(t, ts, "actorboss"), register(t, ts, "activitystaff"), register(t, ts, "activityperson"), register(t, ts, "anotheractor")
	ctx := t.Context()
	for _, actor := range []*tuser{boss, staff} {
		if e := setTestRole(t, s, actor.ID, "admin"); e != nil {
			t.Fatal(e)
		}
	}
	pool := s.store.Pool()
	sql := func(q string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, q, args...); err != nil {
			t.Fatal(err)
		}
	}
	share := p("/users/me/support-sharing")
	open := p("/staff/private/reviews")
	grant := func(scope string, enable bool) {
		t.Helper()
		out := u.req("PUT", share, map[string]any{"scope": scope, "enabled": enable}, 200)
		if (out[scope] != nil) != enable {
			t.Fatalf("share %s", scope)
		}
	}
	review := func(actor *tuser, scope string, code int) string {
		t.Helper()
		r := actor.req("POST", open, map[string]any{"scope": scope, "subject_id": u.ID, "reason": "Support request 200"}, code)
		if code != 201 {
			return ""
		}
		return p("/staff/private/reviews/%s", r["id"])
	}
	if u.req("GET", share, nil, 200)["videos"] != nil {
		t.Fatal("sharing on by default")
	}
	u.req("PUT", share, map[string]any{"scope": "search", "enabled": true}, 422)
	u.req("PUT", share, map[string]any{"scope": "music"}, 422)
	review(boss, "logins", 403)
	sql(`UPDATE staff_access SET permissions=ARRAY['users.read','private.logins.read','private.music.read','private.videos.read'] WHERE user_id=$1`, staff.ID)
	sql(`INSERT INTO identity_links(local_user_id,provider_id,issuer,subject) VALUES($1,'mango','https://id.mangoecosystem.ru/realms/mango-ecosystem','fixture-activity')`, u.ID)
	digest := sha256.Sum256([]byte("mango-activity-v1:fixture-activity"))
	hint := map[string]any{"link": hex.EncodeToString(digest[:])}
	boss.req("POST", p("/staff/activity/resolve"), hint, 403)
	matched := staff.req("POST", p("/staff/activity/resolve"), hint, 200)
	if int64(matched["id"].(float64)) != u.ID {
		t.Fatal("wrong subject")
	}
	sql(`DELETE FROM identity_links WHERE local_user_id=$1`, u.ID)
	staff.req("POST", p("/staff/activity/resolve"), hint, 404)
	review(staff, "videos", 403)
	review(staff, "music", 403)
	grant("videos", true)
	if other.req("GET", share, nil, 200)["videos"] != nil {
		t.Fatal("wrong subject")
	}
	review(staff, "music", 403)
	sql(`INSERT INTO security_events (user_id,type,ip,user_agent,created_at)
 VALUES($1,'login_new_device','192.0.2.24','Android synthetic test',now()),
 ($1,'login_mobile','192.0.2.25','older',now()-interval '31 days'),
 ($2,'login_oidc','192.0.2.26','another user',now())`, u.ID, other.ID)
	loginReview := review(staff, "logins", 201)
	logins := items(staff.req("GET", loginReview+"/logins", nil, 200))
	if len(logins) != 2 || logins[0].(map[string]any)["ip"] != "192.0.2.24" {
		t.Fatalf("login filter %d", len(logins))
	}
	card := staff.req("GET", p("/admin/users/%d", u.ID), nil, 200)
	for _, entry := range card["recent_security_events"].([]any) {
		event := entry.(map[string]any)
		if event["ip"] != nil || event["user_agent"] != "" {
			t.Fatal("unreviewed network information in basic user card")
		}
	}
	if card["last_login_at"] == nil {
		t.Fatal("new device login missing")
	}
	staff.req("GET", loginReview+"/videos", nil, 404)
	other.req("GET", loginReview+"/logins", nil, 403)
	sql("UPDATE security_events SET cleared_at=now() WHERE user_id=$1", u.ID)
	if len(items(staff.req("GET", loginReview+"/logins", nil, 200))) != 0 {
		t.Fatal("cleared login returned")
	}
	for _, audience := range []string{"everyone", "only_me"} {
		var id string
		if err := pool.QueryRow(ctx, `INSERT INTO videos(owner_id,title,status,duration_sec,source_sha256,audience,mp4)
    VALUES($1,'Clip '||$2::text,'ready',30,decode('00','hex'),$2,'360p') RETURNING id::text`, u.ID, audience).Scan(&id); err != nil {
			t.Fatal(err)
		}
		sql("INSERT INTO video_progress (user_id,video_id,position_sec) VALUES($1,$2,7)", u.ID, id)
	}
	videoReview := review(staff, "videos", 201)
	views := items(staff.req("GET", videoReview+"/videos", nil, 200))
	if len(views) != 1 || views[0].(map[string]any)["title"] != "Clip everyone" || views[0].(map[string]any)["position"] != float64(7) {
		t.Fatal("unexpected video access")
	}
	staff.req("GET", videoReview+"/access/videos", nil, 204)
	grant("videos", false)
	staff.req("GET", videoReview+"/access/videos", nil, 404)
	grant("videos", true)
	staff.req("GET", videoReview+"/videos", nil, 404)
	grant("music", true)
	if e := s.store.CreateTrack(ctx, store.NewTrack{ID: listenID, UploaderID: u.ID, Title: "SampleTune", Artist: "Studio", DurationSec: 120, Size: 50, SourceSHA: []byte(listenID)}); e != nil {
		t.Fatal(e)
	}
	sql("INSERT INTO track_listens(track_id,user_id) VALUES($1,$2)", listenID, u.ID)
	sql("INSERT INTO music_listen(user_id,ids,selected,position_ms,playing,sharing) VALUES($1,ARRAY[$2::uuid],0,100,true,false)", u.ID, listenID)
	music := review(staff, "music", 201) + "/music"
	read := func() map[string]any { return staff.req("GET", music, nil, 200) }
	if a := read(); len(items(a)) != 1 || a["playing"] != nil {
		t.Fatal("shared checkpoint while disabled")
	}
	sql("UPDATE music_listen SET sharing=true WHERE user_id=$1", u.ID)
	if read()["playing"] == nil {
		t.Fatal("no shared live track")
	}
	sql("UPDATE music_listen SET saved_at=now()-interval '19 seconds' WHERE user_id=$1", u.ID)
	if read()["playing"] != nil {
		t.Fatal("stale player marked live")
	}
	sql("UPDATE music_listen SET saved_at=now(),playing=false WHERE user_id=$1", u.ID)
	if read()["playing"] != nil {
		t.Fatal("paused track marked live")
	}
	sql("UPDATE tracks SET removed_at=now() WHERE id=$1", listenID)
	if len(items(read())) != 0 {
		t.Fatal("removed track returned")
	}
	var ok bool
	if err := pool.QueryRow(ctx, `SELECT count(distinct action)=3 AND bool_and(details::text NOT LIKE '%SampleTune%' AND details::text NOT LIKE '%Clip everyone%' AND details::text NOT LIKE '%192.0.2.24%')
   FROM audit_log WHERE actor_id=$1 AND action IN ('staff.private.logins','staff.private.music','staff.private.videos')`, staff.ID).Scan(&ok); err != nil || !ok {
		t.Fatal("audit fields", err)
	}
	sql("UPDATE support_activity_shares SET expires_at=now()-interval '1 second' WHERE user_id=$1", u.ID)
	staff.req("GET", music, nil, 403)
	sql("UPDATE staff_access SET permissions=ARRAY['private.logins.read'] WHERE user_id=$1", staff.ID)
	staff.req("GET", loginReview+"/logins", nil, 403)
}
