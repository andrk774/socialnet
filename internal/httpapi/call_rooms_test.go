package httpapi

import (
	"context"
	"encoding/json"
	"github.com/jackc/pgx/v5/pgxpool"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"socialnet/internal/config"
	"socialnet/internal/db"
	"socialnet/internal/mailer"
	"socialnet/internal/store"
	"strings"
	"testing"
	"time"
)

func TestConferenceDatabaseAndBrowser(t *testing.T) {
	if os.Getenv("CONFERENCE_INTEGRATION_TEST") != "1" {
		t.Skip("set CONFERENCE_INTEGRATION_TEST=1 on a disposable DB")
	}
	u, e := url.Parse(os.Getenv("TEST_DATABASE_URL"))
	if e != nil || u.Hostname() != "127.0.0.1" || !strings.HasSuffix(u.Path, "_socialnet_test") {
		t.Fatal("requires loopback disposable *_socialnet_test database")
	}
	localCallRelay(t)
	ts, srv := setupConferenceTest(t)
	a, b, c := register(t, ts, "roomalice"), register(t, ts, "roombob"), register(t, ts, "roomoutsider")
	conv, err := srv.store.CreateGroup(context.Background(), a.ID, "Test room", []int64{b.ID})
	if err != nil {
		t.Fatal(err)
	}
	made := a.req("POST", p("/call-rooms"), map[string]any{"conversation_id": conv, "title": "Private conference"}, 201)
	id := made["id"].(string)
	c.req("GET", p("/call-rooms/"+id), nil, 404)
	c.req("POST", p("/call-rooms"), map[string]any{"conversation_id": conv, "title": "Not mine"}, 404)
	ca, cb := "00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002"
	a.req("POST", p("/call-rooms/"+id+"/action"), map[string]any{"action": "join", "client": ca}, 200)
	b.req("POST", p("/call-rooms/"+id+"/action"), map[string]any{"action": "join", "client": cb}, 200)
	b.req("POST", p("/call-rooms/"+id+"/action"), map[string]any{"action": "end", "client": cb}, 403)
	a.req("POST", p("/call-rooms/"+id+"/action"), map[string]any{"action": "record", "client": ca, "value": true}, 422)
	b.req("POST", p("/call-rooms/"+id+"/action"), map[string]any{"action": "chat", "client": ca, "text": "spoof"}, 403)
	// Archive is separate from public videos, with idempotent upload and current ACL.
	recordID := "00000000-0000-4000-8000-000000000009"
	recordPath := p("/call-rooms/" + id + "/recordings/" + recordID)
	recordData := append([]byte{0x1a, 0x45, 0xdf, 0xa3}, []byte("webm-test-fixture")...)
	checkUpload := func(user *tuser, payload []byte, status int) {
		t.Helper()
		code, body := uploadFile(t, ts, user, recordPath, "record.webm", payload, nil)
		if code != status {
			t.Fatalf("record upload %d want %d: %v", code, status, body)
		}
	}
	checkUpload(c, recordData, 404)
	checkUpload(b, recordData, 403)
	checkUpload(a, []byte("<html>not a recording</html>"), 415)
	checkUpload(a, recordData, 201)
	checkUpload(a, recordData, 200)
	checkUpload(a, append(recordData, 'x'), 409)
	checkDownload := func(user *tuser, status int) {
		t.Helper()
		req, _ := http.NewRequest("GET", ts.URL+recordPath, nil)
		req.Header.Set("Authorization", "Bearer "+user.Token)
		res, e := http.DefaultClient.Do(req)
		if e != nil {
			t.Fatal(e)
		}
		defer res.Body.Close()
		body, _ := io.ReadAll(res.Body)
		if res.StatusCode != status {
			t.Fatalf("record download %d want %d: %s", res.StatusCode, status, body)
		}
		if status == 200 && (!strings.Contains(res.Header.Get("Cache-Control"), "private") || !strings.Contains(res.Header.Get("Content-Disposition"), "attachment") || string(body) != string(recordData)) {
			t.Fatal("unsafe archive response")
		}
	}
	checkDownload(b, 200)
	checkDownload(c, 404)
	c.req("GET", p("/call-rooms/"+id+"/recordings"), nil, 404)
	_, err = srv.store.Pool().Exec(context.Background(), `DELETE FROM conversation_state WHERE conversation_id=$1 AND user_id=$2`, conv, b.ID)
	if err != nil {
		t.Fatal(err)
	}
	b.req("GET", p("/call-rooms/"+id+"?client="+cb), nil, 404)
	checkDownload(b, 404)
	view := a.req("GET", p("/call-rooms/"+id+"?client="+ca), nil, 200)
	raw, _ := json.Marshal(view)
	if strings.Contains(string(raw), cb) {
		t.Fatal("removed member connection retained")
	}
	a.req("POST", p("/call-rooms/"+id+"/action"), map[string]any{"action": "end", "client": ca}, 200)
	checkDownload(a, 200)
	if _, err = srv.store.Pool().Exec(context.Background(), `UPDATE call_rooms SET expires_at=now()-interval '1 second' WHERE id=$1`, id); err != nil {
		t.Fatal(err)
	}
	checkDownload(a, 404)
	if os.Getenv("CONFERENCE_BROWSER_TEST") != "1" {
		return
	}
	viewer := register(t, ts, "roomviewer")
	conv, err = srv.store.CreateGroup(context.Background(), a.ID, "Browser test room", []int64{b.ID, viewer.ID})
	if err != nil {
		t.Fatal(err)
	}
	// Browser signs in through the real login endpoint; no credentials in command arguments.
	dir := t.TempDir()
	fixture := filepath.Join(dir, "fixture.json")
	data, _ := json.Marshal(map[string]any{"base": ts.URL, "conversation": conv, "users": []string{"roomalice", "roombob", "roomviewer"}})
	if err = os.WriteFile(fixture, data, 0600); err != nil {
		t.Fatal(err)
	}
	if target := os.Getenv("CONFERENCE_EXTERNAL_FIXTURE"); target != "" {
		external, _ := json.Marshal(map[string]any{"base": os.Getenv("CONFERENCE_BROWSER_BASE"), "conversation": conv, "users": []string{"roomalice", "roombob", "roomviewer"}})
		if err = os.WriteFile(target, external, 0600); err != nil {
			t.Fatal(err)
		}
		deadline := time.Now().Add(8 * time.Minute)
		for time.Now().Before(deadline) {
			if result, e := os.ReadFile(target + ".done"); e == nil {
				if strings.TrimSpace(string(result)) != "ok" {
					t.Fatal("external browser failed")
				}
				return
			}
			time.Sleep(500 * time.Millisecond)
		}
		t.Fatal("external browser did not finish")
		return
	}
	script, err := filepath.Abs("../../web/e2e/conference.cjs")
	if err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command("node", script, fixture)
	cmd.Env = os.Environ()
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("conference browser: %v\n%s", err, out)
	}
	t.Log(string(out))
}

// The disposable database may be reached through a high-latency SSH tunnel.
// Keep the relaxed connection deadline in this opt-in fixture, not production.
func setupConferenceTest(t *testing.T) (*httptest.Server, *Server) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
	t.Cleanup(cancel)
	pool, err := pgxpool.New(ctx, os.Getenv("TEST_DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if err = pool.Ping(ctx); err != nil {
		t.Fatal(err)
	}
	if os.Getenv("CONFERENCE_REUSE_SCHEMA") == "1" {
		if err = db.Migrate(ctx, pool); err != nil {
			t.Fatal(err)
		}
		var exists bool
		if err = pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version='0084_call_rooms')`).Scan(&exists); err != nil || !exists {
			t.Fatal("conference migration missing", err)
		}
		if _, err = pool.Exec(ctx, `TRUNCATE call_recordings, users RESTART IDENTITY CASCADE`); err != nil {
			t.Fatal(err)
		}
	} else {
		if _, err = pool.Exec(ctx, `DROP SCHEMA public CASCADE; CREATE SCHEMA public`); err != nil {
			t.Fatal(err)
		}
		if err = db.Migrate(ctx, pool); err != nil {
			t.Fatal(err)
		}
	}
	cfg := config.Config{JWTSecret: []byte(strings.Repeat("s", 32)), AccessTTL: 30 * time.Minute, RefreshTTL: time.Hour, PlusPrice: 199, AuthRatePerMin: 1, RateLimitsEnabled: true, AuthRateBurst: 1000, MediaDir: t.TempDir(), TOTPKey: []byte(strings.Repeat("t", 32)), AppURL: "https://app.test"}
	srv, err := New(cfg, store.New(pool), slog.New(&failOnError{t: t}))
	if err != nil {
		t.Fatal(err)
	}
	srv.mailer = &mailer.Memory{}
	var ts *httptest.Server
	if listen := os.Getenv("CONFERENCE_LISTEN"); listen != "" {
		allowed := strings.HasPrefix(listen, "127.0.0.1:") || (os.Getenv("CONFERENCE_IN_DOCKER") == "1" && listen == "0.0.0.0:55480")
		if !allowed {
			t.Fatal("test listener must be loopback")
		}
		listener, e := net.Listen("tcp", listen)
		if e != nil {
			t.Fatal(e)
		}
		ts = httptest.NewUnstartedServer(srv.Router())
		ts.Listener.Close()
		ts.Listener = listener
		ts.Start()
	} else {
		ts = httptest.NewServer(srv.Router())
	}
	t.Cleanup(ts.Close)
	return ts, srv
}
