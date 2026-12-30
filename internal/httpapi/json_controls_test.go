package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// Exercise the default JSON route limit and decoder together without a database.
func TestBoundedJSONRequest(t *testing.T) {
	const prefix, suffix = `{"title":"`, `"}`
	const room = (1 << 20) - len(prefix) - len(suffix)
	for _, tc := range []struct {
		name, contentType, body string
		status                  int
		code                    string
	}{
		{"accepted", "application/json; charset=utf-8", `{"title":"Лето & звёзды"}`, http.StatusNoContent, ""},
		{"at limit", "application/json", prefix + strings.Repeat("a", room) + suffix, http.StatusNoContent, ""},
		{"over limit", "application/json", prefix + strings.Repeat("a", room+1) + suffix, http.StatusRequestEntityTooLarge, "body_too_large"},
		{"plain text", "text/plain", "note", http.StatusUnsupportedMediaType, "unsupported_media_type"},
		{"unknown field", "application/json", `{"title":"abc","subtitle":"def"}`, http.StatusBadRequest, "bad_json"},
		{"wrong type", "application/json", `{"title":12}`, http.StatusBadRequest, "bad_json"},
		{"second value", "application/json", `{"title":"abc"} {}`, http.StatusBadRequest, "bad_json"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRequest(http.MethodPost, "/api/v1/example", strings.NewReader(tc.body))
			r.Header.Set("Content-Type", tc.contentType)
			w := httptest.NewRecorder()
			limitJSONBody(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				var in struct {
					Title string `json:"title"`
				}
				if decodeJSON(w, r, &in) {
					w.WriteHeader(http.StatusNoContent)
				}
			})).ServeHTTP(w, r)
			if w.Code != tc.status {
				t.Fatalf("status %d, want %d", w.Code, tc.status)
			}
			if tc.code != "" {
				var result errorBody
				if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil || result.Error.Code != tc.code {
					t.Fatalf("error %q, want %q (decode error %v)", result.Error.Code, tc.code, err)
				}
			}
		})
	}
}
