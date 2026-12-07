package httpapi

import (
	"context"
	"github.com/coder/websocket"
	"socialnet/internal/store"
	"strings"
	"testing"
	"time"
)

func TestIdentityDatabaseIsolation(t *testing.T) {
	ts, s, _ := setupFull(t, 100)
	ctx := context.Background()
	a, err := s.store.OIDCUser(ctx, "mango", "https://id.example", "subject-a")
	if err != nil {
		t.Fatal(err)
	}
	again, err := s.store.OIDCUser(ctx, "mango", "https://id.example", "subject-a")
	if err != nil || again.ID != a.ID {
		t.Fatal("identity not stable", err)
	}
	b, err := s.store.OIDCUser(ctx, "custom", "https://other.example", "subject-a")
	if err != nil || b.ID == a.ID {
		t.Fatal("issuer isolation failed", err)
	}
	state, browser := oidcHash("state"), oidcHash("browser")
	if err = s.store.SaveOIDCTransaction(ctx, state, browser, "mango", "nonce", "verifier"); err != nil {
		t.Fatal(err)
	}
	if _, _, _, _, err = s.store.ConsumeOIDCTransaction(ctx, state, oidcHash("wrong"), "mango"); err == nil {
		t.Fatal("wrong browser accepted")
	}
	if _, _, _, _, err = s.store.ConsumeOIDCTransaction(ctx, state, browser, "custom"); err == nil {
		t.Fatal("provider mixup accepted")
	}
	n, v, _, _, err := s.store.ConsumeOIDCTransaction(ctx, state, browser, "mango")
	if err != nil || n != "nonce" || v != "verifier" {
		t.Fatal("valid transaction", err)
	}
	if _, _, _, _, err = s.store.ConsumeOIDCTransaction(ctx, state, browser, "mango"); err == nil {
		t.Fatal("state replay")
	}
	start := func(user int64, tag string) string {
		sid, e := s.store.StartSession(ctx, user, oidcHash(tag), time.Hour, store.SessionMeta{})
		if e != nil {
			t.Fatal(e)
		}
		return sid
	}
	sid1, sid2 := start(a.ID, "one"), start(a.ID, "two")
	for _, p := range []struct{ sid, idp string }{{sid1, "idp-one"}, {sid2, "idp-two"}} {
		if err = s.store.MarkOIDCSession(ctx, p.sid, "mango", "https://id.example", "subject-a", p.idp); err != nil {
			t.Fatal(err)
		}
	}
	check := func(sid string, want bool) {
		got, e := s.store.SessionActive(ctx, a.ID, sid)
		if e != nil || got != want {
			t.Fatalf("session active=%v want=%v err=%v", got, want, e)
		}
	}
	wsCtx, wsCancel := context.WithTimeout(ctx, 5*time.Second)
	defer wsCancel()
	conn, _, wsErr := websocket.Dial(wsCtx, "ws"+strings.TrimPrefix(ts.URL, "http")+"/api/v1/ws?ticket="+s.wsTickets.issue(a.ID, sid1), nil)
	if wsErr != nil {
		t.Fatal(wsErr)
	}
	defer conn.CloseNow()
	if err = s.store.ApplyOIDCLogout(ctx, "https://id.example", "jti-1", "idp-one", ""); err != nil {
		t.Fatal(err)
	}
	_, _, wsErr = conn.Read(wsCtx)
	if websocket.CloseStatus(wsErr) != websocket.StatusPolicyViolation {
		t.Fatalf("revoked websocket not closed: %v", wsErr)
	}
	check(sid1, false)
	check(sid2, true)
	if err = s.store.ApplyOIDCLogout(ctx, "https://id.example", "jti-1", "idp-two", ""); err != nil {
		t.Fatal(err)
	}
	check(sid2, true)
	if err = s.store.ApplyOIDCLogout(ctx, "https://id.example", "jti-2", "", ""); err == nil {
		t.Fatal("unbounded logout accepted")
	}
	if err = s.store.LinkOIDCIdentity(ctx, a.ID, sid2, "custom", "https://link.example", "new"); err != nil {
		t.Fatal(err)
	}
	linked, e := s.store.OIDCUser(ctx, "custom", "https://link.example", "new")
	if e != nil || linked.ID != a.ID {
		t.Fatal("explicit link failed", e)
	}
	otherSID := start(b.ID, "three")
	if err = s.store.LinkOIDCIdentity(ctx, b.ID, otherSID, "custom", "https://link.example", "new"); err == nil {
		t.Fatal("link takeover")
	}
	if err = s.store.LinkOIDCIdentity(ctx, a.ID, sid1, "custom", "https://link.example", "revoked"); err == nil {
		t.Fatal("revoked session linked")
	}
	if err = s.store.ApplyOIDCLogout(ctx, "https://id.example", "jti-3", "", "subject-a"); err != nil {
		t.Fatal(err)
	}
	check(sid2, false)
}
