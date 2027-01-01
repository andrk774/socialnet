package httpapi

import (
	"net/http"
	"socialnet/internal/store"
	"strings"
	"unicode/utf8"
)

func normalizeFeedTerms(values []string, tags bool) ([]string, bool) {
	if len(values) > 100 {
		return nil, false
	}
	out := []string{}
	seen := map[string]bool{}
	for _, v := range values {
		v = strings.ToLower(strings.TrimSpace(v))
		if tags {
			v = strings.TrimPrefix(v, "#")
		}
		if v == "" {
			continue
		}
		if utf8.RuneCountInString(v) > 64 || (tags && !tagRe.MatchString(v)) {
			return nil, false
		}
		if !seen[v] {
			out = append(out, v)
			seen[v] = true
		}
	}
	return out, true
}

func (s *Server) handleFeedPreferences(w http.ResponseWriter, r *http.Request) {
	user := userIDFrom(r.Context())
	if r.Method == http.MethodGet {
		p, err := s.store.FeedPreferences(r.Context(), user)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, p)
		return
	}
	var p store.FeedPreferences
	if !decodeJSON(w, r, &p) {
		return
	}
	var ok bool
	if p.Topics, ok = normalizeFeedTerms(p.Topics, true); !ok {
		writeError(w, 422, "invalid_topics", "invalid topics")
		return
	}
	// Clients predating reduced_topics omit it. Preserve that user's choice.
	if p.ReducedTopics != nil {
		if p.ReducedTopics, ok = normalizeFeedTerms(p.ReducedTopics, true); !ok {
			writeError(w, 422, "invalid_topics", "invalid reduced topics")
			return
		}
	}
	if p.HiddenTopics, ok = normalizeFeedTerms(p.HiddenTopics, true); !ok {
		writeError(w, 422, "invalid_topics", "invalid hidden topics")
		return
	}
	if p.HiddenWords, ok = normalizeFeedTerms(p.HiddenWords, false); !ok {
		writeError(w, 422, "invalid_words", "invalid hidden words")
		return
	}
	if len(p.HiddenAuthors) > 100 {
		writeError(w, 422, "invalid_authors", "too many authors")
		return
	}
	authors := []int64{}
	seen := map[int64]bool{}
	for _, id := range p.HiddenAuthors {
		if id <= 0 {
			writeError(w, 422, "invalid_authors", "invalid author")
			return
		}
		if !seen[id] {
			authors = append(authors, id)
			seen[id] = true
		}
	}
	p.HiddenAuthors = authors
	p.OnboardingDone = true
	if err := s.store.SaveFeedPreferences(r.Context(), user, p); err != nil {
		s.internalError(w, r, err)
		return
	}
	if p.ReducedTopics == nil {
		saved, err := s.store.FeedPreferences(r.Context(), user)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		p = saved
	}
	writeJSON(w, http.StatusOK, p)
}

func (s *Server) handleResetFeedRecommendations(w http.ResponseWriter, r *http.Request) {
	var request struct {
		Confirm bool `json:"confirm"`
	}
	if !decodeJSON(w, r, &request) {
		return
	}
	if !request.Confirm {
		writeError(w, http.StatusBadRequest, "confirm_required", "confirm reset")
		return
	}
	if err := s.store.ResetFeedRecommendations(r.Context(), userIDFrom(r.Context())); err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"reset": true})
}
