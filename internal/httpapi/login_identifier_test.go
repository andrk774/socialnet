package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestLoginIdentifier(t *testing.T) {
	ts, _, _ := setupFull(t, 1000)
	c := newClient(t, ts.URL)
	reg := map[string]any{"email": "handle@example.org", "username": "dark774", "first_name": "Test", "password": "fixture-apples", "age_confirmed": true, "accept_terms": true, "pd_consent": true}
	if status, _ := c.do("POST", "/api/v1/auth/register", "", reg); status != http.StatusCreated {
		t.Fatalf("register %d", status)
	}
	for _, tc := range []struct {
		id, pass string
		status   int
	}{
		{"dark774", "fixture-apples", 200}, {" @dark774 ", "fixture-apples", 200}, {"Handle@Example.org", "fixture-apples", 200},
		{"dark774", "wrong-fixture", 401}, {"missing_user", "wrong-fixture", 401},
	} {
		if status, _ := c.do("POST", "/api/v1/auth/login", "", map[string]string{"email": tc.id, "password": tc.pass}); status != tc.status {
			t.Errorf("login %q got %d want %d", tc.id, status, tc.status)
		}
	}
}

func TestBrowserOnlyLoginPreference(t *testing.T) {
	_, s, _ := setupFull(t, 1000)
	for _, browser := range []bool{false, true} {
		path := "/api/v1/auth/login"
		if browser {
			path += "?session=browser"
		}
		req := httptest.NewRequest("POST", path, nil)
		for _, rotating := range []bool{false, true} {
			w := httptest.NewRecorder()
			s.writeLoginCookies(w, req, "refresh-fixture", "media-fixture", rotating)
			next := httptest.NewRequest("POST", "/api/v1/auth/refresh", nil)
			seen := false
			for _, cookie := range w.Result().Cookies() {
				if cookie.Name == "sn_browser_only" && cookie.MaxAge >= 0 {
					next.AddCookie(cookie)
				}
				if (cookie.Name == s.refreshCookieName() && cookie.Path == "/") || cookie.Name == "media_access" {
					seen = true
					if !cookie.HttpOnly || (cookie.MaxAge == 0) != browser {
						t.Errorf("browser=%v rotating=%v %s age=%d", browser, rotating, cookie.Name, cookie.MaxAge)
					}
				}
			}
			if !seen {
				t.Fatal("no login cookie")
			}
			req = next
		}
	}
}
