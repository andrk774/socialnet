package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"testing"

	"socialnet/internal/store"
)

func TestStaffPrivateReviewIsolation(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	manager, staff, subject, other := register(t, ts, "access_manager"), register(t, ts, "review_staff"), register(t, ts, "review_subject"), register(t, ts, "review_other")
	if err := setTestRole(t, s, manager.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	// A runtime role promotion never grants capabilities, including private ones.
	if err := s.store.SetRole(t.Context(), staff.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	staff.req("GET", p("/admin/users"), nil, 403)
	req := map[string]any{"subject_id": subject.ID, "scope": "messages", "reason": "Проверка обращения #12345"}
	for _, u := range []*tuser{manager, staff, subject} {
		u.req("POST", p("/staff/private/reviews"), req, 403)
	}
	manager.req("PUT", p("/staff/users/%d/permissions", manager.ID), map[string]any{"permissions": []string{"private.messages.read"}, "revision": 1, "reason": "Назначение собственного доступа"}, 403)
	grant := func(keys []string, revision int64, want int) {
		manager.req("PUT", p("/staff/users/%d/permissions", staff.ID), map[string]any{"permissions": keys, "revision": revision, "reason": "Допуск к рассмотрению обращения #12345"}, want)
	}
	grant([]string{"private.messages.read", "private.photos.read"}, 0, 200)
	grant([]string{"system.manage"}, 0, 409)
	review := staff.req("POST", p("/staff/private/reviews"), req, 201)
	base := p("/staff/private/reviews/%s", review["id"])
	conv, err := s.store.Conversation(t.Context(), subject.ID, other.ID)
	if err != nil {
		t.Fatal(err)
	}
	foreign, err := s.store.Conversation(t.Context(), manager.ID, other.ID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.store.Pool().Exec(t.Context(), `INSERT INTO messages(conversation_id,sender_id,body) VALUES($1,$2,'Synthetic private fixture')`, conv, subject.ID); err != nil {
		t.Fatal(err)
	}
	if _, err = s.store.Pool().Exec(t.Context(), `INSERT INTO messages(conversation_id,sender_id,body,ciphertext,nonce) VALUES($1,$2,'',$3,$4)`, conv, subject.ID, []byte("ciphertext-fixture"), []byte("nonce-fixture")); err != nil {
		t.Fatal(err)
	}
	if got := items(staff.req("GET", base+"/conversations", nil, 200)); len(got) != 1 {
		t.Fatalf("conversations: %v", got)
	}
	messages := staff.req("GET", base+"/conversations/"+jsonNumber(conv), nil, 200)
	raw, _ := json.Marshal(messages)
	if !strings.Contains(string(raw), "Synthetic private fixture") || strings.Contains(string(raw), "ciphertext") || !strings.Contains(string(raw), `"encrypted":true`) {
		t.Fatal(string(raw))
	}
	staff.req("GET", base+"/conversations/"+jsonNumber(foreign), nil, 404)
	subject.req("GET", base+"/conversations", nil, 403)
	// Another authorized employee cannot reuse the review UUID.
	if _, err = s.store.Pool().Exec(t.Context(), `INSERT INTO staff_access(user_id,permissions) VALUES($1,ARRAY['private.messages.read'])`, other.ID); err != nil {
		t.Fatal(err)
	}
	other.req("GET", base+"/conversations", nil, 404)
	staff.req("GET", base+"/photos", nil, 404)
	ownPhoto := uploadPurpose(t, ts, subject, "message")
	otherPhoto := uploadPurpose(t, ts, other, "message")
	req["scope"] = "photos"
	photoReview := staff.req("POST", p("/staff/private/reviews"), req, 201)
	photosBase := p("/staff/private/reviews/%s", photoReview["id"])
	if got := items(staff.req("GET", photosBase+"/photos", nil, 200)); len(got) != 1 {
		t.Fatal(got)
	}
	staff.req("GET", photosBase+"/photos/"+otherPhoto, nil, 404)
	request, _ := http.NewRequest("GET", ts.URL+photosBase+"/photos/"+ownPhoto, nil)
	request.Header.Set("Authorization", "Bearer "+staff.Token)
	response, err := http.DefaultClient.Do(request)
	if err != nil {
		t.Fatal(err)
	}
	data, err := io.ReadAll(response.Body)
	response.Body.Close()
	if err != nil || response.StatusCode != 200 || len(data) == 0 || response.Header.Get("Cache-Control") != "private, no-store" {
		t.Fatalf("photo response: %d %v", response.StatusCode, err)
	}
	// The ordinary media endpoint and conversation membership stay unchanged.
	staff.req("GET", p("/media/%s/full", ownPhoto), nil, 404)
	if _, err = s.store.ConvAccess(t.Context(), conv, staff.ID); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("membership widened: %v", err)
	}
	grant([]string{"private.messages.read"}, 1, 200)
	staff.req("GET", photosBase+"/photos", nil, 403)
	grant([]string{"private.messages.read", "private.photos.read"}, 2, 200)
	staff.req("GET", photosBase+"/photos", nil, 404) // regrant cannot revive old reviews
	if _, err = s.store.Pool().Exec(t.Context(), `UPDATE staff_access_reviews SET expires_at=now()-interval '1 second' WHERE id=$1`, review["id"]); err != nil {
		t.Fatal(err)
	}
	staff.req("GET", base+"/conversations", nil, 404)
	staff.req("DELETE", base, nil, 204)
	audit := manager.req("GET", p("/admin/audit/verify"), nil, 200)
	if audit["ok"] != true {
		t.Fatal(audit)
	}
	var reads int
	if err = s.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM audit_log WHERE action IN ('staff.private.messages','staff.private.photo')`).Scan(&reads); err != nil || reads != 2 {
		t.Fatalf("reads were not audited: %d %v", reads, err)
	}
}

func jsonNumber(n int64) string { v, _ := json.Marshal(n); return string(v) }

func TestStaffPrivateAuditFailureReturnsNoData(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	staff, subject := register(t, ts, "audit_staff"), register(t, ts, "audit_subject")
	if _, err := s.store.Pool().Exec(t.Context(), `INSERT INTO staff_access(user_id,permissions) VALUES($1,ARRAY['private.messages.read'])`, staff.ID); err != nil {
		t.Fatal(err)
	}
	review := staff.req("POST", p("/staff/private/reviews"), map[string]any{"subject_id": subject.ID, "scope": "messages", "reason": "Synthetic audit failure test"}, 201)
	_, err := s.store.Pool().Exec(t.Context(), `CREATE FUNCTION reject_audit_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic audit failure'; END $$; CREATE TRIGGER reject_audit_test BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION reject_audit_test()`)
	if err != nil {
		t.Fatal(err)
	}
	s.log = slog.New(slog.NewTextHandler(io.Discard, nil)) // this failure is deliberately injected
	result := staff.req("GET", p("/staff/private/reviews/%s/conversations", review["id"]), nil, 500)
	if _, ok := result["items"]; ok {
		t.Fatal("content returned despite failed audit")
	}
}
