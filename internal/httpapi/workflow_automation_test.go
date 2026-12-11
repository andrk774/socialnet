package httpapi

import (
	"bytes"
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"testing"
)

func TestWorkflowAutomation(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	owner := register(t, ts, "automation_owner")
	approver := register(t, ts, "automation_approver")
	cid := idOf(owner.req("POST", p("/communities"), map[string]any{"slug": "automated", "name": "Automation"}, 201))
	approver.req("POST", p("/communities/%d/join", cid), nil, 204)
	flow := map[string]any{"name": "Scheduled approval", "enabled": true, "steps": []map[string]any{{"label": "Review", "approver_id": approver.ID}}, "trigger": map[string]any{"kind": "interval", "minutes": 5, "title": "Scheduled item", "description": "Synthetic"}}
	fid := idOf(owner.req("POST", p("/communities/%d/workflows", cid), flow, 200))
	if _, err := srv.store.Pool().Exec(t.Context(), `UPDATE community_workflows SET next_trigger_at=now()-interval '1 day' WHERE id=$1`, fid); err != nil {
		t.Fatal(err)
	}
	worked, err := srv.processWorkflowSchedule(t.Context())
	if err != nil || !worked {
		t.Fatalf("launch: %v %v", worked, err)
	}
	worked, err = srv.processWorkflowSchedule(t.Context())
	if err != nil || worked {
		t.Fatalf("duplicate schedule: %v %v", worked, err)
	}
	var count int
	if err = srv.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM workflow_runs WHERE workflow_id=$1`, fid).Scan(&count); err != nil || count != 1 {
		t.Fatalf("schedule count %d: %v", count, err)
	}
	flow["id"] = fid
	flow["trigger"] = map[string]any{"kind": "webhook", "title": "Incoming event", "description": "Synthetic"}
	created := owner.req("POST", p("/communities/%d/workflows", cid), flow, 200)
	token := created["trigger_token"].(string)
	if len(token) != 64 {
		t.Fatal("missing one-time token")
	}
	request := func(key, event, title string, status int) {
		t.Helper()
		body, _ := json.Marshal(map[string]any{"event_id": event, "title": title})
		req, _ := http.NewRequest("POST", ts.URL+p("/workflow-hooks/%d", fid), bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+key)
		res, e := http.DefaultClient.Do(req)
		if e != nil {
			t.Fatal(e)
		}
		defer res.Body.Close()
		if res.StatusCode != status {
			t.Fatalf("hook got %d want %d", res.StatusCode, status)
		}
	}
	request(strings.Repeat("0", 64), "first", "", 401)
	request(token, "first", "", 201)
	request(token, "first", "", 200)
	request(token, "first", "Changed", 409)
	saved := owner.req("POST", p("/communities/%d/workflows", cid), flow, 200)
	if _, ok := saved["trigger_token"]; ok {
		t.Fatal("stored token exposed again")
	}
	listed := owner.req("GET", p("/communities/%d/workflows", cid), nil, 200)
	raw, _ := json.Marshal(listed)
	if strings.Contains(string(raw), token) || strings.Contains(string(raw), workflowHash(token)) {
		t.Fatal("secret in list")
	}
	flow["trigger"].(map[string]any)["rotate_token"] = true
	rotated := owner.req("POST", p("/communities/%d/workflows", cid), flow, 200)
	request(token, "old-key", "", 401)
	token = rotated["trigger_token"].(string)
	flow["trigger"].(map[string]any)["rotate_token"] = false
	flow["enabled"] = false
	owner.req("POST", p("/communities/%d/workflows", cid), flow, 200)
	request(token, "disabled", "", 401)
	flow["enabled"] = true
	owner.req("POST", p("/communities/%d/workflows", cid), flow, 200)
	owner.req("DELETE", p("/communities/%d/members/%d", cid, approver.ID), nil, 204)
	request(token, "removed-approver", "", 409)
	if err = srv.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM workflow_runs WHERE workflow_id=$1`, fid).Scan(&count); err != nil || count != 2 {
		t.Fatalf("unexpected extra runs %d: %v", count, err)
	}
}

func TestWorkflowScheduleConcurrencyAndRights(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	owner := register(t, ts, "schedule_owner")
	cid := idOf(owner.req("POST", p("/communities"), map[string]any{"slug": "schedule", "name": "Schedule"}, 201))
	flow := map[string]any{"name": "Scheduled", "enabled": true, "steps": []map[string]any{{"label": "Review", "approver_id": owner.ID}}, "trigger": map[string]any{"kind": "interval", "minutes": 5, "title": "Scheduled item"}}
	fid := idOf(owner.req("POST", p("/communities/%d/workflows", cid), flow, 200))
	due := func() {
		t.Helper()
		if _, err := srv.store.Pool().Exec(t.Context(), `UPDATE community_workflows SET next_trigger_at=now()-interval '1 day' WHERE id=$1`, fid); err != nil {
			t.Fatal(err)
		}
	}
	count := func(want int) {
		t.Helper()
		var n int
		if err := srv.store.Pool().QueryRow(t.Context(), `SELECT count(*) FROM workflow_runs WHERE workflow_id=$1`, fid).Scan(&n); err != nil || n != want {
			t.Fatalf("runs %d want %d: %v", n, want, err)
		}
	}
	due()
	var wg sync.WaitGroup
	results := make(chan error, 8)
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); _, err := srv.processWorkflowSchedule(t.Context()); results <- err }()
	}
	wg.Wait()
	close(results)
	for err := range results {
		if err != nil {
			t.Fatal(err)
		}
	}
	count(1)
	// A restarted scheduler must not replay the already committed interval.
	if worked, err := srv.processWorkflowSchedule(t.Context()); err != nil || worked {
		t.Fatalf("restart repeated launch: %v %v", worked, err)
	}
	if _, err := srv.store.Pool().Exec(t.Context(), `UPDATE community_workflows SET enabled=false WHERE id=$1`, fid); err != nil {
		t.Fatal(err)
	}
	due()
	if worked, err := srv.processWorkflowSchedule(t.Context()); err != nil || worked {
		t.Fatalf("disabled launch: %v %v", worked, err)
	}
	count(1)
	if _, err := srv.store.Pool().Exec(t.Context(), `UPDATE community_workflows SET enabled=true WHERE id=$1`, fid); err != nil {
		t.Fatal(err)
	}
	if _, err := srv.store.Pool().Exec(t.Context(), `UPDATE users SET banned_at=now() WHERE id=$1`, owner.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := srv.processWorkflowSchedule(t.Context()); err != nil {
		t.Fatal(err)
	}
	count(1)
	var notice string
	if err := srv.store.Pool().QueryRow(t.Context(), `SELECT trigger_last_error FROM community_workflows WHERE id=$1`, fid).Scan(&notice); err != nil || notice == "" {
		t.Fatalf("missing permissions notice: %v", err)
	}
	if _, err := srv.store.Pool().Exec(t.Context(), `UPDATE users SET banned_at=NULL WHERE id=$1`, owner.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := srv.store.Pool().Exec(t.Context(), `INSERT INTO workflow_runs(id,workflow_id,community_id,initiator_id,title,description,steps) SELECT gen_random_uuid(),$1,$2,$3,'quota fixture','',steps FROM community_workflows,generate_series(1,19) WHERE id=$1`, fid, cid, owner.ID); err != nil {
		t.Fatal(err)
	}
	due()
	if _, err := srv.processWorkflowSchedule(t.Context()); err != nil {
		t.Fatal(err)
	}
	count(20)
	if err := srv.store.Pool().QueryRow(t.Context(), `SELECT trigger_last_error FROM community_workflows WHERE id=$1`, fid).Scan(&notice); err != nil || !strings.Contains(notice, "лимит") {
		t.Fatalf("missing quota notice: %v", err)
	}
}

func TestWorkflowTriggerValidation(t *testing.T) {
	for _, trigger := range []*workflowTrigger{{Kind: "shell"}, {Kind: "interval", Minutes: 0, Title: "A"}, {Kind: "interval", Minutes: 10081, Title: "A"}, {Kind: "webhook"}, {Kind: "manual", Description: strings.Repeat("x", 4001)}} {
		if validWorkflowTrigger(trigger) {
			t.Fatal("invalid trigger accepted", trigger.Kind)
		}
	}
	if !validWorkflowTrigger(nil) || !validWorkflowTrigger(&workflowTrigger{Kind: "manual"}) || !validWorkflowTrigger(&workflowTrigger{Kind: "interval", Minutes: 5, Title: "A"}) {
		t.Fatal("valid trigger rejected")
	}
}
