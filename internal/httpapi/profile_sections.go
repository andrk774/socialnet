package httpapi

import (
	"encoding/json"
	"github.com/go-chi/chi/v5"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

var profileSectionFields = map[string][]string{
	"profile":   {"summary", "hometown", "languages", "family_status", "gender", "birth_date"},
	"contacts":  {"country", "region", "city", "address", "phone", "additional_phone", "website"},
	"interests": {"activities", "interests", "music", "films", "shows", "books", "games", "quotes", "about"},
	"education": {"kind", "name", "city", "start_year", "end_year", "graduation_year", "specialization", "class"},
	"career":    {"name", "city", "position", "start_year", "end_year"},
	"military":  {"country", "name", "start_year", "end_year"},
	"relatives": {"relation", "name"},
	"beliefs":   {"politics", "worldview", "life_priority", "people_priority", "smoking", "alcohol", "inspiration"},
}

type profileSection struct {
	Section    string              `json:"section"`
	Fields     map[string]string   `json:"fields"`
	Items      []map[string]string `json:"items"`
	Visibility string              `json:"visibility"`
	Revision   int64               `json:"revision"`
}

func (s *Server) handleProfileSections(w http.ResponseWriter, r *http.Request) {
	me := userIDFrom(r.Context())
	uid := me
	self := true
	visible := func(string) bool { return true }
	if chi.URLParam(r, "id") != "" {
		u, rel, ok := s.targetUser(w, r)
		if !ok {
			return
		}
		uid = u.ID
		self = uid == me
		if !canSee(u.ProfileVisibility, self, rel) {
			writeError(w, 403, "private", "profile is private")
			return
		}
		visible = func(v string) bool { return canSee(v, self, rel) }
	}
	section := chi.URLParam(r, "section")
	if r.Method == "PUT" {
		allowed, ok := profileSectionFields[section]
		if !ok {
			writeError(w, 404, "not_found", "unknown profile section")
			return
		}
		var req profileSection
		if !decodeJSON(w, r, &req) {
			return
		}
		if req.Visibility != "only_me" && req.Visibility != "friends" && req.Visibility != "everyone" {
			writeError(w, 422, "invalid_visibility", "select visibility")
			return
		}
		if req.Revision < 0 || len(req.Items) > 30 {
			writeError(w, 422, "invalid_section", "invalid revision or too many entries")
			return
		}
		isList := section == "education" || section == "career" || section == "military" || section == "relatives"
		if (isList && len(req.Fields) > 0) || (!isList && len(req.Items) > 0) {
			writeError(w, 422, "invalid_section", "invalid fields or items")
			return
		}
		valid := func(fields map[string]string) bool {
			for k, v := range fields {
				found := false
				for _, a := range allowed {
					if k == a {
						found = true
						break
					}
				}
				if !found || utf8.RuneCountInString(v) > 2000 {
					return false
				}
				fields[k] = strings.TrimSpace(v)
				if k == "gender" && fields[k] != "" && fields[k] != "Мужской" && fields[k] != "Женский" {
					return false
				}
				if k == "birth_date" && fields[k] != "" {
					date, err := time.Parse("2006-01-02", fields[k])
					if err != nil || date.Before(time.Now().AddDate(-120, 0, 0)) || date.After(time.Now()) {
						return false
					}
				}
				if strings.HasSuffix(k, "_year") && v != "" {
					n, err := strconv.Atoi(v)
					if err != nil || n < 1900 || n > time.Now().Year()+10 {
						return false
					}
				}
			}
			if fields["start_year"] != "" && fields["end_year"] != "" && fields["start_year"] > fields["end_year"] {
				return false
			}
			if raw := fields["website"]; raw != "" {
				u, e := url.Parse(raw)
				if e != nil || u.Hostname() == "" || u.User != nil || (u.Scheme != "https" && u.Scheme != "http") {
					return false
				}
			}
			return true
		}
		if !valid(req.Fields) {
			writeError(w, 422, "invalid_fields", "invalid profile fields")
			return
		}
		for _, item := range req.Items {
			if !valid(item) || item["name"] == "" {
				writeError(w, 422, "invalid_item", "name and valid dates required")
				return
			}
		}
		if req.Fields == nil {
			req.Fields = map[string]string{}
		}
		if req.Items == nil {
			req.Items = []map[string]string{}
		}
		fields, _ := json.Marshal(req.Fields)
		items, _ := json.Marshal(req.Items)
		tag, err := s.store.Pool().Exec(r.Context(), `INSERT INTO user_profile_sections(user_id,section,fields,items,visibility) SELECT $1,$2,$3,$4,$5 WHERE $6::bigint=0 OR EXISTS(SELECT 1 FROM user_profile_sections WHERE user_id=$1 AND section=$2) ON CONFLICT(user_id,section) DO UPDATE SET fields=$3,items=$4,visibility=$5,revision=user_profile_sections.revision+1 WHERE user_profile_sections.revision=$6`, me, section, fields, items, req.Visibility, req.Revision)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if tag.RowsAffected() == 0 {
			writeError(w, 409, "conflict", "section changed; reload before saving")
			return
		}
		req.Section = section
		req.Revision++
		writeJSON(w, 200, req)
		return
	}
	rows, err := s.store.Pool().Query(r.Context(), `SELECT section,fields,items,visibility,revision FROM user_profile_sections WHERE user_id=$1 ORDER BY section`, uid)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer rows.Close()
	out := []profileSection{}
	for rows.Next() {
		var v profileSection
		if err = rows.Scan(&v.Section, &v.Fields, &v.Items, &v.Visibility, &v.Revision); err != nil {
			s.internalError(w, r, err)
			return
		}
		if visible(v.Visibility) {
			out = append(out, v)
		}
	}
	if rows.Err() != nil {
		s.internalError(w, r, rows.Err())
		return
	}
	writeJSON(w, 200, map[string]any{"items": out})
}
