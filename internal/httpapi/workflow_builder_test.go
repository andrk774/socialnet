package httpapi

import "testing"

func TestWorkflowApprovals(t *testing.T) {
	ts, _, _ := setupFull(t, 1000)
	owner := register(t, ts, "flow_owner")
	a := register(t, ts, "approver")
	requester := register(t, ts, "requester")
	outsider := register(t, ts, "outsider")
	cid := idOf(owner.req("POST", p("/communities"), map[string]any{"slug": "workflows", "name": "Team"}, 201))
	for _, u := range []*tuser{a, requester} {
		u.req("POST", p("/communities/%d/join", cid), nil, 204)
	}
	flow := map[string]any{"name": "Документ", "enabled": true, "steps": []map[string]any{{"label": "Проверка", "approver_id": a.ID}, {"label": "Утверждение", "approver_id": owner.ID}}}
	requester.req("POST", p("/communities/%d/workflows", cid), flow, 403)
	fid := idOf(owner.req("POST", p("/communities/%d/workflows", cid), flow, 200))
	input := map[string]any{"id": "71403111-4444-4444-8444-000000000001", "workflow_id": fid, "title": "План", "description": "Версия 1"}
	start := p("/communities/%d/workflow-runs", cid)
	outsider.req("POST", start, input, 403)
	requester.req("POST", start, input, 201)
	requester.req("POST", start, input, 200)
	input["title"] = "Изменённый план"
	requester.req("POST", start, input, 409)
	decision := p("/communities/%d/workflow-runs/%s/decision", cid, input["id"])
	owner.req("POST", decision, map[string]any{"step": 0, "decision": "approve"}, 403)
	requester.req("POST", decision, map[string]any{"step": 0, "decision": "approve"}, 403)
	flow["id"] = fid
	flow["steps"] = []map[string]any{{"label": "Новый этап", "approver_id": owner.ID}}
	owner.req("POST", p("/communities/%d/workflows", cid), flow, 200)
	// Existing runs retain their original snapshot and reject double decisions.
	a.req("POST", decision, map[string]any{"step": 0, "decision": "approve", "comment": "Проверено"}, 204)
	a.req("POST", decision, map[string]any{"step": 0, "decision": "approve"}, 409)
	owner.req("POST", decision, map[string]any{"step": 1, "decision": "approve"}, 204)
	owner.req("POST", decision, map[string]any{"step": 1, "decision": "reject"}, 409)
	result := requester.req("GET", p("/communities/%d/workflows", cid), nil, 200)
	runs := result["runs"].([]any)
	if len(runs) != 1 {
		t.Fatal(runs)
	}
	run := runs[0].(map[string]any)
	if run["status"] != "approved" || len(run["decisions"].([]any)) != 2 || len(run["steps"].([]any)) != 2 {
		t.Fatal(run)
	}
	outsider.req("GET", p("/communities/%d/workflows", cid), nil, 403)
	owner.req("DELETE", p("/communities/%d/members/%d", cid, a.ID), nil, 204)
	a.req("GET", p("/communities/%d/workflows", cid), nil, 403)
}
