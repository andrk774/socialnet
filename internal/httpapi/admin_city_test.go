package httpapi

import (
	"fmt"
	"net/url"
	"strings"
	"testing"
)

func TestAdminCityScope(t *testing.T) {
	srv, admin, a, b, _ := setupWallet(t)
	db := srv.store.Pool()
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := db.Exec(t.Context(), q, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec("UPDATE users SET profile_visibility='everyone',city='  Казань ' WHERE id=$1", a.ID)
	exec("UPDATE users SET profile_visibility='friends',city='Скрытый' WHERE id=$1", b.ID)
	exec(`INSERT INTO users(email,username,password_hash,first_name,city,profile_visibility)
 SELECT 'city'||g||'@example.test','city'||g,'!fixture','Example',CASE WHEN g%2=0 THEN 'Казань' ELSE 'Уфа' END,'everyone' FROM generate_series(1,54) g`)
	exec("UPDATE users SET banned_at=now() WHERE username='city1'")
	a.req("GET", p("/admin/user-cities"), nil, 403)
	cities := items(admin.req("GET", p("/admin/user-cities"), nil, 200))
	for _, c := range cities {
		if c.(map[string]any)["name"] == "Скрытый" {
			t.Fatal("private city exposed")
		}
	}
	query := "?city=" + url.QueryEscape("Казань") + "&city=" + url.QueryEscape("Уфа")
	get := func(q string) map[string]any {
		return admin.req("GET", p("/admin/notification-recipients")+q, nil, 200)
	}
	if r := get(query); r["total"] != float64(54) {
		t.Fatal(r)
	}
	if r := get(query + "&q=city"); r["total"] != float64(53) {
		t.Fatal(r)
	}
	if r := get(query + "&filter=banned"); r["total"] != float64(0) {
		t.Fatal(r)
	}
	if r := get("?city=" + url.QueryEscape("Каз")); r["total"] != float64(0) {
		t.Fatal("must be exact", r)
	}
	if r := get("?city="); r["total"].(float64) < 1 {
		t.Fatal("missing city")
	}
	page := admin.req("GET", p("/admin/users")+query+"&limit=50", nil, 200)
	if len(items(page)) != 50 || page["next_cursor"] == nil {
		t.Fatal("pagination")
	}
	more := admin.req("GET", p("/admin/users")+query+fmt.Sprintf("&before=%.0f", page["next_cursor"].(float64)), nil, 200)
	if len(items(more)) != 5 {
		t.Fatal(len(items(more)))
	}
	req := map[string]any{"request_id": "1ef912c8-d671-4997-a894-7f3c12bab045", "kind": "team", "body": "test", "all": false}
	submit := func(code int) map[string]any { return admin.req("POST", p("/admin/notifications"), req, code) }
	scope := map[string]any{"cities": []string{"Казань", "Уфа"}, "filter": "all"}
	req["scope"] = scope
	if r := submit(202); r["total"] != float64(54) {
		t.Fatal(r)
	}
	var leaked bool
	if err := db.QueryRow(t.Context(), "SELECT $1::bigint=ANY(recipients) FROM admin_notification_batches WHERE request_id=$2", b.ID, req["request_id"]).Scan(&leaked); err != nil || leaked {
		t.Fatal(err, leaked)
	}
	scope["cities"] = []string{"Уфа"}
	submit(409)
	req["all"] = true
	submit(422)
	req["all"] = false
	scope["cities"] = []string{}
	submit(422)
	scope["cities"] = []string{strings.Repeat("a", 101)}
	submit(422)
}
