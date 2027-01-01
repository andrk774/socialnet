package httpapi

import (
	"encoding/csv"
	"errors"
	"net/http"
	"socialnet/internal/store"
	"strconv"
	"strings"
	"time"
)

func (s *Server) handlePostView(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	me := userIDFrom(r.Context())
	p, err := s.store.PostForViewer(r.Context(), me, id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, 404, "not_found", "post not found")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if p.Author.ID != me {
		// A view is still unique for creator analytics, but its first occurrence
		// after the viewer's reset can inform the new recommendations.
		_, err = s.store.Pool().Exec(r.Context(), `INSERT INTO post_views(post_id,user_id) VALUES($1,$2)
 ON CONFLICT(post_id,user_id) DO UPDATE SET viewed_at=EXCLUDED.viewed_at
 WHERE post_views.viewed_at < (SELECT recommendation_reset_at FROM feed_preferences WHERE user_id=$2)`, id, me)
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(204)
}

type authorPost struct {
	VideoIDs  []string  `json:"video_ids"`
	ID        int64     `json:"id"`
	Text      string    `json:"text"`
	CreatedAt time.Time `json:"created_at"`
	Views     int64     `json:"views"`
	Reactions int64     `json:"reactions"`
	Comments  int64     `json:"comments"`
	Saves     int64     `json:"saves"`
}
type authorVideo struct {
	ID        string  `json:"id"`
	Title     string  `json:"title"`
	Status    string  `json:"status"`
	Views     int64   `json:"views"`
	Watched   float64 `json:"watched_seconds"`
	Reached25 int64   `json:"reached_25"`
	Reached50 int64   `json:"reached_50"`
	Reached90 int64   `json:"reached_90"`
}

func (s *Server) handleAuthorStudio(w http.ResponseWriter, r *http.Request) {
	me := userIDFrom(r.Context())
	ctx := r.Context()
	pool := s.store.Pool()
	community := int64(0)
	if raw := r.URL.Query().Get("community_id"); raw != "" {
		id, e := strconv.ParseInt(raw, 10, 64)
		if e != nil || id <= 0 {
			writeError(w, 422, "invalid_community", "invalid community")
			return
		}
		role, e := s.store.CommunityRole(ctx, id, me)
		if e != nil {
			s.internalError(w, r, e)
			return
		}
		if !store.RoleAtLeast(role, "editor") {
			writeError(w, 403, "forbidden", "editor required")
			return
		}
		community = id
	}
	rows, err := pool.Query(ctx, `SELECT p.id,p.text,p.created_at,p.likes_count,p.comments_count,(SELECT count(*) FROM post_views WHERE post_id=p.id),
 (SELECT count(*) FROM bookmarks WHERE kind='post' AND target=p.id::text),
 ARRAY(SELECT pv.video_id::text FROM post_videos pv JOIN videos v ON v.id=pv.video_id
       WHERE pv.post_id=p.id AND v.owner_id=$1 AND v.status='ready' ORDER BY pv.position)
 FROM posts p WHERE p.deleted_at IS NULL AND
 (($2::bigint=0 AND p.author_id=$1 AND p.community_id IS NULL) OR ($2>0 AND p.community_id=$2)) ORDER BY p.id DESC LIMIT 500`, me, community)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	posts := []authorPost{}
	for rows.Next() {
		var p authorPost
		if err = rows.Scan(&p.ID, &p.Text, &p.CreatedAt, &p.Reactions, &p.Comments, &p.Views, &p.Saves, &p.VideoIDs); err != nil {
			break
		}
		posts = append(posts, p)
	}
	rows.Close()
	if err == nil {
		err = rows.Err()
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if r.URL.Query().Get("format") == "csv" {
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		w.Header().Set("Content-Disposition", `attachment; filename="author-posts.csv"`)
		out := csv.NewWriter(w)
		_ = out.Write([]string{"id", "text", "created_at", "unique_views", "reactions", "comments", "saves"})
		for _, p := range posts {
			text := p.Text
			if strings.ContainsAny(strings.TrimLeft(text, " \t\r\n")[:min(1, len(strings.TrimLeft(text, " \t\r\n")))], "=+-@") {
				text = "'" + text
			}
			_ = out.Write([]string{strconv.FormatInt(p.ID, 10), text, p.CreatedAt.Format(time.RFC3339), strconv.FormatInt(p.Views, 10), strconv.FormatInt(p.Reactions, 10), strconv.FormatInt(p.Comments, 10), strconv.FormatInt(p.Saves, 10)})
		}
		out.Flush()
		return
	}
	rows, err = pool.Query(ctx, `SELECT v.id::text,v.title,v.status,(SELECT count(*) FROM video_views WHERE video_id=v.id),COALESCE(sum(p.watched_sec),0),
 count(*) FILTER(WHERE v.duration_sec>0 AND p.max_position>=v.duration_sec*0.25),count(*) FILTER(WHERE v.duration_sec>0 AND p.max_position>=v.duration_sec*0.5),count(*) FILTER(WHERE v.duration_sec>0 AND p.max_position>=v.duration_sec*0.9)
 FROM videos v LEFT JOIN video_progress p ON p.video_id=v.id WHERE v.owner_id=$1 GROUP BY v.id ORDER BY v.created_at DESC LIMIT 500`, me)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	videos := []authorVideo{}
	for rows.Next() {
		var v authorVideo
		if err = rows.Scan(&v.ID, &v.Title, &v.Status, &v.Views, &v.Watched, &v.Reached25, &v.Reached50, &v.Reached90); err != nil {
			break
		}
		videos = append(videos, v)
	}
	rows.Close()
	if err == nil {
		err = rows.Err()
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	var followers int64
	if community == 0 {
		err = pool.QueryRow(ctx, `SELECT count(*) FROM follows WHERE followee_id=$1`, me).Scan(&followers)
	} else {
		err = pool.QueryRow(ctx, `SELECT count(*) FROM community_members WHERE community_id=$1`, community).Scan(&followers)
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"posts": posts, "videos": videos, "followers": followers, "community_id": community})
}
