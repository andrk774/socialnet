package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type mapSettings struct {
	OSM       bool   `json:"osm_enabled"`
	TwoGIS    bool   `json:"twogis_enabled"`
	Key       string `json:"twogis_key"`
	Yandex    bool   `json:"yandex_enabled"`
	YandexKey string `json:"yandex_key"`
	Default   string `json:"default_provider"`
}

func (s *Server) readMapSettings(ctx context.Context) (mapSettings, error) {
	v := mapSettings{OSM: s.cfg.TileURL != "", TwoGIS: s.cfg.TwoGISKey != "", Key: s.cfg.TwoGISKey, Default: "osm"}
	var raw []byte
	err := s.store.Pool().QueryRow(ctx, "SELECT settings FROM map_settings WHERE id=true").Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return v, nil
	}
	if err != nil {
		return v, err
	}
	err = json.Unmarshal(raw, &v)
	return v, err
}

func (s *Server) validateMapSettings(v *mapSettings) bool {
	v.Key = strings.TrimSpace(v.Key)
	v.YandexKey = strings.TrimSpace(v.YandexKey)
	if len(v.YandexKey) > 2048 || strings.ContainsAny(v.YandexKey, "\r\n") || v.Yandex && v.YandexKey == "" {
		return false
	}
	if len(v.Key) > 2048 || strings.ContainsAny(v.Key, "\r\n") {
		return false
	}
	if v.OSM && s.cfg.TileURL == "" {
		return false
	}
	if v.TwoGIS && v.Key == "" {
		return false
	}
	return (v.Default == "osm" && v.OSM) || (v.Default == "2gis" && v.TwoGIS) || (v.Default == "yandex" && v.Yandex) || (!v.OSM && !v.TwoGIS && !v.Yandex && v.Default == "osm")
}

func (s *Server) handleMapSettings(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method == "GET" {
		v, err := s.readMapSettings(r.Context())
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, v)
		return
	}
	var v mapSettings
	if !decodeJSON(w, r, &v) {
		return
	}
	if !s.validateMapSettings(&v) {
		writeError(w, 422, "validation", "Проверьте ключ, включённые карты и провайдера по умолчанию. Для OSM требуется TILE_URL.")
		return
	}
	if strings.HasSuffix(r.URL.Path, "/check") {
		result := map[string]string{}
		if v.OSM {
			result["osm"] = s.checkMapTile(r.Context(), s.cfg.TileURL)
		}
		if v.TwoGIS {
			result["2gis"] = s.checkMapTile(r.Context(), twoGISTiles(v.Key))
		}
		if v.Yandex {
			result["yandex"] = s.checkMapTile(r.Context(), yandexTiles(v.YandexKey))
		}
		writeJSON(w, 200, result)
		return
	}
	raw, err := json.Marshal(v)
	if err == nil {
		_, err = s.store.Pool().Exec(r.Context(), "INSERT INTO map_settings(id,settings) VALUES(true,$1) ON CONFLICT(id) DO UPDATE SET settings=excluded.settings", raw)
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, v)
}

// Only server-configured OSM and fixed provider hosts are requested. Never return URLs or keys in errors.
func (s *Server) checkMapTile(ctx context.Context, template string) string {
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	u := strings.NewReplacer("{z}", "0", "{x}", "0", "{y}", "0").Replace(template)
	req, err := http.NewRequestWithContext(ctx, "GET", u, nil)
	if err != nil {
		return "Некорректная конфигурация"
	}
	req.Header.Set("User-Agent", s.tileUserAgent())
	client := &http.Client{Timeout: 8 * time.Second, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := client.Do(req)
	if err != nil {
		return "Не удалось подключиться к серверу карт"
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != 200 {
		return "Сервер отклонил запрос: проверьте ключ, ограничения домена и квоту"
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, tileMaxBytes+1))
	if err != nil || len(data) > tileMaxBytes || tileKind(data) == "" {
		return "Вместо изображения получен некорректный ответ"
	}
	return "Получено изображение карты. Проверьте также отображение в браузере."
}
