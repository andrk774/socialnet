package httpapi

import (
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"socialnet/internal/qr"
	"socialnet/internal/store"
)

type showcaseSettings struct {
	Theme    string   `json:"theme"`
	Blocks   []string `json:"blocks"`
	Cover    string   `json:"cover_video"`
	Avatar   string   `json:"avatar_video"`
	Track    string   `json:"track"`
	Revision int64    `json:"revision"`
}

var showcaseBlocks = []string{"about", "badges", "interests", "media", "reviews"}

func (v showcaseSettings) valid() bool {
	if v.Revision < 0 || v.Blocks == nil || len(v.Blocks) > len(showcaseBlocks) || !slices.Contains([]string{"default", "sea", "plum", "sunset", "forest"}, v.Theme) {
		return false
	}
	for i, b := range v.Blocks {
		if !slices.Contains(showcaseBlocks, b) || slices.Contains(v.Blocks[:i], b) {
			return false
		}
	}
	for _, id := range []string{v.Cover, v.Avatar, v.Track} {
		if id != "" && !validUUID(id) {
			return false
		}
	}
	return true
}

func (s *Server) handleSaveShowcase(w http.ResponseWriter, r *http.Request) {
	var v showcaseSettings
	if !decodeJSON(w, r, &v) {
		return
	}
	if !v.valid() {
		writeError(w, 422, "invalid", "Проверьте оформление страницы")
		return
	}
	ctx := r.Context()
	me := userIDFrom(ctx)
	if v.Avatar != "" {
		plus, err := s.store.HasPlus(ctx, me)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if !plus {
			writeError(w, 403, "plus_required", "Для анимированного аватара нужен Плюс")
			return
		}
	}
	// Restrict moving decorations to the owner's short public videos, outside stories.
	// Recheck eligibility at read time since privacy, moderation and subscriptions can change.
	var allowed bool
	err := s.store.Pool().QueryRow(ctx, `SELECT
 NOT EXISTS (SELECT 1 FROM unnest(ARRAY[nullif($2,'')::uuid,nullif($3,'')::uuid]) AS picked(id)
   WHERE picked.id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM videos v WHERE v.id=picked.id AND v.owner_id=$1
   AND v.status='ready' AND v.duration_sec BETWEEN 1 AND 60 AND v.mp4 IS NOT NULL AND v.audience='everyone'
   AND NOT EXISTS(SELECT 1 FROM stories st WHERE st.video_id=v.id)))
 AND ($4='' OR EXISTS(SELECT 1 FROM tracks WHERE id=nullif($4,'')::uuid AND removed_at IS NULL))`, me, v.Cover, v.Avatar, v.Track).Scan(&allowed)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if !allowed {
		writeError(w, 422, "unavailable", "Выберите доступный трек и свои открытые видео до минуты вне историй")
		return
	}
	err = s.store.Pool().QueryRow(ctx, `INSERT INTO profile_showcases(user_id,theme,blocks,cover_video,avatar_video,track)
 SELECT $1,$2,$3::text[],nullif($4,'')::uuid,nullif($5,'')::uuid,nullif($6,'')::uuid
 WHERE $7::bigint=0 OR EXISTS(SELECT 1 FROM profile_showcases WHERE user_id=$1)
 ON CONFLICT(user_id) DO UPDATE SET theme=excluded.theme,blocks=excluded.blocks,cover_video=excluded.cover_video,
 avatar_video=excluded.avatar_video,track=excluded.track,revision=profile_showcases.revision+1
 WHERE profile_showcases.revision=$7 RETURNING revision`, me, v.Theme, v.Blocks, v.Cover, v.Avatar, v.Track, v.Revision).Scan(&v.Revision)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 409, "conflict", "Оформление изменилось. Обновите страницу")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, v)
}

type showcaseView struct {
	Settings  showcaseSettings `json:"settings"`
	CoverURL  string           `json:"cover_url,omitempty"`
	AvatarURL string           `json:"avatar_url,omitempty"`
	Music     *store.Track     `json:"music,omitempty"`
	Years     int              `json:"years"`
	Badges    []string         `json:"badges,omitempty"`
	Common    []string         `json:"common,omitempty"`
	Preview   *profileView     `json:"preview,omitempty"`
	Sections  []string         `json:"sections,omitempty"`
}

func memberYears(start, now time.Time) int {
	start, now = start.UTC(), now.UTC()
	years := now.Year() - start.Year()
	if start.AddDate(years, 0, 0).After(now) {
		years--
	}
	return max(years, 0)
}

func commonInterests(mine, other string) []string {
	split := func(v string) []string {
		return strings.FieldsFunc(v, func(r rune) bool { return strings.ContainsRune(",;\n", r) })
	}
	normalized := func(v string) string { return strings.ToLower(strings.TrimSpace(v)) }
	have := map[string]bool{}
	for _, s := range split(mine) {
		if k := normalized(s); k != "" {
			have[k] = true
		}
	}
	var out []string
	for _, s := range split(other) {
		if k := normalized(s); have[k] {
			out = append(out, strings.TrimSpace(s))
			delete(have, k)
			if len(out) == 10 {
				break
			}
		}
	}
	return out
}

func (s *Server) handleProfileShowcase(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	u, rel, ok := s.targetUser(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	me := userIDFrom(ctx)
	self := me == u.ID
	mode := r.URL.Query().Get("preview")
	var out showcaseView
	if mode != "" {
		if !self || mode != "guest" && mode != "friend" {
			writeError(w, 400, "invalid_preview", "Предпросмотр доступен только для своей страницы")
			return
		}
		self = false
		rel = store.Relationship{IFollow: mode == "friend", FollowsMe: mode == "friend"}
		view := toProfile(u, false, rel)
		view.Presence = s.presence(u.ID, u.LastSeenAt, u.OnlineVisibility, false, rel)
		out.Preview = &view
	}
	if !canSee(u.ProfileVisibility, self, rel) {
		if out.Preview != nil {
			writeJSON(w, 200, out)
			return
		}
		writeError(w, 403, "private", "Профиль закрыт")
		return
	}
	v := &out.Settings
	var coverFile, avatarFile string
	err := s.store.Pool().QueryRow(ctx, `SELECT d.theme,d.blocks,d.revision,coalesce(t.id::text,''),
 coalesce(c.id::text,''),coalesce(c.mp4,''),coalesce(a.id::text,''),coalesce(a.mp4,'')
 FROM profile_showcases d
 LEFT JOIN tracks t ON t.id=d.track AND t.removed_at IS NULL
 LEFT JOIN videos c ON c.id=d.cover_video AND c.owner_id=d.user_id AND c.audience='everyone' AND c.status='ready'
 AND c.mp4 IS NOT NULL AND video_visible_to($2,c.id) AND NOT EXISTS(SELECT 1 FROM stories st WHERE st.video_id=c.id)
 LEFT JOIN videos a ON a.id=d.avatar_video AND a.owner_id=d.user_id AND a.audience='everyone' AND a.status='ready'
 AND a.mp4 IS NOT NULL AND video_visible_to($2,a.id) AND NOT EXISTS(SELECT 1 FROM stories st WHERE st.video_id=a.id)
 WHERE d.user_id=$1`, u.ID, me).Scan(&v.Theme, &v.Blocks, &v.Revision, &v.Track, &v.Cover, &coverFile, &v.Avatar, &avatarFile)
	if errors.Is(err, pgx.ErrNoRows) {
		*v = showcaseSettings{Theme: "default", Blocks: showcaseBlocks}
	} else if err != nil {
		s.internalError(w, r, err)
		return
	}
	if !self {
		v.Revision = 0
	}
	if v.Cover != "" {
		out.CoverURL = store.VideoURL(v.Cover, coverFile+".mp4")
	}
	if v.Avatar != "" || out.Preview != nil {
		plus, err := s.store.HasPlus(ctx, u.ID)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if out.Preview != nil {
			out.Preview.Plus = plus
		}
		if !plus {
			v.Avatar = ""
		}
		if v.Avatar != "" {
			out.AvatarURL = store.VideoURL(v.Avatar, avatarFile+".mp4")
		}
	}
	if v.Track != "" {
		track, err := s.store.Track(ctx, me, v.Track)
		if err != nil && !errors.Is(err, store.ErrNotFound) {
			s.internalError(w, r, err)
			return
		}
		if track != nil && !track.Removed {
			out.Music = track
		} else {
			v.Track = ""
		}
	}
	if slices.Contains(v.Blocks, "badges") {
		out.Years = memberYears(u.CreatedAt, time.Now())
		var n int
		err := s.store.Pool().QueryRow(ctx, `SELECT count(*) FROM (SELECT 1 FROM posts WHERE author_id=$1 AND community_id IS NULL
  AND audience='everyone' AND deleted_at IS NULL AND hidden_at IS NULL LIMIT 100) p`, u.ID).Scan(&n)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if u.AvatarID != nil {
			out.Badges = append(out.Badges, "portrait")
		}
		for _, b := range []struct {
			n   int
			key string
		}{{1, "first"}, {10, "author"}, {100, "columnist"}} {
			if n >= b.n {
				out.Badges = append(out.Badges, b.key)
			}
		}
	}
	if out.Preview != nil || (!self && slices.Contains(v.Blocks, "interests")) {
		rows, err := s.store.Pool().Query(ctx, `SELECT section,visibility,coalesce(fields->>'interests',''),
  coalesce((SELECT fields->>'interests' FROM user_profile_sections WHERE user_id=$2 AND section='interests'),'')
  FROM user_profile_sections WHERE user_id=$1 AND ($3 OR section='interests') ORDER BY section`, u.ID, me, out.Preview != nil)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		defer rows.Close()
		for rows.Next() {
			var key, visibility, theirs, mine string
			if err = rows.Scan(&key, &visibility, &theirs, &mine); err != nil {
				s.internalError(w, r, err)
				return
			}
			if !canSee(visibility, false, rel) {
				continue
			}
			if out.Preview != nil {
				out.Sections = append(out.Sections, key)
			} else if key == "interests" {
				out.Common = commonInterests(mine, theirs)
			}
		}
		if rows.Err() != nil {
			s.internalError(w, r, rows.Err())
			return
		}
	}
	writeJSON(w, 200, out)
}

func (s *Server) handleProfileQR(w http.ResponseWriter, r *http.Request) {
	u, err := s.store.UserByID(r.Context(), userIDFrom(r.Context()))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	target := strings.TrimRight(s.publicURL(r.Context()), "/") + "/u/" + u.Username
	code, err := qr.Encode([]byte(target), qr.M)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "image/svg+xml")
	w.Header().Set("Content-Disposition", contentDisposition("socialnet-"+u.Username+".svg"))
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")
	_, _ = w.Write([]byte(code.SVG("#172944", "#ffffff")))
}
