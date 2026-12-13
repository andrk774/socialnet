package httpapi

import (
	"socialnet/internal/i18n"
	"testing"
)

func TestCommunityTemplates(t *testing.T) {
	ts, _, _ := setupFull(t, 1000)
	owner := register(t, ts, "templateowner")
	guest := register(t, ts, "templateguest")
	for _, tt := range []struct{ slug, preset, locale, visibility string }{
		{"plain", "", "", "open"}, {"club_ru", "club", "ru", "open"},
		{"school_en", "school", "en", "closed"}, {"company_ru", "company", "ru", "closed"},
	} {
		t.Run(tt.slug, func(t *testing.T) {
			req := map[string]any{"name": tt.slug, "slug": tt.slug}
			if tt.preset != "" {
				req["template"] = tt.preset
				req["template_locale"] = tt.locale
			}
			c := owner.req("POST", p("/communities"), req, 201)
			if c["visibility"] != tt.visibility || c["my_role"] != "owner" {
				t.Fatal(c)
			}
			path := p("/communities/%d/topics", idOf(c))
			topics := items(owner.req("GET", path, nil, 200))
			if tt.preset == "" {
				if len(topics) != 0 || c["description"] != "" {
					t.Fatal(c, topics)
				}
				return
			}
			text := func(key string) string { return i18n.Catalog["createGroup."+tt.preset+"."+key][tt.locale] }
			if c["description"] != text("about") || c["description"] == "" || len(topics) != 2 {
				t.Fatal(c, topics)
			}
			for i, k := range []string{"first", "second"} {
				topic := topics[i].(map[string]any)
				if topic["author_id"] != c["owner_id"] || topic["pinned"] != (i == 0) || topic["title"] != text(k+".title") || topic["body"] != text(k+".body") || topic["body"] == "" || topic["title"] == "" {
					t.Fatal(topic)
				}
			}
			if tt.visibility == "closed" {
				guest.req("GET", path, nil, 404)
			} else {
				guest.req("GET", path, nil, 200)
			}
			owner.req("POST", p("/communities"), req, 409)
			if len(items(owner.req("GET", path, nil, 200))) != 2 {
				t.Fatal("duplicate topics")
			}
		})
	}
	req := map[string]any{"name": "Custom", "slug": "custom_template", "template": "unknown"}
	owner.req("POST", p("/communities"), req, 422)
	req["template"] = "school"
	req["template_locale"] = "other"
	owner.req("POST", p("/communities"), req, 422)
	delete(req, "template_locale")
	req["visibility"] = "open"
	req["description"] = "  Our custom description  "
	c := owner.req("POST", p("/communities"), req, 201)
	if c["visibility"] != "open" || c["description"] != "Our custom description" {
		t.Fatal(c)
	}
	req["slug"] = "no_description"
	req["description"] = ""
	if c = owner.req("POST", p("/communities"), req, 201); c["description"] != "" {
		t.Fatal(c)
	}
}
