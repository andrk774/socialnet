package httpapi

import (
	"context"
	"net/http"
)

type actionAnimations struct {
	Carousel    string `json:"carousel"`
	Cart        string `json:"cart"`
	Heart       string `json:"heart"`
	Bookmark    string `json:"bookmark"`
	CursorTrail bool   `json:"cursor_trail"`
	CursorStyle string `json:"cursor_style"`
	PageLoader  string `json:"page_loader"`
	Download    string `json:"download"`
	Revision    int64  `json:"revision"`
}

// Fetch the private preferences with the existing profile query.
func (s *Server) accountPreferences(ctx context.Context, id int64) (bool, actionAnimations, error) {
	var enabled bool
	var a actionAnimations
	err := s.store.Pool().QueryRow(ctx, `
        SELECT EXISTS (SELECT 1 FROM search_history_preferences WHERE user_id=$1),
               COALESCE(a.heart,'classic'), COALESCE(a.bookmark,'classic'), COALESCE(a.cursor_trail,false),
               COALESCE(a.cursor_style,'glow'), COALESCE(a.page_loader,'ring'), COALESCE(a.download,'ring'),
               COALESCE(a.carousel,'slide'), COALESCE(a.cart,'fly'), COALESCE(a.revision,0)
        FROM (SELECT $1::bigint AS user_id) me
        LEFT JOIN user_action_animations a USING (user_id)`, id).Scan(&enabled, &a.Heart, &a.Bookmark, &a.CursorTrail, &a.CursorStyle, &a.PageLoader, &a.Download, &a.Carousel, &a.Cart, &a.Revision)
	return enabled, a, err
}

func (s *Server) handleActionAnimations(w http.ResponseWriter, r *http.Request) {
	id := userIDFrom(r.Context())
	if r.Method == http.MethodGet {
		_, a, err := s.accountPreferences(r.Context(), id)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, a)
		return
	}
	var req struct {
		Carousel    *string `json:"carousel"`
		Cart        *string `json:"cart"`
		Heart       *string `json:"heart"`
		Bookmark    *string `json:"bookmark"`
		CursorTrail *bool   `json:"cursor_trail"`
		CursorStyle *string `json:"cursor_style"`
		PageLoader  *string `json:"page_loader"`
		Download    *string `json:"download"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	errs := map[string]string{}
	if req.Heart == nil && req.Bookmark == nil && req.CursorTrail == nil && req.CursorStyle == nil && req.PageLoader == nil && req.Download == nil && req.Carousel == nil && req.Cart == nil {
		errs["animations"] = "choose at least one effect"
	}
	allowed := []string{"classic", "spark", "glow", "bubbles", "off"}
	oneOf(errs, "heart", req.Heart, allowed...)
	oneOf(errs, "bookmark", req.Bookmark, allowed...)
	oneOf(errs, "cursor_style", req.CursorStyle, "glow", "spark", "bubbles", "ribbons")
	loaders := []string{"ring", "bar", "wave", "dots", "off"}
	oneOf(errs, "page_loader", req.PageLoader, loaders...)
	oneOf(errs, "download", req.Download, loaders...)
	oneOf(errs, "carousel", req.Carousel, "slide", "coverflow", "fade", "off")
	oneOf(errs, "cart", req.Cart, "fly", "pulse", "off")
	if len(errs) > 0 {
		writeFieldErrors(w, http.StatusUnprocessableEntity, "validation_failed", "invalid input", errs)
		return
	}

	// Concurrent edits on different devices should keep the untouched field.
	var a actionAnimations
	err := s.store.Pool().QueryRow(r.Context(), `
        INSERT INTO user_action_animations AS a (user_id,heart,bookmark,cursor_trail,cursor_style,page_loader,download,carousel,cart)
        VALUES ($1,COALESCE($2::text,'classic'),COALESCE($3::text,'classic'),COALESCE($4::boolean,false),
                COALESCE($5::text,'glow'),COALESCE($6::text,'ring'),COALESCE($7::text,'ring'),
                COALESCE($8::text,'slide'),COALESCE($9::text,'fly'))
        ON CONFLICT (user_id) DO UPDATE SET
            heart=COALESCE($2,a.heart), bookmark=COALESCE($3,a.bookmark),
            cursor_trail=COALESCE($4,a.cursor_trail), cursor_style=COALESCE($5,a.cursor_style),
            page_loader=COALESCE($6,a.page_loader), download=COALESCE($7,a.download),
            carousel=COALESCE($8,a.carousel), cart=COALESCE($9,a.cart), revision=a.revision+1
        RETURNING heart,bookmark,cursor_trail,cursor_style,page_loader,download,carousel,cart,revision`,
		id, req.Heart, req.Bookmark, req.CursorTrail, req.CursorStyle, req.PageLoader, req.Download, req.Carousel, req.Cart).Scan(
		&a.Heart, &a.Bookmark, &a.CursorTrail, &a.CursorStyle, &a.PageLoader, &a.Download, &a.Carousel, &a.Cart, &a.Revision)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	s.hub.Publish(id, "action_animations", map[string]any{"user_id": id, "animations": a})
	writeJSON(w, http.StatusOK, a)
}
