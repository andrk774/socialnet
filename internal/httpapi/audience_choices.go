package httpapi

import (
	"context"
	"net/http"
	"time"
)

func (s *Server) audienceChoice(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	v := viewerFrom(r.Context())
	if v.API {
		writeError(w, 403, "forbidden", "Только владелец аккаунта")
		return
	}
	var change struct {
		Enabled *bool `json:"enabled"`
	}
	if r.Method == http.MethodPut {
		if !decodeJSON(w, r, &change) {
			return
		}
		if change.Enabled == nil {
			writeError(w, 422, "missing_consent", "Укажите выбор")
			return
		}
		stmt := "DELETE FROM audience_choices WHERE user_id=$1"
		if *change.Enabled {
			stmt = "INSERT INTO audience_choices(user_id) SELECT id FROM users WHERE id=$1 AND deleted_at IS NULL ON CONFLICT DO NOTHING"
		}
		if _, err := s.store.Pool().Exec(r.Context(), stmt, v.ID); err != nil {
			s.internalError(w, r, err)
			return
		}
	}
	var enabled bool
	if err := s.store.Pool().QueryRow(r.Context(), "SELECT EXISTS(SELECT 1 FROM audience_choices WHERE user_id=$1)", v.ID).Scan(&enabled); err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]bool{"enabled": enabled})
}

func sourceChannel(channel string) string {
	switch channel {
	case "direct", "search", "social", "mail", "invite", "other":
		return channel
	}
	return "unknown"
}

// Keep a weekly snapshot for the dashboard. A completed week is immutable
// even if a member later leaves. No per-person records or mail are produced.
func (s *Server) RecordAudienceWeek(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	_, err := s.store.Pool().Exec(ctx, `WITH last AS (
 SELECT date_trunc('week', now() AT TIME ZONE 'UTC')::date-7 AS d
 ), due AS (SELECT d FROM last WHERE NOT EXISTS(SELECT 1 FROM audience_weeks WHERE monday=d))
 INSERT INTO audience_weeks(monday,active,joined,departed)
 SELECT d,(SELECT count(DISTINCT e.user_id) FROM product_events e JOIN users u ON u.id=e.user_id
 WHERE event='session' AND u.system_identity IS NULL AND u.bot_community_id IS NULL
 AND bucket >= (d::timestamp AT TIME ZONE 'UTC') AND bucket < ((d+7)::timestamp AT TIME ZONE 'UTC')),
 (SELECT count(*) FROM users WHERE system_identity IS NULL AND bot_community_id IS NULL AND created_at >= (d::timestamp AT TIME ZONE 'UTC') AND created_at < ((d+7)::timestamp AT TIME ZONE 'UTC')),
 (SELECT count(*) FROM users WHERE system_identity IS NULL AND bot_community_id IS NULL AND deleted_at >= (d::timestamp AT TIME ZONE 'UTC') AND deleted_at < ((d+7)::timestamp AT TIME ZONE 'UTC'))
 FROM due ON CONFLICT DO NOTHING`)
	return err
}
