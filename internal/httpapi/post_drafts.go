package httpapi

import (
	"bytes"
	"errors"
	"github.com/go-chi/chi/v5"
	"net/http"
	"regexp"
	"socialnet/internal/store"
)

var draftScopePattern = regexp.MustCompile(`^(personal|community-[1-9][0-9]{0,18})$`)

func (s *Server) handlePostDraft(w http.ResponseWriter, r *http.Request) {
	scope := chi.URLParam(r, "scope")
	if !draftScopePattern.MatchString(scope) {
		writeError(w, 400, "invalid_scope", "invalid draft scope")
		return
	}
	user := userIDFrom(r.Context())
	if r.Method == http.MethodGet {
		d, err := s.store.PostDraft(r.Context(), user, scope)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, d)
		return
	}
	var d store.PostDraft
	if !decodeJSON(w, r, &d) {
		return
	}
	data := bytes.TrimSpace(d.Data)
	if len(data) == 0 || len(data) > 65536 || data[0] != '{' || d.Revision < 0 {
		writeError(w, 422, "invalid_draft", "draft must be an object up to 64 KiB with a non-negative revision")
		return
	}
	out, err := s.store.SavePostDraft(r.Context(), user, scope, d)
	if errors.Is(err, store.ErrDraftConflict) {
		writeError(w, 409, "draft_conflict", "draft changed on another device; reload before saving")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, out)
}
