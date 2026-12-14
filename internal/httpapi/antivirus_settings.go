package httpapi

import (
	"errors"
	"net/http"
	"socialnet/internal/antivirus"
)

func (s *Server) antivirusSettings(w http.ResponseWriter, r *http.Request) {
	cfg := s.cfg
	p := antivirus.NewPolicy(cfg.MediaDir, cfg.Identity.Mode == "ecosystem" || cfg.Identity.Mango.Enabled)
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != http.MethodGet {
		var input antivirus.Selection
		if !decodeJSON(w, r, &input) {
			return
		}
		if err := p.Apply(r.Context(), input, r.Method == http.MethodPut); err != nil {
			code, message := 503, "Не удалось проверить файл через ClamAV. Настройки не изменены."
			switch {
			case errors.Is(err, antivirus.ErrSettings):
				code, message = 422, antivirus.ErrSettings.Error()
			case errors.Is(err, antivirus.ErrShared):
				code, message = 403, antivirus.ErrShared.Error()
			case errors.Is(err, antivirus.ErrUnavailable):
			default:
				code, message = 500, "Не удалось сохранить настройки антивируса."
			}
			writeError(w, code, "antivirus_settings", message)
			return
		}
	}
	writeJSON(w, 200, p.Info())
}
