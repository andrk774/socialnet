// Package searchindex connects to a private Meilisearch instance. It returns
// candidate IDs only; the application database remains the authorization boundary.
package searchindex

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync/atomic"
	"time"
)

const Index = "socialnet"

var identifier = regexp.MustCompile(`^[a-z0-9_-]{1,80}$`)

type Document struct {
	ID       string `json:"id"`
	Kind     string `json:"kind"`
	EntityID string `json:"entity_id"`
	Title    string `json:"title"`
	Body     string `json:"body"`
}
type Change struct {
	Kind, EntityID string
	Revision       int64
	Document       *Document
}

func DocumentID(kind, entityID string) string { return kind + "_" + entityID }

type Client struct {
	base, key  string
	http       *http.Client
	retryAfter atomic.Int64
}
type HTTPError struct{ Status int }

func (e *HTTPError) Error() string { return fmt.Sprintf("search service HTTP %d", e.Status) }

func New(endpoint, key string) (*Client, error) {
	u, e := url.Parse(endpoint)
	if e != nil || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") || (u.Scheme != "http" && u.Scheme != "https") || len(key) < 16 {
		return nil, errors.New("MEILI_URL must be an HTTP(S) origin and MEILI_API_KEY at least 16 characters")
	}
	return &Client{base: strings.TrimRight(endpoint, "/"), key: key, http: &http.Client{Timeout: 15 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}, nil
}
func (c *Client) request(ctx context.Context, method, path string, body, out any) error {
	var payload []byte
	if body != nil {
		var e error
		payload, e = json.Marshal(body)
		if e != nil {
			return e
		}
	}
	req, e := http.NewRequestWithContext(ctx, method, c.base+path, bytes.NewReader(payload))
	if e != nil {
		return e
	}
	req.Header.Set("Authorization", "Bearer "+c.key)
	req.Header.Set("Content-Type", "application/json")
	// The endpoint is deployment configuration, never a URL from a user or document.
	res, e := c.http.Do(req)
	if e != nil {
		return errors.New("search service unavailable")
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return &HTTPError{res.StatusCode}
	}
	if out == nil {
		_, e = io.Copy(io.Discard, io.LimitReader(res.Body, 2<<20))
		return e
	}
	return json.NewDecoder(io.LimitReader(res.Body, 2<<20)).Decode(out)
}

func (c *Client) Search(ctx context.Context, kind, q string, limit int) ([]string, error) {
	if !identifier.MatchString(kind) {
		return nil, errors.New("invalid search kind")
	}
	if time.Now().UnixNano() < c.retryAfter.Load() {
		return nil, errors.New("search service cooling down")
	}
	ctx, cancel := context.WithTimeout(ctx, 700*time.Millisecond)
	defer cancel()
	var result struct {
		Hits []struct {
			EntityID string `json:"entity_id"`
		} `json:"hits"`
	}
	e := c.request(ctx, "POST", "/indexes/"+Index+"/search", map[string]any{"q": q, "filter": "kind = " + kind, "limit": min(1000, max(1, limit)), "attributesToRetrieve": []string{"entity_id"}}, &result)
	if e != nil {
		c.retryAfter.Store(time.Now().Add(5 * time.Second).UnixNano())
		return nil, e
	}
	ids := make([]string, 0, len(result.Hits))
	seen := map[string]bool{}
	for _, h := range result.Hits {
		if identifier.MatchString(h.EntityID) && !seen[h.EntityID] {
			ids = append(ids, h.EntityID)
			seen[h.EntityID] = true
		}
	}
	return ids, nil
}
func (c *Client) task(ctx context.Context, method, path string, body any) error {
	var task struct {
		UID int64 `json:"taskUid"`
	}
	if e := c.request(ctx, method, path, body, &task); e != nil {
		return e
	}
	ticker := time.NewTicker(100 * time.Millisecond)
	defer ticker.Stop()
	for {
		var status struct {
			Status string `json:"status"`
		}
		if e := c.request(ctx, "GET", fmt.Sprintf("/tasks/%d", task.UID), nil, &status); e != nil {
			return e
		}
		switch status.Status {
		case "succeeded":
			return nil
		case "failed", "canceled":
			return fmt.Errorf("search indexing task %d %s", task.UID, status.Status)
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-ticker.C:
		}
	}
}

// Ensure configures the index. The caller seeds the queue if it was recreated.
func (c *Client) Ensure(ctx context.Context) (bool, error) {
	var index map[string]any
	err := c.request(ctx, "GET", "/indexes/"+Index, nil, &index)
	created := false
	var status *HTTPError
	if errors.As(err, &status) && status.Status == 404 {
		if err = c.task(ctx, "POST", "/indexes", map[string]string{"uid": Index, "primaryKey": "id"}); err != nil {
			return false, err
		}
		created = true
	} else if err != nil {
		return false, err
	}
	err = c.task(ctx, "PATCH", "/indexes/"+Index+"/settings", map[string]any{"searchableAttributes": []string{"title", "body"}, "filterableAttributes": []string{"kind"}, "displayedAttributes": []string{"id", "entity_id", "kind"}, "pagination": map[string]int{"maxTotalHits": 1000}})
	return created, err
}
func (c *Client) Apply(ctx context.Context, changes []Change) error {
	docs := []Document{}
	deleted := []string{}
	for _, ch := range changes {
		if ch.Document == nil {
			deleted = append(deleted, DocumentID(ch.Kind, ch.EntityID))
		} else {
			docs = append(docs, *ch.Document)
		}
	}
	if len(docs) > 0 {
		if e := c.task(ctx, "POST", "/indexes/"+Index+"/documents", docs); e != nil {
			return e
		}
	}
	if len(deleted) > 0 {
		return c.task(ctx, "POST", "/indexes/"+Index+"/documents/delete-batch", deleted)
	}
	return nil
}
