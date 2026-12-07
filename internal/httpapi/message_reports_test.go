package httpapi

import (
	"fmt"
	"testing"
)

func TestMessageReportsPrivacyAndModeration(t *testing.T) {
	ts, srv, _ := setupFull(t, 1000)
	sender, recipient, outsider, mod := register(t, ts, "sender"), register(t, ts, "recipient"), register(t, ts, "outsider"), register(t, ts, "moder")
	if err := srv.store.SetRole(t.Context(), mod.ID, "moderator"); err != nil {
		t.Fatal(err)
	}
	message := sender.req("POST", p("/users/%d/messages", recipient.ID), map[string]any{"body": "Reported message only"}, 201)
	id := int64(message["id"].(float64))
	conv := int64(message["conversation_id"].(float64))
	sender.req("POST", p("/users/%d/messages", recipient.ID), map[string]any{"body": "Private unrelated message"}, 201)
	payload := map[string]any{"target_type": "message", "target_id": id, "reason": "Спам"}
	outsider.req("POST", p("/reports"), payload, 404)
	sender.req("POST", p("/reports"), payload, 404)
	report := recipient.req("POST", p("/reports"), payload, 201)
	recipient.req("POST", p("/reports"), payload, 409)
	recipient.req("GET", p("/mod/reports"), nil, 403)
	rows := items(mod.req("GET", p("/mod/reports"), nil, 200))
	if len(rows) != 1 {
		t.Fatalf("reports: %v", rows)
	}
	target := rows[0].(map[string]any)["target"].(map[string]any)
	if target["snippet"] != "Reported message only" || target["ref"] != nil {
		t.Fatalf("Unexpected moderator data: %v", target)
	}
	mod.req("GET", p("/conversations/%d/messages", conv), nil, 404)
	reportID := int64(report["id"].(float64))
	chatPath := p("/mod/reports/%d/conversation", reportID)
	recipient.req("GET", chatPath, nil, 403)
	outsider.req("GET", chatPath, nil, 403)
	mod.req("GET", p("/mod/reports/9999999/conversation"), nil, 404)
	sender.req("POST", p("/users/%d/messages", outsider.ID), map[string]any{"body": "Other conversation secret"}, 201)
	chat := mod.req("GET", chatPath+"?limit=1", nil, 200)
	if len(items(chat)) != 1 || items(chat)[0].(map[string]any)["body"] != "Private unrelated message" || chat["next_cursor"] == nil {
		t.Fatalf("chat page: %v", chat)
	}
	next := int64(chat["next_cursor"].(float64))
	older := mod.req("GET", chatPath+fmt.Sprintf("?limit=1&before=%d", next), nil, 200)
	if len(items(older)) != 1 || items(older)[0].(map[string]any)["id"] != float64(id) || older["next_cursor"] != nil {
		t.Fatalf("older page: %v", older)
	}
	logs := items(mod.req("GET", p("/mod/log"), nil, 200))
	if len(logs) != 2 || logs[0].(map[string]any)["action"] != "view_report_chat" || logs[0].(map[string]any)["report_id"] != float64(reportID) {
		t.Fatalf("missing access log: %v", logs)
	}
	deleted := sender.req("POST", p("/users/%d/messages", recipient.ID), map[string]any{"body": "Deleted secret"}, 201)
	sender.req("DELETE", p("/conversations/%d/messages/%d", conv, int64(deleted["id"].(float64))), nil, 200)
	sender.req("POST", p("/users/%d/messages", recipient.ID), map[string]any{"ciphertext": "c2VjcmV0", "nonce": "bm9uY2U="}, 201)
	all := items(mod.req("GET", chatPath, nil, 200))
	if len(all) != 4 {
		t.Fatalf("unexpected conversation contents: %v", all)
	}
	for _, v := range all {
		m := v.(map[string]any)
		if _, ok := m["ciphertext"]; ok {
			t.Fatal("ciphertext exposed")
		}
		if (m["encrypted"] == true || m["deleted"] == true) && m["body"] != "" {
			t.Fatal("protected body exposed")
		}
	}
	if err := srv.store.SetRole(t.Context(), mod.ID, "user"); err != nil {
		t.Fatal(err)
	}
	mod.req("GET", chatPath, nil, 403)
	if err := srv.store.SetRole(t.Context(), mod.ID, "moderator"); err != nil {
		t.Fatal(err)
	}
	mod.req("POST", p("/mod/reports/%d/resolve", reportID), map[string]any{"action": "hide"}, 400)
	mod.req("POST", p("/mod/reports/%d/resolve", reportID), map[string]any{"action": "dismiss"}, 204)
	mod.req("GET", chatPath, nil, 404)
	sender.req("DELETE", p("/conversations/%d/messages/%d", conv, id), nil, 200)
	recipient.req("POST", p("/reports"), payload, 404)
}
