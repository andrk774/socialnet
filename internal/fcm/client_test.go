package fcm

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestSend(t *testing.T) {
	for _, tc := range []struct {
		name         string
		status       int
		body         string
		unregistered bool
		ok           bool
	}{
		{"accepted", 200, `{"name":"projects/test/messages/1"}`, false, true},
		{"expired", 404, `{"error":{"details":[{"errorCode":"UNREGISTERED"}]}}`, true, false},
		{"denied", 403, `{"error":{"message":"private-token"}}`, false, false},
		{"malformed", 200, `not json`, false, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				var payload struct {
					Message struct {
						Token        string            `json:"token"`
						Data         map[string]string `json:"data"`
						Notification any               `json:"notification"`
					} `json:"message"`
				}
				if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
					t.Error(err)
				}
				if r.Method != "POST" || payload.Message.Token != "test-token" || payload.Message.Data["binding"] != "binding" || payload.Message.Data["user_id"] != "12" || payload.Message.Notification != nil {
					t.Error("incorrect private data message")
				}
				w.WriteHeader(tc.status)
				_, _ = w.Write([]byte(tc.body))
			}))
			defer srv.Close()
			client := Client{http: srv.Client(), endpoint: srv.URL}
			id, err := client.Send(context.Background(), "test-token", "binding", "12")
			if (err == nil) != tc.ok || errors.Is(err, ErrUnregistered) != tc.unregistered {
				t.Fatalf("unexpected result: %s %v", id, err)
			}
			if tc.ok && id == "" {
				t.Fatal("missing message id")
			}
		})
	}
}

func TestCallWakeIsShortLivedAndPrivate(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var payload struct {
			Message struct {
				Token        string            `json:"token"`
				Data         map[string]string `json:"data"`
				Android      map[string]string `json:"android"`
				Notification any               `json:"notification"`
			} `json:"message"`
		}
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			t.Error(err)
		}
		m := payload.Message
		if m.Token != "test-device" || len(m.Data) != 3 || m.Data["kind"] != "socialnet_call" || m.Data["binding"] != "test-binding" || m.Data["user_id"] != "17" || m.Notification != nil {
			t.Error("unexpected data in call notification")
		}
		if m.Android["ttl"] != "45s" || m.Android["priority"] != "HIGH" || m.Android["collapse_key"] != "socialnet_calls" {
			t.Error("notification may outlive a ringing call or suppress chat messages")
		}
		_, _ = w.Write([]byte(`{"name":"test/1"}`))
	}))
	defer srv.Close()
	client := Client{http: srv.Client(), endpoint: srv.URL}
	if _, err := client.SendCall(context.Background(), "test-device", "test-binding", "17"); err != nil {
		t.Fatal(err)
	}
}
