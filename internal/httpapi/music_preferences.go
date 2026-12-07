package httpapi

import (
	"github.com/go-chi/chi/v5"
	"net/http"
	"slices"
	"strings"
	"unicode/utf8"
)

func (s *Server) handleArtistSubscription(w http.ResponseWriter, r *http.Request) {
	name := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("name")))
	if name == "" || utf8.RuneCountInString(name) > 256 {
		writeError(w, 422, "validation", "Укажите исполнителя")
		return
	}
	me := userIDFrom(r.Context())
	pool := s.store.Pool()
	ctx := r.Context()
	if r.Method == http.MethodGet {
		var follows bool
		err := pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM music_artist_subscriptions WHERE user_id=$1 AND artist=$2)`, me, name).Scan(&follows)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]bool{"subscribed": follows})
		return
	}
	if r.Method == http.MethodDelete {
		_, err := pool.Exec(ctx, `DELETE FROM music_artist_subscriptions WHERE user_id=$1 AND artist=$2`, me, name)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		w.WriteHeader(204)
		return
	}
	tag, err := pool.Exec(ctx, `INSERT INTO music_artist_subscriptions(user_id,artist) SELECT $1,$2 WHERE EXISTS(SELECT 1 FROM tracks WHERE removed_at IS NULL AND lower(btrim(artist))=$2) ON CONFLICT(user_id,artist) DO UPDATE SET artist=EXCLUDED.artist`, me, name)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 404, "not_found", "Исполнитель недоступен")
		return
	}
	w.WriteHeader(204)
}
func (s *Server) handleMusicPreferences(w http.ResponseWriter, r *http.Request) {
	me := userIDFrom(r.Context())
	rows, err := s.store.Pool().Query(r.Context(), `SELECT track_id::text,genre,hidden FROM music_track_preferences WHERE user_id=$1`, me)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	genres := map[string]string{}
	hidden := []string{}
	for rows.Next() {
		var id, genre string
		var hide bool
		if err = rows.Scan(&id, &genre, &hide); err != nil {
			break
		}
		if genre != "" {
			genres[id] = genre
		}
		if hide {
			hidden = append(hidden, id)
		}
	}
	rows.Close()
	if err == nil {
		err = rows.Err()
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	recent, err := s.store.MusicRecent(r.Context(), me)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	subscriptions := []string{}
	rows, err = s.store.Pool().Query(r.Context(), `SELECT artist FROM music_artist_subscriptions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 500`, me)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer rows.Close()
	for rows.Next() {
		var artist string
		if err = rows.Scan(&artist); err != nil {
			s.internalError(w, r, err)
			return
		}
		subscriptions = append(subscriptions, artist)
	}
	if err = rows.Err(); err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"genres": genres, "hidden": hidden, "recent": recent, "subscriptions": subscriptions})
}
func (s *Server) handleMusicPreference(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if !validUUID(id) {
		writeError(w, 422, "validation", "Некорректный трек")
		return
	}
	var input struct {
		Genre  *string `json:"genre"`
		Hidden *bool   `json:"hidden"`
	}
	if !decodeJSON(w, r, &input) {
		return
	}
	genres := []string{"", "Поп", "Рок", "Инди", "Хип-хоп", "Электроника", "Джаз", "Метал", "Фолк", "Другое"}
	if input.Genre != nil && !slices.Contains(genres, *input.Genre) {
		writeError(w, 422, "validation", "Неизвестный жанр")
		return
	}
	tag, err := s.store.Pool().Exec(r.Context(), `INSERT INTO music_track_preferences(user_id,track_id,genre,hidden) SELECT $1,id,coalesce($3::text,''),coalesce($4::boolean,false) FROM tracks WHERE id=$2 AND removed_at IS NULL
 ON CONFLICT(user_id,track_id) DO UPDATE SET genre=coalesce($3::text,music_track_preferences.genre),hidden=coalesce($4::boolean,music_track_preferences.hidden)`, userIDFrom(r.Context()), id, input.Genre, input.Hidden)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 404, "not_found", "Трек недоступен")
		return
	}
	w.WriteHeader(204)
}
