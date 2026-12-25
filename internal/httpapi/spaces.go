package httpapi

import (
	"encoding/json"
	"errors"
	"github.com/jackc/pgx/v5/pgconn"
	"io"
	"net/http"
	"strings"
)

// Spaces uses the authenticated app session. Bot and third-party tokens cannot
// mint voice sessions or join private rooms on behalf of a user.
func (s *Server) handleSpaces(w http.ResponseWriter, r *http.Request) {
	v := viewerFrom(r.Context())
	w.Header().Set("Cache-Control", "no-store")
	if v.API || v.SID == "" || v.Bot != 0 {
		writeError(w, 403, "forbidden", "Войдите в SocialNet")
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 64<<10))
	var req struct {
		Op string `json:"op"`
	}
	if err != nil || json.Unmarshal(data, &req) != nil || len(req.Op) == 0 {
		writeError(w, 400, "invalid", "Проверьте параметры")
		return
	}
	var out string
	err = s.store.Pool().QueryRow(r.Context(), "SELECT hub_run($1::bigint,$2::jsonb)::text", v.ID, string(data)).Scan(&out)
	if err != nil {
		var e *pgconn.PgError
		if errors.As(err, &e) {
			switch {
			case e.Code == "P7001":
				writeError(w, 403, "space_access", e.Message)
				return
			case e.Code == "23505":
				writeError(w, 409, "name_taken", "Такое название уже занято")
				return
			case strings.HasPrefix(e.Code, "22") || strings.HasPrefix(e.Code, "23"):
				writeError(w, 400, "invalid", "Проверьте введённые данные")
				return
			}
		}
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, json.RawMessage(out))
}
