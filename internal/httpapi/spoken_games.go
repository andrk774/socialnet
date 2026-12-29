package httpapi

import (
	"net/http"
	"strings"

	"socialnet/internal/store"
)

func (s *Server) spokenUploads(w http.ResponseWriter, r *http.Request) {
	s.discoveryJSON(w, r, `SELECT jsonb_build_object('items',COALESCE(jsonb_agg(x),'[]')) FROM (SELECT id,title,duration_sec FROM tracks WHERE uploader_id=$1 AND removed_at IS NULL ORDER BY created_at DESC LIMIT 500)x`, userIDFrom(r.Context()))
}

func (s *Server) spokenList(w http.ResponseWriter, r *http.Request) {
	s.discoveryJSON(w, r, `SELECT jsonb_build_object('items',COALESCE(jsonb_agg(x),'[]')) FROM (
 SELECT s.*,u.first_name AS author,EXISTS(SELECT 1 FROM spoken_subscriptions WHERE user_id=$1 AND series_id=s.id) AS subscribed,
 (SELECT count(*) FROM spoken_episodes e JOIN tracks t ON t.id=e.track_id WHERE e.series_id=s.id AND t.removed_at IS NULL) AS episodes
 FROM spoken_series s JOIN users u ON u.id=s.owner_id WHERE u.deleted_at IS NULL AND u.banned_at IS NULL AND (s.published OR s.owner_id=$1)
 AND ($2='' OR strpos(lower(s.title||' '||s.description),lower($2))>0) AND ($3='' OR s.kind=$3)
 AND ($4=false OR EXISTS(SELECT 1 FROM spoken_subscriptions WHERE user_id=$1 AND series_id=s.id))
 ORDER BY s.id DESC LIMIT 100) x`, userIDFrom(r.Context()), r.URL.Query().Get("q"), r.URL.Query().Get("kind"), r.URL.Query().Get("subscribed") == "true")
}
func (s *Server) spokenSave(w http.ResponseWriter, r *http.Request) {
	var v struct {
		Title       string `json:"title"`
		Description string `json:"description"`
		Kind        string `json:"kind"`
		Category    string `json:"category"`
		Published   bool   `json:"published"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	if !validText(v.Title, 1, 160) || !validText(v.Description, 0, 2000) || !validText(v.Category, 1, 60) || (v.Kind != "podcast" && v.Kind != "audiobook") {
		writeError(w, 422, "validation", "Проверьте название, описание и категорию")
		return
	}
	if r.Method == "POST" {
		var id int64
		err := s.store.Pool().QueryRow(r.Context(), `INSERT INTO spoken_series(owner_id,title,description,kind,category,published) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`, userIDFrom(r.Context()), v.Title, v.Description, v.Kind, v.Category, v.Published).Scan(&id)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 201, map[string]any{"id": id})
		return
	}
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	tag, err := s.store.Pool().Exec(r.Context(), `UPDATE spoken_series SET title=$3,description=$4,kind=$5,category=$6,published=$7 WHERE id=$1 AND owner_id=$2`, id, userIDFrom(r.Context()), v.Title, v.Description, v.Kind, v.Category, v.Published)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 404, "not_found", "Серия недоступна")
		return
	}
	w.WriteHeader(204)
}
func (s *Server) spokenDetail(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	s.discoveryJSON(w, r, `SELECT to_jsonb(s)||jsonb_build_object('episodes',COALESCE((SELECT jsonb_agg(x ORDER BY x.position) FROM (
 SELECT e.*,t.duration_sec,COALESCE(p.seconds,0) AS seconds FROM spoken_episodes e JOIN tracks t ON t.id=e.track_id
 LEFT JOIN spoken_progress p ON p.episode_id=e.id AND p.user_id=$1 WHERE e.series_id=s.id AND t.removed_at IS NULL) x),'[]'))
 FROM spoken_series s JOIN users u ON u.id=s.owner_id WHERE s.id=$2 AND (s.published OR s.owner_id=$1) AND u.deleted_at IS NULL AND u.banned_at IS NULL`, userIDFrom(r.Context()), id)
}
func (s *Server) spokenEpisode(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var v struct {
		TrackID  string `json:"track_id"`
		Title    string `json:"title"`
		Position int    `json:"position"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	if !validText(v.Title, 1, 200) || v.Position < 1 || v.Position > 10000 || len(v.TrackID) != 36 {
		writeError(w, 422, "validation", "Выберите свой аудиофайл и номер эпизода")
		return
	}
	// Compare UUID as text to reject malformed external identifiers without SQL errors.
	tag, err := s.store.Pool().Exec(r.Context(), `INSERT INTO spoken_episodes(series_id,track_id,title,position)
 SELECT s.id,t.id,$4,$5 FROM spoken_series s JOIN tracks t ON t.id::text=$3 AND t.uploader_id=$2 AND t.removed_at IS NULL
 WHERE s.id=$1 AND s.owner_id=$2 ON CONFLICT DO NOTHING`, id, userIDFrom(r.Context()), v.TrackID, v.Title, v.Position)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 409, "episode", "Файл недоступен, либо номер или файл уже добавлены")
		return
	}
	w.WriteHeader(201)
}
func (s *Server) spokenSubscribe(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var v struct {
		Enabled bool `json:"enabled"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	if !v.Enabled {
		_, err := s.store.Pool().Exec(r.Context(), `DELETE FROM spoken_subscriptions WHERE user_id=$1 AND series_id=$2`, userIDFrom(r.Context()), id)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		w.WriteHeader(204)
		return
	}
	tag, err := s.store.Pool().Exec(r.Context(), `INSERT INTO spoken_subscriptions(user_id,series_id) SELECT $1,s.id FROM spoken_series s JOIN users u ON u.id=s.owner_id WHERE s.id=$2 AND s.published AND u.deleted_at IS NULL AND u.banned_at IS NULL ON CONFLICT DO NOTHING`, userIDFrom(r.Context()), id)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	_ = tag
	w.WriteHeader(204)
}
func (s *Server) spokenProgress(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var v struct {
		Seconds int `json:"seconds"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	if v.Seconds < 0 {
		writeError(w, 422, "seconds", "Некорректная позиция")
		return
	}
	tag, err := s.store.Pool().Exec(r.Context(), `INSERT INTO spoken_progress(user_id,episode_id,seconds)
 SELECT $1,e.id,LEAST($3,t.duration_sec) FROM spoken_episodes e JOIN spoken_series s ON s.id=e.series_id JOIN tracks t ON t.id=e.track_id JOIN users u ON u.id=s.owner_id
 WHERE e.id=$2 AND (s.published OR s.owner_id=$1) AND t.removed_at IS NULL AND u.deleted_at IS NULL AND u.banned_at IS NULL
 ON CONFLICT(user_id,episode_id) DO UPDATE SET seconds=EXCLUDED.seconds,updated_at=now()`, userIDFrom(r.Context()), id, v.Seconds)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 404, "episode", "Эпизод недоступен")
		return
	}
	w.WriteHeader(204)
}
func (s *Server) gameList(w http.ResponseWriter, r *http.Request) {
	s.discoveryJSON(w, r, `SELECT jsonb_build_object('items',COALESCE(jsonb_agg(x),'[]')) FROM (
 SELECT a.id,a.name,a.owner_id,l.description,l.category,COALESCE(g.score,0) AS my_score,
 (SELECT count(*) FROM game_scores WHERE app_id=a.id) AS players,
 (SELECT count(*) FROM game_achievements WHERE app_id=a.id) AS achievements
 FROM oauth_apps a JOIN app_listings l ON l.app_id=a.id JOIN users u ON u.id=a.owner_id LEFT JOIN game_scores g ON g.app_id=a.id AND g.user_id=$1
 WHERE l.kind='game' AND l.published AND u.deleted_at IS NULL AND u.banned_at IS NULL ORDER BY a.id DESC LIMIT 100) x`, userIDFrom(r.Context()))
}
func (s *Server) gameRanking(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	s.discoveryJSON(w, r, `SELECT jsonb_build_object('id',a.id,'name',a.name,'owner_id',a.owner_id,
 'scores',COALESCE((SELECT jsonb_agg(x) FROM (SELECT u.username,u.first_name,g.score FROM game_scores g JOIN users u ON u.id=g.user_id WHERE g.app_id=a.id AND NOT `+store.KnownMinorSQL+` AND u.deleted_at IS NULL AND u.banned_at IS NULL ORDER BY g.score DESC,g.updated_at,u.id LIMIT 50)x),'[]'),
 'achievements',COALESCE((SELECT jsonb_agg(to_jsonb(t)||jsonb_build_object('unlocked',COALESCE((SELECT score FROM game_scores WHERE app_id=a.id AND user_id=$1),0)>=t.threshold)) FROM game_achievements t WHERE t.app_id=a.id),'[]'))
 FROM oauth_apps a JOIN app_listings l ON l.app_id=a.id JOIN users owner ON owner.id=a.owner_id WHERE a.id=$2 AND l.kind='game' AND l.published AND owner.deleted_at IS NULL AND owner.banned_at IS NULL`, userIDFrom(r.Context()), id)
}
func (s *Server) gameAchievement(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var v struct {
		Title     string `json:"title"`
		Threshold int64  `json:"threshold"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	if !validText(v.Title, 1, 100) || v.Threshold < 1 || v.Threshold > 1000000000 {
		writeError(w, 422, "validation", "Укажите название и порог достижения")
		return
	}
	tag, err := s.store.Pool().Exec(r.Context(), `INSERT INTO game_achievements(app_id,title,threshold) SELECT a.id,$3,$4 FROM oauth_apps a JOIN app_listings l ON l.app_id=a.id WHERE a.id=$1 AND a.owner_id=$2 AND l.kind='game'`, id, userIDFrom(r.Context()), strings.TrimSpace(v.Title), v.Threshold)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 403, "owner", "Только разработчик игры может создавать достижения")
		return
	}
	w.WriteHeader(201)
}
func (s *Server) gameScore(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var v struct {
		UserID int64 `json:"user_id"`
		Score  int64 `json:"score"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	if v.UserID <= 0 || v.Score < 0 || v.Score > 1000000000 {
		writeError(w, 422, "validation", "Некорректный результат")
		return
	}
	// The player cannot mint their own score. Only the authenticated game's owner may attest results.
	tag, err := s.store.Pool().Exec(r.Context(), `INSERT INTO game_scores(app_id,user_id,score)
 SELECT a.id,u.id,$4 FROM oauth_apps a JOIN app_listings l ON l.app_id=a.id JOIN users u ON u.id=$3 AND u.deleted_at IS NULL AND u.banned_at IS NULL
 WHERE a.id=$1 AND a.owner_id=$2 AND l.kind='game' AND l.published
 ON CONFLICT(app_id,user_id) DO UPDATE SET score=GREATEST(game_scores.score,EXCLUDED.score),updated_at=now()`, id, userIDFrom(r.Context()), v.UserID, v.Score)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 403, "owner", "Результаты подтверждает разработчик опубликованной игры")
		return
	}
	w.WriteHeader(204)
}
