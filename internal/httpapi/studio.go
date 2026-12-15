package httpapi

import (
	"errors"
	"net/http"
	"socialnet/internal/store"
	"strconv"
	"strings"
	"unicode/utf8"
)

func (s *Server) handleStudio(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	me := userIDFrom(r.Context())
	args := r.URL.Query()
	id, err := strconv.ParseInt(args.Get("community"), 10, 64)
	area := strings.TrimSpace(args.Get("area"))
	if (args.Has("community") && (err != nil || id < 1)) || utf8.RuneCountInString(area) > 80 {
		writeError(w, 422, "invalid", "Проверьте город и сообщество")
		return
	}
	if args.Get("panel") == "1" {
		data, err := s.store.StudioCommunity(r.Context(), me, id)
		if err != nil {
			s.moneyError(w, r, err)
			return
		}
		writeJSON(w, 200, data)
		return
	}
	data, err := s.store.Studio(r.Context(), me, id, area)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, data)
}

func (s *Server) handleStudioAction(w http.ResponseWriter, r *http.Request) {
	var x store.StudioAction
	if !decodeJSON(w, r, &x) {
		return
	}
	ctx := r.Context()
	me := userIDFrom(ctx)
	x.Body = strings.TrimSpace(x.Body)
	x.City = strings.TrimSpace(x.City)
	x.Words = strings.TrimSpace(x.Words)
	invalid := func() { writeError(w, 422, "invalid", "Проверьте параметры действия") }
	var err error
	switch x.Action {
	case "progress":
		if !validUUID(x.Video) || x.Post < 1 {
			invalid()
			return
		}
		if !validPlayedSeconds(x.PlayedSeconds) {
			invalid()
			return
		}
		switch x.Percent {
		case 1, 25, 50, 75, 95:
		default:
			invalid()
			return
		}
		err = s.store.ClipProgress(ctx, me, x)
	case "invite", "accept", "leave", "remove", "product", "publish":
		if x.Post < 1 || len(x.Username) > 100 || x.Product < 0 {
			invalid()
			return
		}
		err = s.store.StudioPost(ctx, me, x)
	case "rules", "note":
		if x.Community < 1 || x.Price < 0 || x.Price > 100000 || x.Days < 0 || x.Days > 3650 || utf8.RuneCountInString(x.City) > 80 || len(x.Words) > 2000 || strings.Count(x.Words, "\n") >= 50 || utf8.RuneCountInString(x.Body) > 3000 || (x.Action == "note" && x.Body == "") {
			invalid()
			return
		}
		err = s.store.ConfigureStudio(ctx, me, x)
	case "pass":
		if _, ok := s.requireVerified(w, r); !ok {
			return
		}
		if !validUUID(x.Key) || x.Price < 1 || x.Community < 1 {
			invalid()
			return
		}
		err = s.store.BuyPass(ctx, me, x)
	default:
		invalid()
		return
	}
	if errors.Is(err, store.ErrOfferChanged) {
		writeError(w, 409, "changed", "Обновите условия подписки")
		return
	}
	if err != nil {
		s.moneyError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// Samples use one-based seconds. Each client reports an ordered subset of the
// played ranges. The database merges these across disjoint seeks and devices.
func validPlayedSeconds(items []int16) bool {
	if len(items) > 180 {
		return false
	}
	var previous int16
	for _, item := range items {
		if item <= previous || item > 180 {
			return false
		}
		previous = item
	}
	return true
}
