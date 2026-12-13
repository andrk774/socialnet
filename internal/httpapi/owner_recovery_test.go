package httpapi

import (
	"fmt"
	"os"
	"os/exec"
	"strings"
	"testing"
)

func TestOwnerTrash(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b, c := register(t, ts, "sender"), register(t, ts, "receiver"), register(t, ts, "other")
	for _, data := range []map[string]any{{"body": "keep this"}, {"ciphertext": "YWJj", "nonce": "YWJj"}} {
		m := a.req("POST", p("/users/%d/messages", b.ID), data, 201)
		id, conv := int64(m["id"].(float64)), int64(m["conversation_id"].(float64))
		path := p("/conversations/%d/messages/%d", conv, id)
		trash := p("/conversations/%d/trash", conv)
		a.req("DELETE", path, nil, 200)
		if len(items(b.req("GET", trash, nil, 200))) != 0 {
			t.Fatal("recipient saw trash")
		}
		b.req("POST", path+"/restore", nil, 404)
		c.req("GET", trash, nil, 404)
		rows := items(a.req("GET", trash, nil, 200))
		if len(rows) != 1 || strings.Contains(fmt.Sprint(rows), "YWJj") {
			t.Fatal("invalid trash")
		}
		got := a.req("POST", path+"/restore", nil, 200)
		if data["body"] != nil && got["body"] != "keep this" || data["ciphertext"] != nil && got["encrypted"] != true {
			t.Fatal("restore failed")
		}
		a.req("POST", path+"/restore", nil, 404)
		a.req("DELETE", path, nil, 200)
		if _, err := s.store.Pool().Exec(t.Context(), "UPDATE message_trash SET expires_at=now() WHERE message_id=$1", id); err != nil {
			t.Fatal(err)
		}
		a.req("POST", path+"/restore", nil, 404)
		if len(items(a.req("GET", trash, nil, 200))) != 0 {
			t.Fatal("expired entry")
		}
	}
}

func TestVoluntaryExcerpt(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b, mod := register(t, ts, "sender"), register(t, ts, "receiver"), register(t, ts, "moder")
	if err := setTestRole(t, s, mod.ID, "moderator"); err != nil {
		t.Fatal(err)
	}
	m := a.req("POST", p("/users/%d/messages", b.ID), map[string]any{"ciphertext": "YWJj", "nonce": "YWJj"}, 201)
	data := map[string]any{"target_type": "message", "target_id": m["id"], "reason": "spam", "submitted_excerpt": "voluntary"}
	b.req("POST", p("/reports"), data, 422)
	data["share_excerpt"] = true
	mod.req("POST", p("/reports"), data, 404)
	b.req("POST", p("/reports"), data, 201)
	m = a.req("POST", p("/users/%d/messages", b.ID), map[string]any{"ciphertext": "YWJj", "nonce": "YWJj"}, 201)
	b.req("POST", p("/reports"), map[string]any{"target_type": "message", "target_id": m["id"], "reason": "spam"}, 201)
	rows := items(mod.req("GET", p("/mod/reports"), nil, 200))
	if len(rows) != 2 || strings.Count(fmt.Sprint(rows), "voluntary") != 1 || strings.Contains(fmt.Sprint(rows), "YWJj") {
		t.Fatal("unexpected report content")
	}
}

func TestMandatoryReset(t *testing.T) {
	ts, s, box := setupFull(t, 1000)
	a, u := register(t, ts, "admin"), register(t, ts, "anna")
	if err := setTestRole(t, s, a.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	req := map[string]any{"require_change": true}
	u.req("POST", p("/admin/users/%d/password-reset", a.ID), req, 403)
	a.req("POST", p("/admin/users/%d/password-reset", u.ID), req, 202)
	u.req("GET", p("/users/me"), nil, 401)
	if _, _, code := login(t, ts, "anna@example.com", "password-anna", ""); code != 403 {
		t.Fatalf("login pending reset %d", code)
	}
	token := tokenInMail.FindStringSubmatch(waitMail(t, box, "anna@example.com", "Сброс пароля").Body)[1]
	c := newClient(t, ts.URL)
	for _, step := range []struct {
		password string
		want     int
	}{{"password-anna", 422}, {"new-password-123", 204}, {"new-password-456", 400}} {
		if code, _ := c.do("POST", "/api/v1/auth/password/reset", "", map[string]any{"token": token, "password": step.password}); code != step.want {
			t.Fatalf("reset %d want %d", code, step.want)
		}
	}
	if _, _, code := login(t, ts, "anna@example.com", "new-password-123", ""); code != 200 {
		t.Fatalf("login after reset %d", code)
	}
}

func TestOwnerTrashPhoto(t *testing.T) {
	ts, _, _ := setupFull(t, 1000)
	a, b := register(t, ts, "sender"), register(t, ts, "receiver")
	code, photo := upload(t, ts, a, pngBytes(100, 100))
	if code != 201 {
		t.Fatal(code)
	}
	m := a.req("POST", p("/users/%d/messages", b.ID), map[string]any{"attachments": []any{map[string]any{"kind": "photo", "id": photo["id"]}}}, 201)
	path := p("/conversations/%d/messages/%d", int64(m["conversation_id"].(float64)), int64(m["id"].(float64)))
	a.req("DELETE", path, nil, 200)
	got := a.req("POST", path+"/restore", nil, 200)
	if len(got["attachments"].([]any)) != 1 {
		t.Fatal("attachment missing")
	}
}

func TestRecoveryUI(t *testing.T) {
	if os.Getenv("SOCIALNET_BROWSER_RECOVERY") != "1" {
		t.Skip("opt-in Chromium smoke test")
	}
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "reviewer"), register(t, ts, "sender")
	if err := setTestRole(t, s, a.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	m := b.req("POST", p("/users/%d/messages", a.ID), map[string]any{"ciphertext": "YWJj", "nonce": "YWJj"}, 201)
	plain := a.req("POST", p("/users/%d/messages", b.ID), map[string]any{"body": "restore example"}, 201)
	conv := int64(m["conversation_id"].(float64))
	a.req("DELETE", p("/conversations/%d/messages/%d", conv, int64(plain["id"].(float64))), nil, 200)
	cmd := exec.Command("node", "../../web/e2e/owner-recovery.cjs", ts.URL, fmt.Sprint(conv), fmt.Sprint(b.ID))
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("%v %s", err, out)
	}
	b.req("GET", p("/users/me"), nil, 401)
}
