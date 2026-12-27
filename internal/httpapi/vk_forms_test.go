package httpapi

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
)

func TestVKFormGroupsAndEvents(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	owner := register(t, ts, "operator")
	other := register(t, ts, "alice")
	var jobs atomic.Int32
	relay := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/automation/submissions":
			writeJSON(w, 201, map[string]string{"folder_id": "11111111-1111-4111-8111-111111111111"})
		case "/v1/automation/tasks":
			jobs.Add(1)
			writeJSON(w, 201, map[string]string{"taskId": "22222222-2222-4222-8222-222222222222"})
		default:
			w.WriteHeader(404)
		}
	}))
	defer relay.Close()
	t.Setenv("SOCIAL_FORMS_OWNER_ID", strconv.FormatInt(owner.ID, 10))
	for _, name := range []string{"CLOUDBOX", "MESSENGER"} {
		t.Setenv("SOCIAL_FORMS_"+name+"_KEY", strings.Repeat("k", 32))
		t.Setenv("SOCIAL_FORMS_"+name+"_URL", relay.URL)
	}
	t.Setenv("SOCIAL_VK_FORMS_JSON", `{"1":{"forms":[7],"secret":"1111111111111111","confirmation":"verified"},"2":{"forms":[7],"secret":"2222222222222222"}}`)
	call := func(group, lead int, event, secret, kind string, want int) {
		body, _ := json.Marshal(map[string]any{"type": kind, "group_id": group, "secret": secret, "event_id": event, "v": "5.199", "object": map[string]any{"lead_id": lead, "form_id": 7, "user_id": other.ID, "answers": []any{map[string]any{"question": "Тема", "answer": "Афиша"}}}})
		res, err := http.Post(ts.URL+p("/integrations/vk/callback"), "application/json", strings.NewReader(string(body)))
		if err != nil {
			t.Error(err)
			return
		}
		defer res.Body.Close()
		raw, _ := io.ReadAll(res.Body)
		if res.StatusCode != want || want == 200 && ((kind == "confirmation" && string(raw) != "verified") || (kind != "confirmation" && string(raw) != "ok")) {
			t.Errorf("callback %d %s", res.StatusCode, raw)
		}
	}
	first, second := strings.Repeat("1", 16), strings.Repeat("2", 16)
	call(1, 42, "e1", first, "confirmation", 200)
	call(2, 42, "e1", first, "lead_forms_new", 403)
	var wg sync.WaitGroup
	for i := 0; i < 3; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); call(1, 42, "e1", first, "lead_forms_new", 200) }()
	}
	wg.Wait()
	call(1, 42, "e2", first, "lead_forms_new", 200)
	call(1, 43, "e1", first, "lead_forms_new", 409)
	call(2, 42, "e1", second, "lead_forms_new", 200)
	for i := 0; i < 3; i++ {
		ok, e := s.processForm(t.Context())
		if e != nil || ok != (i < 2) {
			t.Fatal("queue", i, ok, e)
		}
	}
	if jobs.Load() != 2 {
		t.Fatal(jobs.Load())
	}
	var events int
	if err := s.store.Pool().QueryRow(t.Context(), "SELECT count(*) FROM vk_form_events").Scan(&events); err != nil || events != 3 {
		t.Fatal(events, err)
	}
	if len(items(other.req("GET", p("/forms"), nil, 200))) != 0 {
		t.Fatal("external user id matched local user")
	}
	list := items(owner.req("GET", p("/forms"), nil, 200))
	if len(list) != 2 || list[0].(map[string]any)["id"] == list[1].(map[string]any)["id"] {
		t.Fatal("lead key lost")
	}
}
func TestVKContextLinks(t *testing.T) {
	for _, url := range []string{"javascript:alert(1)", "https://u:p@example.org", "https://example.org?token=1", "https://example.org/#secret"} {
		if (&formContext{Build: "Web", Link: url}).valid() {
			t.Fatal("unsafe support context")
		}
	}
}
