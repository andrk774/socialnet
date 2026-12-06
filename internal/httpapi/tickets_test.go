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
