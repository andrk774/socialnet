package httpapi

import (
	"fmt"
	"strings"
	"testing"
)

func TestSupportTickets(t *testing.T) {
	_, admin, anna, bob, _ := setupWallet(t)
	anna.req("POST", p("/tickets"), map[string]any{"subject": " ", "message": "test"}, 422)
	anna.req("POST", p("/tickets"), map[string]any{"subject": "test", "message": strings.Repeat("x", 5001)}, 422)
	created := anna.req("POST", p("/tickets"), map[string]any{"subject": "Upload issue", "message": "Please help"}, 201)
	path := fmt.Sprintf("/tickets/%.0f", created["id"])
	bob.req("GET", p(path), nil, 404)
	bob.req("POST", p(path), map[string]any{"message": "intrusion"}, 404)
	bob.req("PATCH", p(path), map[string]any{"status": "closed"}, 404)
	anna.req("GET", p("/admin/tickets"), nil, 403)
	anna.req("POST", p(path), map[string]any{"message": "spoof", "staff": true}, 400)
	admin.req("POST", p("/admin"+path), map[string]any{"message": "We can help"}, 204)
	detail := anna.req("GET", p(path), nil, 200)
	replies := detail["items"].([]any)
	if len(replies) != 2 || replies[1].(map[string]any)["staff"] != true {
		t.Fatal(detail)
	}
	admin.req("PATCH", p("/admin"+path), map[string]any{"status": "closed"}, 204)
	anna.req("POST", p(path), map[string]any{"message": "Another question"}, 409)
	anna.req("PATCH", p(path), map[string]any{"status": "invalid"}, 422)
	anna.req("PATCH", p(path), map[string]any{"status": "open"}, 204)
	anna.req("POST", p(path), map[string]any{"message": "Thank you"}, 204)
	own := bob.req("GET", p("/tickets"), nil, 200)
	if len(own["items"].([]any)) != 0 {
		t.Fatal("other user's ticket leaked", own)
	}
	admin.req("GET", p("/admin/tickets?status=open"), nil, 200)
	for _, query := range []string{"UPLOAD", "Thank", fmt.Sprintf("%.0f", created["id"])} {
		result := admin.req("GET", p("/admin/tickets?q="+query), nil, 200)
		if len(result["items"].([]any)) != 1 {
			t.Fatal("search failed", query, result)
		}
	}
	for _, suffix := range []string{"q=missing", "q=%25", "q=Upload&status=closed"} {
		result := admin.req("GET", p("/admin/tickets?%s", suffix), nil, 200)
		if len(result["items"].([]any)) != 0 {
			t.Fatal("unexpected result", suffix, result)
		}
	}
	result := bob.req("GET", p("/tickets?q=Upload"), nil, 200)
	if len(result["items"].([]any)) != 0 {
		t.Fatal("search leaked ticket", result)
	}
	admin.req("GET", p("/admin/tickets?q="+strings.Repeat("x", 201)), nil, 400)
	anna.req("GET", p("/tickets?status=bad"), nil, 400)
}

func TestBugTrackerPermissionsAndRevision(t *testing.T) {
	srv, admin, anna, bob, reg := setupWallet(t)
	reader, writer, manager := reg("reader"), reg("writer"), reg("manager")
	for _, grant := range []struct {
		user        *tuser
		permissions []string
	}{
		{reader, []string{"support.read"}},
		{writer, []string{"support.read", "support.reply"}},
		{manager, []string{"support.read", "support.assign"}},
	} {
		_, err := srv.store.Pool().Exec(t.Context(), `INSERT INTO staff_access(user_id,permissions) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET permissions=EXCLUDED.permissions`, grant.user.ID, grant.permissions)
		if err != nil {
			t.Fatal(err)
		}
	}
	created := anna.req("POST", p("/tickets"), map[string]any{"subject": "Bug report", "message": "Steps to reproduce", "kind": "bug"}, 201)
	path := fmt.Sprintf("/tickets/%.0f", created["id"])
	staffPath := p("/admin" + path)
	anna.req("POST", p(path), map[string]any{"message": "hidden spoof", "internal": true}, 403)
	writer.req("POST", staffPath, map[string]any{"message": "secret spoof", "internal": true}, 403)
	reader.req("POST", staffPath, map[string]any{"message": "not allowed"}, 403)
	reader.req("PATCH", staffPath, map[string]any{"status": "triaged"}, 403)
	writer.req("PATCH", staffPath, map[string]any{"priority": "high"}, 403)
	anna.req("PATCH", p(path), map[string]any{"priority": "critical"}, 403)
	anna.req("PATCH", p(path), map[string]any{"status": "triaged"}, 422)
	manager.req("PATCH", staffPath, map[string]any{"assignee_id": bob.ID}, 422)
	manager.req("PATCH", staffPath, map[string]any{"assignee_id": writer.ID, "priority": "high", "revision": 1}, 204)
	admin.req("PATCH", staffPath, map[string]any{"status": "triaged", "revision": 1}, 409)
	admin.req("PATCH", staffPath, map[string]any{"status": "in_progress", "revision": 2}, 204)
	var before, after int
	if err := srv.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM notifications WHERE user_id=$1`, anna.ID).Scan(&before); err != nil {
		t.Fatal(err)
	}
	admin.req("POST", staffPath, map[string]any{"message": "privateNeedle", "internal": true}, 204)
	if err := srv.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM notifications WHERE user_id=$1`, anna.ID).Scan(&after); err != nil {
		t.Fatal(err)
	}
	if before != after {
		t.Fatal("private comment notified owner")
	}
	for _, user := range []*tuser{anna, reader, writer} {
		prefix := staffPath
		if user == anna {
			prefix = p(path)
		}
		detail := user.req("GET", prefix, nil, 200)
		if len(detail["items"].([]any)) != 1 {
			t.Fatal("internal reply leaked", detail)
		}
		listPath := p("/admin/tickets?q=privateNeedle")
		if user == anna {
			listPath = p("/tickets?q=privateNeedle")
		}
		if len(user.req("GET", listPath, nil, 200)["items"].([]any)) != 0 {
			t.Fatal("internal search leaked")
		}
	}
	if len(admin.req("GET", staffPath, nil, 200)["items"].([]any)) != 2 {
		t.Fatal("staff cannot see internal reply")
	}
	writer.req("POST", staffPath, map[string]any{"message": "Public answer"}, 204)
	notifications := anna.req("GET", p("/notifications"), nil, 200)["items"].([]any)
	if len(notifications) == 0 {
		t.Fatal("owner notification missing")
	}
	n := notifications[0].(map[string]any)
	if n["ticket_id"] != created["id"] || n["type"] != "ticket_update" || n["ticket_staff"] == true {
		t.Fatal(n)
	}
	filtered := admin.req("GET", p("/admin/tickets?kind=bug&priority=high&status=in_progress&assignee_id=%d", writer.ID), nil, 200)
	if len(filtered["items"].([]any)) != 1 {
		t.Fatal(filtered)
	}
	reader.req("GET", p("/admin/tickets/assignees"), nil, 403)
	eligible := manager.req("GET", p("/admin/tickets/assignees"), nil, 200)["items"].([]any)
	for _, item := range eligible {
		if item.(map[string]any)["id"] == float64(reader.ID) {
			t.Fatal("ineligible assignee")
		}
	}
	admin.req("PATCH", staffPath, map[string]any{"status": "resolved"}, 204)
	anna.req("POST", p(path), map[string]any{"message": "blocked"}, 409)
	anna.req("PATCH", p(path), map[string]any{"status": "open"}, 204)
	admin.req("GET", p("/admin/tickets?priority=invalid"), nil, 400)
	admin.req("GET", p("/admin/tickets?assignee_id=-1"), nil, 400)
}

func TestSupportTicketContextReplay(t *testing.T) {
	_, admin, anna, bob, _ := setupWallet(t)
	ctx := map[string]string{"article": "SN-101", "build": "Web 1", "link": "https://example.org/guide"}
	req := map[string]any{"subject": "Запрос", "message": "Вопрос", "request_id": "11111111-1111-4111-8111-111111111111", "context": ctx}
	id := idOf(anna.req("POST", p("/tickets"), req, 201))
	if idOf(anna.req("POST", p("/tickets"), req, 200)) != id {
		t.Fatal("duplicate ticket")
	}
	thread := items(admin.req("GET", p("/admin/tickets/%d", id), nil, 200))
	if len(thread) != 1 || thread[0].(map[string]any)["body"] != "Вопрос\n\nWeb 1\nСтатья SN-101\nhttps://example.org/guide" {
		t.Fatal(thread)
	}
	bob.req("GET", p("/tickets/%d", id), nil, 404)
	if idOf(bob.req("POST", p("/tickets"), req, 201)) == id {
		t.Fatal("ticket keys must be scoped to owner")
	}
	ctx["article"] = "SN-102"
	anna.req("POST", p("/tickets"), req, 409)
	ctx["link"] = "https://example.org/?s=2"
	anna.req("POST", p("/tickets"), req, 422)
}
