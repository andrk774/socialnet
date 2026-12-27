package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/http/httputil"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestFormWorkflowOutageReplayAndPrivacy(t *testing.T) {
	requireFormsTestDB(t)
	s, owner, user, stranger, _ := setupWallet(t)
	t.Setenv("SOCIAL_FORMS_SOCIALNET_URL", "https://social.example")
	var cloudCalls, taskCalls atomic.Int32
	realCloud := os.Getenv("WORKFLOW_REAL_CLOUD")
	realMessenger := os.Getenv("WORKFLOW_REAL_MESSENGER")
	proxy := func(w http.ResponseWriter, r *http.Request, destination string) {
		u, e := url.Parse(destination)
		if e != nil {
			t.Error(e)
			w.WriteHeader(500)
			return
		}
		httputil.NewSingleHostReverseProxy(u).ServeHTTP(w, r)
	}
	cloud := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cloudCalls.Add(1)
		if realCloud != "" {
			proxy(w, r, realCloud)
			return
		}
		writeJSON(w, 201, map[string]string{"folder_id": "11111111-1111-4111-8111-111111111111"})
	}))
	defer cloud.Close()
	messenger := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		callNumber := taskCalls.Add(1)
		if callNumber == 1 {
			w.WriteHeader(503)
			return
		}
		if realMessenger != "" {
			if callNumber == 2 {
				recorder := httptest.NewRecorder()
				proxy(recorder, r, realMessenger)
				if recorder.Code != 201 {
					t.Errorf("expected committed task before lost response, got %d", recorder.Code)
				}
				w.WriteHeader(503)
				return
			}
			proxy(w, r, realMessenger)
			return
		}
		if callNumber == 2 {
			w.WriteHeader(503)
			return
		}
		var task map[string]string
		if json.NewDecoder(r.Body).Decode(&task) != nil || !strings.Contains(task["description"], "https://social.example/forms?submission="+task["submissionId"]) || !strings.Contains(task["description"], "https://social.example/help?article=SN-101") || !strings.Contains(task["description"], "https://example.org/demo") || !strings.Contains(task["description"], "SocialNet Web test") {
			t.Error("question link missing")
		}
		writeJSON(w, 201, map[string]string{"taskId": "22222222-2222-4222-8222-222222222222"})
	}))
	defer messenger.Close()
	t.Setenv("SOCIAL_FORMS_OWNER_ID", strconv.FormatInt(owner.ID, 10))
	t.Setenv("SOCIAL_FORMS_CLOUDBOX_URL", cloud.URL)
	t.Setenv("SOCIAL_FORMS_MESSENGER_URL", messenger.URL)
	key := os.Getenv("WORKFLOW_REAL_KEY")
	if key == "" {
		key = strings.Repeat("k", 32)
	}
	cloudKey, messengerKey := os.Getenv("WORKFLOW_REAL_CLOUD_KEY"), os.Getenv("WORKFLOW_REAL_MESSENGER_KEY")
	if cloudKey == "" {
		cloudKey = key
	}
	if messengerKey == "" {
		messengerKey = key
	}
	t.Setenv("SOCIAL_FORMS_CLOUDBOX_KEY", cloudKey)
	t.Setenv("SOCIAL_FORMS_MESSENGER_KEY", messengerKey)
	input := workflowInput{Context: &formContext{Article: "SN-101", Build: "SocialNet Web test", Link: "https://example.org/demo"}, ID: "a88be7a6-53b6-4f43-a663-fbaf34b7f4dd", Title: "Workflow acceptance", Text: "Prepare launch materials", Consent: true, Files: []workflowFile{{Name: "brief.txt", Data: []byte("Mango workflow fixture\n")}}}
	if id := os.Getenv("WORKFLOW_SUBMISSION_ID"); id != "" {
		if !formUUID.MatchString(id) {
			t.Fatal("WORKFLOW_SUBMISSION_ID must be a UUID")
		}
		input.ID = id
	}
	user.req("POST", p("/forms/submissions"), input, 202)
	user.req("POST", p("/forms/submissions"), input, 200)
	if done, e := s.processForm(context.Background()); e != nil || !done {
		t.Fatal("first processing", done, e)
	}
	list := user.req("GET", p("/forms"), nil, 200)
	items := list["items"].([]any)
	if len(items) != 1 || items[0].(map[string]any)["status"] != "retry" {
		t.Fatal("outage not preserved", list)
	}
	stranger.req("POST", p("/forms/submissions/%s/retry", input.ID), nil, 409)
	if len(stranger.req("GET", p("/forms"), nil, 200)["items"].([]any)) != 0 {
		t.Fatal("private submission leaked")
	}
	user.req("POST", p("/forms/submissions/%s/retry", input.ID), nil, 204)
	if done, e := s.processForm(context.Background()); e != nil || !done {
		t.Fatal("retry processing", done, e)
	}
	if user.req("GET", p("/forms"), nil, 200)["items"].([]any)[0].(map[string]any)["status"] != "retry" {
		t.Fatal("lost response not retained for retry")
	}
	user.req("POST", p("/forms/submissions/%s/retry", input.ID), nil, 204)
	if done, e := s.processForm(context.Background()); e != nil || !done {
		t.Fatal("lost-response recovery", done, e)
	}
	list = owner.req("GET", p("/forms"), nil, 200)
	entry := list["items"].([]any)[0].(map[string]any)
	if entry["status"] != "done" || entry["result"] == nil {
		t.Fatal("workflow unfinished", entry)
	}
	if cloudCalls.Load() != 3 || taskCalls.Load() != 3 {
		t.Fatal("unexpected requests")
	}
	user.req("POST", p("/forms/submissions"), input, 200)
	input.Text = "changed"
	user.req("POST", p("/forms/submissions"), input, 409)
	oversized := input
	oversized.Title = strings.Repeat("😀", 101)
	user.req("POST", p("/forms/submissions"), oversized, 422)
	if list = user.req("GET", p("/forms"), nil, 200); list["items"].([]any)[0].(map[string]any)["result"] != nil {
		t.Fatal("recipient links leaked to sender")
	}
	path := p("/forms/submissions/%s", input.ID)
	stranger.req("GET", path, nil, 404)
	answer := map[string]any{"answer": "Готово"}
	stranger.req("PUT", path+"/answer", answer, 404)
	user.req("PUT", path+"/answer", answer, 404)
	owner.req("PUT", path+"/answer", answer, 200)
	owner.req("PUT", path+"/answer", answer, 200)
	got := user.req("GET", path, nil, 200)
	if got["answer"] != "Готово" || got["result"] != nil || got["files"] != nil || got["text"] == "changed" {
		t.Fatal("unexpected question", got)
	}
	var retained int
	if e := s.store.Pool().QueryRow(t.Context(), `SELECT jsonb_array_length(COALESCE(NULLIF(payload->'files','null'::jsonb),'[]'::jsonb)) FROM form_submissions WHERE id=$1`, input.ID).Scan(&retained); e != nil || retained != 0 {
		t.Fatal("temporary uploads not cleared", retained, e)
	}
	if output := os.Getenv("WORKFLOW_REPORT"); output != "" {
		raw, _ := json.Marshal(map[string]any{"ok": true, "realCloudBox": realCloud != "", "realMessenger": realMessenger != "", "submission": input.ID, "result": entry["result"], "checks": []string{"durable retry after 503", "same request ID across retries", "payload conflict rejected", "other user denied", "temporary upload cleared"}})
		if e := os.WriteFile(output, raw, 0600); e != nil {
			t.Fatal(e)
		}
	}
	fmt.Println("PASS form queue, retry, conflict and permissions")
}

func requireFormsTestDB(t *testing.T) {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("isolated TEST_DATABASE_URL required")
	}
	u, err := url.Parse(dsn)
	loopback := err == nil && (u.Hostname() == "127.0.0.1" || u.Hostname() == "localhost" || u.Hostname() == "::1")
	real := os.Getenv("WORKFLOW_REAL_CLOUD") != "" || os.Getenv("WORKFLOW_REAL_MESSENGER") != ""
	if !loopback || (u.Path != "/mango_workflow_social_test" && (real || u.Path != "/socialnet_test")) {
		t.Fatal("dedicated loopback workflow database required")
	}
}

func TestFormWorkflowBrowser(t *testing.T) {
	if os.Getenv("WORKFLOW_BROWSER_OUTPUT") == "" {
		t.Skip("explicit browser acceptance required")
	}
	requireFormsTestDB(t)
	s, owner, user, _, _ := setupWallet(t)
	t.Setenv("SOCIAL_FORMS_OWNER_ID", strconv.FormatInt(owner.ID, 10))
	t.Setenv("SOCIAL_FORMS_CLOUDBOX_URL", "http://127.0.0.1:1")
	t.Setenv("SOCIAL_FORMS_MESSENGER_URL", "http://127.0.0.1:2")
	t.Setenv("SOCIAL_FORMS_CLOUDBOX_KEY", strings.Repeat("c", 32))
	t.Setenv("SOCIAL_FORMS_MESSENGER_KEY", strings.Repeat("m", 32))
	_, file, _, _ := runtime.Caller(0)
	ctx, cancel := context.WithTimeout(t.Context(), 120*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "node", filepath.Join(filepath.Dir(file), "../../web/e2e/forms.cjs"), user.base, os.Getenv("WORKFLOW_BROWSER_OUTPUT"))
	output, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("browser: %v\n%s", err, output)
	}
	var count int
	if err = s.store.Pool().QueryRow(t.Context(), "SELECT count(*) FROM form_submissions").Scan(&count); err != nil || count != 2 {
		t.Fatal("browser submissions missing or duplicated", count, err)
	}
	t.Log(string(output))
}
