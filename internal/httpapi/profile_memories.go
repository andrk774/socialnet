package httpapi

import (
	"net/http"
	"time"

	"socialnet/internal/store"
)

type profileMemory struct {
	ID        int64     `json:"id"`
	CreatedAt time.Time `json:"created_at"`
	Text      string    `json:"text"`
	Photo     *string   `json:"photo,omitempty"`
	Video     string    `json:"video,omitempty"`
	Poster    string    `json:"poster,omitempty"`
}

// The archive always belongs to the authenticated author. No historical visibility
// grant is added for other users and existing media URLs retain their own ACLs.
func (s *Server) handleMemories(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	day := r.URL.Query().Get("day")
	if day != "" {
		if _, err := time.Parse("2006-01-02", "2000-"+day); err != nil {
			writeError(w, 422, "invalid_date", "Выберите день и месяц")
			return
		}
	}
	var query string
	switch r.URL.Query().Get("kind") {
	case "stories":
		query = `SELECT st.id,st.created_at,st.caption,st.media_id::text,v.id::text,v.mp4
  FROM stories st LEFT JOIN videos v ON v.id=st.video_id
  WHERE st.author_id=$1 AND st.id<$2 AND st.expires_at<=now()
  AND (st.media_id IS NOT NULL OR (v.owner_id=$1 AND v.status='ready' AND video_visible_to($1,v.id)))
  AND ($3='' OR (to_char(st.created_at AT TIME ZONE 'UTC','MM-DD')=$3
    AND st.created_at<date_trunc('year',now(),'UTC')))
  ORDER BY st.id DESC LIMIT $4`
	case "posts":
		query = `SELECT p.id,p.created_at,p.text,
  (SELECT media_id::text FROM post_media WHERE post_id=p.id ORDER BY position LIMIT 1),NULL::text,NULL::text
  FROM posts p WHERE p.author_id=$1 AND p.id<$2 AND p.community_id IS NULL
  AND p.hidden_at IS NULL AND p.deleted_at IS NULL
  AND ($3='' OR (to_char(p.created_at AT TIME ZONE 'UTC','MM-DD')=$3
    AND p.created_at<date_trunc('year',now(),'UTC')))
  ORDER BY p.id DESC LIMIT $4`
	default:
		writeError(w, 422, "invalid_kind", "Выберите записи или истории")
		return
	}
	page := pageParams(r)
	rows, err := s.store.Pool().Query(r.Context(), query, userIDFrom(r.Context()), page.Before, day, page.Limit)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer rows.Close()
	var items []profileMemory
	for rows.Next() {
		var m profileMemory
		var photo, video, mp4 *string
		if err = rows.Scan(&m.ID, &m.CreatedAt, &m.Text, &photo, &video, &mp4); err != nil {
			s.internalError(w, r, err)
			return
		}
		m.Photo = store.MediaURL(photo, "full")
		if video != nil {
			m.Poster = store.VideoURL(*video, "poster.jpg")
			if mp4 != nil {
				m.Video = store.VideoURL(*video, *mp4+".mp4")
			} else {
				m.Video = store.VideoURL(*video, "master.m3u8")
			}
		}
		items = append(items, m)
	}
	if rows.Err() != nil {
		s.internalError(w, r, rows.Err())
		return
	}
	writeJSON(w, 200, list(items, page.Limit, func(m profileMemory) int64 { return m.ID }))
}

func (s *Server) handleLoginHistory(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	s.handleSecurityEvents(w, r)
}
