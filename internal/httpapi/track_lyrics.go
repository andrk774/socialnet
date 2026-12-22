package httpapi

import (
	"errors"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"socialnet/internal/lyrics"
	"socialnet/internal/store"
)

func (s *Server) handleTrackLyrics(w http.ResponseWriter, r *http.Request) {
	t, ok := s.trackParam(w, r)
	if !ok {
		return
	}
	canEdit := t.UploaderID == userIDFrom(r.Context())
	var body string
	if r.Method == http.MethodPut {
		if !canEdit {
			writeError(w, 403, "forbidden", "Текст может изменить только автор загрузки")
			return
		}
		var req struct {
			Text string `json:"text"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		body = strings.TrimSpace(strings.ReplaceAll(req.Text, "\r\n", "\n"))
		if utf8.RuneCountInString(body) > 20000 || strings.ContainsRune(body, 0) {
			writeError(w, 422, "invalid_lyrics", "Текст должен быть не длиннее 20 000 символов и не содержать нулевых байтов")
			return
		}
		_, err := s.store.Pool().Exec(r.Context(), `INSERT INTO track_lyrics(track_id,body) VALUES($1,$2) ON CONFLICT(track_id) DO UPDATE SET body=EXCLUDED.body,updated_at=now()`, t.ID, body)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
	}
	s.readLyrics(w, r, t, canEdit, body)
}
func (s *Server) readLyrics(w http.ResponseWriter, r *http.Request, t *store.Track, canEdit bool, body string) {
	if r.Method == http.MethodGet || !canEdit {
		err := s.store.Pool().QueryRow(r.Context(), `SELECT body FROM track_lyrics WHERE track_id=$1`, t.ID).Scan(&body)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			s.internalError(w, r, err)
			return
		}
	}
	cues := lyrics.Cues(body, t.DurationSec)
	response := map[string]any{"text": body, "can_edit": canEdit}
	if (r.Method == http.MethodGet || !canEdit) && strings.TrimSpace(body) == "" && s.lyrics != nil {
		lookup := s.lyrics.Lookup
		if r.URL.Query().Get("retry") == "1" {
			lookup = s.lyrics.Retry
		}
		found := lookup(r.Context(), t.Title, t.Artist, t.DurationSec)
		response["text"] = found.Text
		cues = found.Cues
		response["lookup_status"] = found.Status
		response["source"] = found.Source
		response["source_url"] = found.SourceURL
	}
	if len(cues) > 0 {
		response["cues"] = cues
	}
	writeJSON(w, 200, response)
}
