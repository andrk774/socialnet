package httpapi

import (
	"errors"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"

	"socialnet/internal/i18n"
	"socialnet/internal/store"
)

func (s *Server) handleCreateCommunity(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Slug        string  `json:"slug"`
		Name        string  `json:"name"`
		Description *string `json:"description"`
		Template    string  `json:"template"`
		Locale      string  `json:"template_locale"`
		Visibility  string  `json:"visibility"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	req.Slug, req.Name = strings.TrimSpace(req.Slug), strings.TrimSpace(req.Name)
	errs := map[string]string{}
	if !usernameRe.MatchString(req.Slug) {
		errs["slug"] = "3-32 characters: latin letters, digits, underscore"
	}
	if n := utf8.RuneCountInString(req.Name); n < 1 || n > 100 {
		errs["name"] = "1-100 characters"
	}
	oneOf(errs, "template", &req.Template, "", "club", "school", "company")
	if req.Locale == "" {
		req.Locale = "ru"
	}
	if !i18n.Locale(req.Locale) {
		errs["template_locale"] = "expected ru or en"
	}
	if req.Description != nil && utf8.RuneCountInString(strings.TrimSpace(*req.Description)) > 2000 {
		errs["description"] = "max 2000 characters"
	}
	if req.Visibility == "" {
		req.Visibility = "open"
		if req.Template == "school" || req.Template == "company" {
			req.Visibility = "closed"
		}
	}
	oneOf(errs, "visibility", &req.Visibility, "open", "closed")
	if len(errs) > 0 {
		writeFieldErrors(w, http.StatusUnprocessableEntity, "validation_failed", "invalid input", errs)
		return
	}
	desc := ""
	var topics []store.StarterTopic
	if req.Template != "" {
		// The browser previews these same built-in texts. No user-supplied topics or roles.
		text := func(key string) string { return i18n.Catalog["createGroup."+req.Template+"."+key][req.Locale] }
		desc = text("about")
		for _, k := range []string{"first", "second"} {
			topics = append(topics, store.StarterTopic{Title: text(k + ".title"), Body: text(k + ".body"), Pinned: k == "first"})
		}
	}
	if req.Description != nil {
		desc = strings.TrimSpace(*req.Description)
	}
	me := userIDFrom(r.Context())
	id, err := s.store.CreateCommunity(r.Context(), me, req.Slug, req.Name, desc, req.Visibility, topics)
	if errors.Is(err, store.ErrSlugTaken) {
		writeFieldErrors(w, http.StatusConflict, "conflict", "already taken", map[string]string{"slug": "slug already taken"})
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	c, err := s.store.CommunityByID(r.Context(), me, id)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, c)
}

// community загружает сообщество {id}. Скрытое модератором — 404 для всех,
// кроме модераторов.
func (s *Server) community(w http.ResponseWriter, r *http.Request) (*store.Community, bool) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return nil, false
	}
	v := viewerFrom(r.Context())
	c, err := s.store.CommunityByID(r.Context(), v.ID, id)
	if errors.Is(err, store.ErrNotFound) || (err == nil && c.Hidden && !v.Can("reports.read")) {
		writeError(w, http.StatusNotFound, "not_found", "community not found")
		return nil, false
	}
	if err != nil {
		s.internalError(w, r, err)
		return nil, false
	}
	return c, true
}

func (s *Server) handleGetCommunity(w http.ResponseWriter, r *http.Request) {
	if c, ok := s.community(w, r); ok {
		writeJSON(w, http.StatusOK, c)
	}
}

func (s *Server) handleGetCommunityBySlug(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	v := viewerFrom(r.Context())
	if !usernameRe.MatchString(slug) {
		writeError(w, http.StatusNotFound, "not_found", "community not found")
		return
	}
	c, err := s.store.CommunityBySlug(r.Context(), v.ID, slug)
	if errors.Is(err, store.ErrNotFound) || (err == nil && c.Hidden && !v.Can("reports.read")) {
		writeError(w, http.StatusNotFound, "not_found", "community not found")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, c)
}

func (s *Server) handleUpdateCommunity(w http.ResponseWriter, r *http.Request) {
	c, ok := s.community(w, r)
	if !ok {
		return
	}
	var req struct {
		Name        *string `json:"name"`
		Description *string `json:"description"`
		Visibility  *string `json:"visibility"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if !store.RoleAtLeast(c.MyRole, "admin") {
		writeError(w, http.StatusForbidden, "forbidden", "only admins can edit the community")
		return
	}
	errs := map[string]string{}
	name := trimField(errs, "name", req.Name, 100)
	desc := trimField(errs, "description", req.Description, 2000)
	if name != nil && *name == "" {
		errs["name"] = "1-100 characters"
	}
	oneOf(errs, "visibility", req.Visibility, "open", "closed")
	if req.Visibility != nil && c.MyRole != "owner" {
		errs["visibility"] = "only the owner can change visibility"
	}
	if len(errs) > 0 {
		writeFieldErrors(w, http.StatusUnprocessableEntity, "validation_failed", "invalid input", errs)
		return
	}
	if err := s.store.UpdateCommunity(r.Context(), c.ID, name, desc); err != nil {
		s.internalError(w, r, err)
		return
	}
	if req.Visibility != nil {
		if err := s.store.SetCommunityVisibility(r.Context(), c.ID, *req.Visibility); err != nil {
			s.internalError(w, r, err)
			return
		}
	}
	updated, err := s.store.CommunityByID(r.Context(), userIDFrom(r.Context()), c.ID)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (s *Server) handleJoinCommunity(w http.ResponseWriter, r *http.Request) {
	c, ok := s.community(w, r)
	if !ok {
		return
	}
	me := userIDFrom(r.Context())
	var banned bool
	if err := s.store.Pool().QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM community_bans WHERE community_id=$1 AND user_id=$2)`, c.ID, me).Scan(&banned); err != nil {
		s.internalError(w, r, err)
		return
	}
	if banned {
		writeError(w, 403, "banned", "banned from this community")
		return
	}

	if c.Visibility == "closed" && c.MyRole == "" {
		joined, err := s.store.AutoJoin(r.Context(), me, c.ID)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if joined {
			writeJSON(w, 200, map[string]string{"status": "joined"})
			return
		}
		created, err := s.store.RequestJoin(r.Context(), c.ID, me)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if created {
			s.notify(r.Context(), store.NewNotification{UserID: c.OwnerID, Type: "join_request", ActorID: me})
		}
		writeJSON(w, http.StatusAccepted, map[string]string{"status": "requested"})
		return
	}
	if err := s.store.JoinCommunity(r.Context(), c.ID, me); err != nil {
		s.internalError(w, r, err)
		return
	}
	if c.MyRole == "" {
		s.emit(r.Context(), c.ID, "group_join", map[string]int64{"user_id": me})
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleLeaveCommunity(w http.ResponseWriter, r *http.Request) {
	c, ok := s.community(w, r)
	if !ok {
		return
	}
	if c.MyRole == "owner" {
		writeError(w, http.StatusConflict, "owner_cannot_leave", "owner cannot leave the community")
		return
	}
	if err := s.store.RemoveMember(r.Context(), c.ID, userIDFrom(r.Context())); err != nil {
		s.internalError(w, r, err)
		return
	}
	if c.MyRole != "" {
		s.emit(r.Context(), c.ID, "group_leave", map[string]int64{"user_id": userIDFrom(r.Context())})
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleCommunityMembers(w http.ResponseWriter, r *http.Request) {
	c, ok := s.community(w, r)
	if !ok {
		return
	}
	if c.Visibility == "closed" && c.MyRole == "" {
		writeError(w, http.StatusForbidden, "private", "members of a closed community are visible to members only")
		return
	}
	p := pageParams(r)
	items, err := s.store.Members(r.Context(), c.ID, p.After, p.Limit)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, list(items, p.Limit, func(m store.Member) int64 { return m.ID }))
}

// canManageMember: кто может менять роль или исключать участника.
//   - владельца не трогает никто;
//   - админа может понизить или исключить только владелец;
//   - назначить админа может только владелец;
//   - админ управляет редакторами и участниками.
func canManageMember(actor, target, newRole string) bool {
	if target == "owner" || target == "" {
		return false
	}
	if actor == "owner" {
		return true
	}
	if actor == "admin" {
		return target != "admin" && newRole != "admin"
	}
	return false
}

func (s *Server) memberTarget(w http.ResponseWriter, r *http.Request) (*store.Community, int64, string, bool) {
	c, ok := s.community(w, r)
	if !ok {
		return nil, 0, "", false
	}
	uid, ok := pathID(w, r, "userID")
	if !ok {
		return nil, 0, "", false
	}
	role, err := s.store.CommunityRole(r.Context(), c.ID, uid)
	if err != nil {
		s.internalError(w, r, err)
		return nil, 0, "", false
	}
	if role == "" {
		writeError(w, http.StatusNotFound, "not_found", "member not found")
		return nil, 0, "", false
	}
	return c, uid, role, true
}

func (s *Server) handleSetMemberRole(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Role string `json:"role"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if req.Role != "admin" && req.Role != "moderator" && req.Role != "editor" && req.Role != "member" {
		writeFieldErrors(w, http.StatusUnprocessableEntity, "validation_failed", "invalid input",
			map[string]string{"role": "must be one of: admin, moderator, editor, member"})
		return
	}
	c, uid, role, ok := s.memberTarget(w, r)
	if !ok {
		return
	}
	if !canManageMember(c.MyRole, role, req.Role) {
		writeError(w, http.StatusForbidden, "forbidden", "not allowed")
		return
	}
	if err := s.store.SetMemberRole(r.Context(), c.ID, uid, req.Role); err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"user_id": uid, "role": req.Role})
}

func (s *Server) handleRemoveMember(w http.ResponseWriter, r *http.Request) {
	c, uid, role, ok := s.memberTarget(w, r)
	if !ok {
		return
	}
	if !canManageMember(c.MyRole, role, "") {
		writeError(w, http.StatusForbidden, "forbidden", "not allowed")
		return
	}
	if err := s.store.RemoveMember(r.Context(), c.ID, uid); err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleCommunityWall(w http.ResponseWriter, r *http.Request) {
	c, ok := s.community(w, r)
	if !ok {
		return
	}
	p := pageParams(r)
	posts, err := s.store.CommunityWall(r.Context(), userIDFrom(r.Context()), c.ID, p.Before, p.Limit)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	s.writeWall(w, r, c.ID, true, store.RoleAtLeast(c.MyRole, "admin"), posts, p.Limit)
}

func (s *Server) handleMyCommunities(w http.ResponseWriter, r *http.Request) {
	p := pageParams(r)
	items, err := s.store.MyCommunities(r.Context(), userIDFrom(r.Context()), p.After, p.Limit)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	page := list(items, p.Limit, func(c store.Community) int64 { return c.ID })
	if r.URL.Query().Get("with_total") == "1" {
		var total int64
		if err := s.store.Pool().QueryRow(r.Context(), "SELECT count(*) FROM community_members m JOIN communities c ON c.id=m.community_id WHERE m.user_id=$1 AND c.hidden_at IS NULL", userIDFrom(r.Context())).Scan(&total); err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, struct {
			listResponse[store.Community]
			Total int64 `json:"total"`
		}{page, total})
		return
	}
	writeJSON(w, http.StatusOK, page)
}

// ---------- поиск ----------

func (s *Server) handleSearch(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if typ := r.URL.Query().Get("type"); typ == "" || typ == "users" {
		q = strings.TrimSpace(strings.TrimPrefix(q, "@"))
		filter, err := peopleFilter(r.URL.Query())
		if err != nil {
			writeError(w, 400, "bad_filter", err.Error())
			return
		}
		if filter.Active() {
			if n := utf8.RuneCountInString(q); n > 64 {
				writeError(w, 400, "bad_request", "query must not exceed 64 characters")
				return
			}
			limit := pageParams(r).Limit
			items, err := s.store.SearchPeople(r.Context(), userIDFrom(r.Context()), q, limit, filter)
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			writeJSON(w, 200, list(items, limit, func(u store.UserCard) int64 { return u.ID }))
			return
		}
	}
	if n := utf8.RuneCountInString(q); n < 2 || n > 64 {
		writeError(w, http.StatusBadRequest, "bad_request", "query must be 2-64 characters")
		return
	}
	limit := pageParams(r).Limit
	me := userIDFrom(r.Context())
	switch r.URL.Query().Get("type") {
	case "quick":
		s.quickSearch(w, r, me, q)
	case "", "users":
		items, err := s.store.SearchUsers(r.Context(), me, q, limit)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"items": nonNil(items)})
	case "tracks":
		items, err := s.store.SearchTracks(r.Context(), me, q, limit)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"items": items})
	case "communities":
		items, err := s.store.SearchCommunities(r.Context(), me, q, limit)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"items": items})
	case "hikes", "articles", "routes", "posts", "videos", "clips", "all":
		s.searchHiking(w, r, r.URL.Query().Get("type"), q, limit)
	default:
		writeError(w, http.StatusBadRequest, "bad_request", "type must be all, quick, users, communities, tracks, hikes, articles or routes")
	}
}

func nonNil[T any](v []T) []T {
	if v == nil {
		return []T{}
	}
	return v
}

// ---------- заявки в закрытое сообщество ----------

func (s *Server) handleJoinRequests(w http.ResponseWriter, r *http.Request) {
	c, ok := s.community(w, r)
	if !ok {
		return
	}
	if !store.RoleAtLeast(c.MyRole, "admin") {
		writeError(w, http.StatusForbidden, "forbidden", "only admins can see join requests")
		return
	}
	p := pageParams(r)
	items, err := s.store.JoinRequests(r.Context(), c.ID, p.After, p.Limit)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, list(items, p.Limit, cardCursor))
}

func (s *Server) handleResolveJoin(approve bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		c, ok := s.community(w, r)
		if !ok {
			return
		}
		uid, ok := pathID(w, r, "userID")
		if !ok {
			return
		}
		if !store.RoleAtLeast(c.MyRole, "admin") {
			writeError(w, http.StatusForbidden, "forbidden", "only admins can resolve join requests")
			return
		}
		err := s.store.ResolveJoinRequest(r.Context(), c.ID, uid, approve)
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "not_found", "request not found")
			return
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if approve {
			s.emit(r.Context(), c.ID, "group_join", map[string]int64{"user_id": uid})
		}
		w.WriteHeader(http.StatusNoContent)
	}
}
