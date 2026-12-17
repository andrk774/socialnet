package httpapi

import (
	"context"
	"net/http"
)

type actionAnimations struct {
	Enabled       bool   `json:"enabled"`
	Messages      string `json:"messages"`
	Receipts      string `json:"receipts"`
	Notifications string `json:"notifications"`
	Friends       string `json:"friends"`
	Subscriptions string `json:"subscriptions"`
	Stories       string `json:"stories"`
	Music         string `json:"music"`
	Comments      string `json:"comments"`
	Navigation    string `json:"navigation"`
	Gifts         string `json:"gifts"`
	Search        string `json:"search"`
	Coins         string `json:"coins"`
	Carousel      string `json:"carousel"`
	Cart          string `json:"cart"`
	Heart         string `json:"heart"`
	Bookmark      string `json:"bookmark"`
	CursorTrail   bool   `json:"cursor_trail"`
	CursorStyle   string `json:"cursor_style"`
	PageLoader    string `json:"page_loader"`
	Download      string `json:"download"`
	Revision      int64  `json:"revision"`
}

// Fetch the private preferences with the existing profile query.
func (s *Server) accountPreferences(ctx context.Context, id int64) (bool, actionAnimations, error) {
	var enabled bool
	var a actionAnimations
	err := s.store.Pool().QueryRow(ctx, `
        SELECT EXISTS (SELECT 1 FROM search_history_preferences WHERE user_id=$1),
               COALESCE(a.heart,'classic'), COALESCE(a.bookmark,'classic'), COALESCE(a.cursor_trail,false),
               COALESCE(a.cursor_style,'glow'), COALESCE(a.page_loader,'ring'), COALESCE(a.download,'ring'),
               COALESCE(a.carousel,'slide'), COALESCE(a.cart,'fly'), COALESCE(a.enabled,true),
               COALESCE(a.messages,'lift'),
               COALESCE(a.receipts,'draw'),
               COALESCE(a.notifications,'swing'),
               COALESCE(a.friends,'pop'),
               COALESCE(a.subscriptions,'glow'),
               COALESCE(a.stories,'zoom'),
               COALESCE(a.music,'slide'),
               COALESCE(a.comments,'lift'),
               COALESCE(a.navigation,'glow'),
               COALESCE(a.gifts,'swing'),
               COALESCE(a.coins,'spin'), COALESCE(a.search,'scan'), COALESCE(a.revision,0)
        FROM (SELECT $1::bigint AS user_id) me
        LEFT JOIN user_action_animations a USING (user_id)`, id).Scan(&enabled, &a.Heart, &a.Bookmark, &a.CursorTrail, &a.CursorStyle, &a.PageLoader, &a.Download, &a.Carousel, &a.Cart,
		&a.Enabled, &a.Messages, &a.Receipts, &a.Notifications, &a.Friends, &a.Subscriptions, &a.Stories, &a.Music, &a.Comments, &a.Navigation, &a.Gifts, &a.Coins, &a.Search, &a.Revision)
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
	type animationPatch struct {
		Enabled       *bool   `json:"enabled"`
		Messages      *string `json:"messages"`
		Receipts      *string `json:"receipts"`
		Notifications *string `json:"notifications"`
		Friends       *string `json:"friends"`
		Subscriptions *string `json:"subscriptions"`
		Stories       *string `json:"stories"`
		Music         *string `json:"music"`
		Comments      *string `json:"comments"`
		Navigation    *string `json:"navigation"`
		Gifts         *string `json:"gifts"`
		Search        *string `json:"search"`
		Coins         *string `json:"coins"`
		Carousel      *string `json:"carousel"`
		Cart          *string `json:"cart"`
		Heart         *string `json:"heart"`
		Bookmark      *string `json:"bookmark"`
		CursorTrail   *bool   `json:"cursor_trail"`
		CursorStyle   *string `json:"cursor_style"`
		PageLoader    *string `json:"page_loader"`
		Download      *string `json:"download"`
	}
	var req animationPatch
	if !decodeJSON(w, r, &req) {
		return
	}
	errs := map[string]string{}
	if req == (animationPatch{}) {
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
	oneOf(errs, "messages", req.Messages, "lift", "pop", "fade", "off")
	oneOf(errs, "receipts", req.Receipts, "draw", "glow", "pop", "off")
	oneOf(errs, "notifications", req.Notifications, "swing", "pop", "glow", "off")
	oneOf(errs, "friends", req.Friends, "pop", "lift", "glow", "off")
	oneOf(errs, "subscriptions", req.Subscriptions, "glow", "pop", "lift", "off")
	oneOf(errs, "stories", req.Stories, "zoom", "slide", "fade", "off")
	oneOf(errs, "music", req.Music, "slide", "spin", "fade", "off")
	oneOf(errs, "comments", req.Comments, "lift", "fade", "pop", "off")
	oneOf(errs, "navigation", req.Navigation, "glow", "slide", "pop", "off")
	oneOf(errs, "gifts", req.Gifts, "swing", "lift", "pop", "off")
	oneOf(errs, "search", req.Search, "scan", "zoom", "swing", "off")
	oneOf(errs, "coins", req.Coins, "spin", "pop", "glow", "off")
	if len(errs) > 0 {
		writeFieldErrors(w, http.StatusUnprocessableEntity, "validation_failed", "invalid input", errs)
		return
	}

	// Concurrent edits on different devices should keep the untouched field.
	var a actionAnimations
	err := s.store.Pool().QueryRow(r.Context(), `
        INSERT INTO user_action_animations AS a (user_id,heart,bookmark,cursor_trail,cursor_style,page_loader,download,carousel,cart,
               enabled,messages,receipts,notifications,friends,subscriptions,stories,music,comments,navigation,gifts,coins,search)
        VALUES ($1,COALESCE($2::text,'classic'),COALESCE($3::text,'classic'),COALESCE($4::boolean,false),
                COALESCE($5::text,'glow'),COALESCE($6::text,'ring'),COALESCE($7::text,'ring'),
                COALESCE($8::text,'slide'),COALESCE($9::text,'fly'),
                COALESCE($10::boolean,true),
                COALESCE($11::text,'lift'),
                COALESCE($12::text,'draw'),
                COALESCE($13::text,'swing'),
                COALESCE($14::text,'pop'),
                COALESCE($15::text,'glow'),
                COALESCE($16::text,'zoom'),
                COALESCE($17::text,'slide'),
                COALESCE($18::text,'lift'),
                COALESCE($19::text,'glow'),
                COALESCE($20::text,'swing'),
                COALESCE($21::text,'spin'), COALESCE($22::text,'scan'))
        ON CONFLICT (user_id) DO UPDATE SET
            heart=COALESCE($2,a.heart), bookmark=COALESCE($3,a.bookmark),
            cursor_trail=COALESCE($4,a.cursor_trail), cursor_style=COALESCE($5,a.cursor_style),
            page_loader=COALESCE($6,a.page_loader), download=COALESCE($7,a.download),
            carousel=COALESCE($8,a.carousel), cart=COALESCE($9,a.cart),
            enabled=COALESCE($10,a.enabled),
            messages=COALESCE($11,a.messages),
            receipts=COALESCE($12,a.receipts),
            notifications=COALESCE($13,a.notifications),
            friends=COALESCE($14,a.friends),
            subscriptions=COALESCE($15,a.subscriptions),
            stories=COALESCE($16,a.stories),
            music=COALESCE($17,a.music),
            comments=COALESCE($18,a.comments),
            navigation=COALESCE($19,a.navigation),
            gifts=COALESCE($20,a.gifts),
            coins=COALESCE($21,a.coins), search=COALESCE($22,a.search), revision=a.revision+1
        RETURNING heart,bookmark,cursor_trail,cursor_style,page_loader,download,carousel,cart,
               enabled,messages,receipts,notifications,friends,subscriptions,stories,music,comments,navigation,gifts,coins,search,revision`,
		id, req.Heart, req.Bookmark, req.CursorTrail, req.CursorStyle, req.PageLoader, req.Download, req.Carousel, req.Cart,
		req.Enabled, req.Messages, req.Receipts, req.Notifications, req.Friends, req.Subscriptions, req.Stories, req.Music, req.Comments, req.Navigation, req.Gifts, req.Coins, req.Search).Scan(
		&a.Heart, &a.Bookmark, &a.CursorTrail, &a.CursorStyle, &a.PageLoader, &a.Download, &a.Carousel, &a.Cart,
		&a.Enabled, &a.Messages, &a.Receipts, &a.Notifications, &a.Friends, &a.Subscriptions, &a.Stories, &a.Music, &a.Comments, &a.Navigation, &a.Gifts, &a.Coins, &a.Search, &a.Revision)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	s.hub.Publish(id, "action_animations", map[string]any{"user_id": id, "animations": a})
	writeJSON(w, http.StatusOK, a)
}
