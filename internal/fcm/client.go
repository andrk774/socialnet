// Package fcm sends private data-only messages using Firebase HTTP v1.
package fcm

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"regexp"
	"time"

	"golang.org/x/oauth2"
	"golang.org/x/oauth2/jwt"
)

var ErrUnregistered = errors.New("FCM token unregistered")

type Client struct {
	http     *http.Client
	endpoint string
}

func New(path string) (*Client, error) {
	if path == "" {
		return nil, nil
	}
	// #nosec G304 -- credential path is selected by the operator configuration, never by a request.
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("read FCM credentials: %w", err)
	}
	var key struct {
		Type    string `json:"type"`
		Project string `json:"project_id"`
		Email   string `json:"client_email"`
		Key     string `json:"private_key"`
		KeyID   string `json:"private_key_id"`
	}
	if json.Unmarshal(b, &key) != nil || key.Type != "service_account" || key.Email == "" || key.Key == "" || !regexp.MustCompile(`^[a-z][a-z0-9-]{4,62}$`).MatchString(key.Project) {
		return nil, errors.New("invalid FCM service account configuration")
	}
	// Endpoints are fixed, never taken from the supplied credentials document.
	// #nosec G101 -- credentials are read from the operator key file; only the OAuth endpoint and scope are constants.
	cfg := jwt.Config{Email: key.Email, PrivateKey: []byte(key.Key), PrivateKeyID: key.KeyID, Scopes: []string{"https://www.googleapis.com/auth/firebase.messaging"}, TokenURL: "https://oauth2.googleapis.com/token"}
	ctx := context.WithValue(context.Background(), oauth2.HTTPClient, &http.Client{Timeout: 15 * time.Second})
	client := cfg.Client(ctx)
	client.Timeout = 15 * time.Second
	return &Client{http: client, endpoint: "https://fcm.googleapis.com/v1/projects/" + key.Project + "/messages:send"}, nil
}

func (c *Client) Send(ctx context.Context, token, binding, user string) (string, error) {
	return c.send(ctx, token, binding, user, "socialnet_update", "300s", "socialnet_updates")
}

// SendCall wakes only the recipient's authenticated client. Never send SDP,
// TURN credentials, caller identity, or even a call ID through Firebase.
func (c *Client) SendCall(ctx context.Context, token, binding, user string) (string, error) {
	return c.send(ctx, token, binding, user, "socialnet_call", "45s", "socialnet_calls")
}

func (c *Client) send(ctx context.Context, token, binding, user, kind, ttl, collapseKey string) (string, error) {
	// No title/body from private content is entrusted to the OS notification renderer.
	body, _ := json.Marshal(map[string]any{"message": map[string]any{"token": token,
		"data":    map[string]string{"kind": kind, "binding": binding, "user_id": user},
		"android": map[string]any{"priority": "HIGH", "ttl": ttl, "collapse_key": collapseKey}}})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.endpoint, bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.http.Do(req)
	if err != nil {
		return "", errors.New("FCM transport failed")
	}
	defer func() { _ = resp.Body.Close() }()
	b, err := io.ReadAll(io.LimitReader(resp.Body, 65536))
	if err != nil {
		return "", err
	}
	var result struct {
		Name  string `json:"name"`
		Error struct {
			Details []struct {
				Code string `json:"errorCode"`
			} `json:"details"`
		} `json:"error"`
	}
	if json.Unmarshal(b, &result) != nil {
		return "", errors.New("invalid FCM response")
	}
	if resp.StatusCode >= 200 && resp.StatusCode < 300 && result.Name != "" {
		return result.Name, nil
	}
	for _, detail := range result.Error.Details {
		if detail.Code == "UNREGISTERED" {
			return "", ErrUnregistered
		}
	}
	// Response bodies can contain credentials/tokens: do not propagate them to logs.
	return "", fmt.Errorf("FCM rejected request (HTTP %d)", resp.StatusCode)
}
