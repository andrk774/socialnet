package httpapi

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"socialnet/internal/auth"
	"socialnet/internal/store"
)

type ideaTopic struct {
	ID      string `json:"id"`
	Title   string `json:"title"`
	pattern string
}

// Only these server-defined patterns can be passed to PostgreSQL.
// Boundaries match hashtags, video titles and ordinary words alike.
var ideaTopics = []ideaTopic{
	{"art", "Искусство", "art|arts|artist|artwork|painting|drawing|illustration|арт|искусств[а-яё]*|рисун[а-яё]*|рисова[а-яё]*|живопис[а-яё]*|иллюстраци[а-яё]*"},
	{"design", "Дизайн", "design|designer|ux|ui|branding|typography|дизайн[а-яё]*|типографик[а-яё]*|брендинг"},
	{"photo", "Фотография", "photos?|photography|photographer|portrait|camera|фото[а-яё]*|портрет[а-яё]*|съёмк[а-яё]*"},
	{"style", "Стиль", "style|fashion|outfits?|beauty|стил[а-яё]*|мод[аыуе]|модн[а-яё]*|одежд[а-яё]*|макияж[а-яё]*"},
	{"home", "Интерьер", "home|interiors?|decor|furniture|интерьер[а-яё]*|дом|дома|декор[а-яё]*|мебел[а-яё]*"},
	{"travel", "Путешествия", "travels?|travell?ing|trips?|tourism|journey|vacation|путешеств[а-яё]*|поездк[а-яё]*|отпуск[а-яё]*|туризм|поход[а-яё]*"},
	{"nature", "Природа", "nature|landscape[s]?|wildlife|mountains?|forest|ocean|природ[а-яё]*|пейзаж[а-яё]*|гор[аы]|лес[ау]?|море|океан[а-яё]*"},
	{"food", "Еда", "food|recipes?|cooking|baking|coffee|еда|еду|рецепт[а-яё]*|кулинари[а-яё]*|выпечк[а-яё]*|кофе"},
	{"sport", "Спорт", "sports?|fitness|running|workout|yoga|football|спорт[а-яё]*|тренировк[а-яё]*|фитнес|бег|йога|футбол[а-яё]*"},
	{"tech", "Технологии", "tech|technology|gadgets?|coding|robotics|ai|технологи[а-яё]*|гаджет[а-яё]*|программировани[а-яё]*|робот[а-яё]*|ии"},
	{"music", "Музыка", "music|songs?|guitar|concerts?|музык[а-яё]*|песн[а-яё]*|гитар[а-яё]*|концерт[а-яё]*"},
	{"diy", "Своими руками", "diy|handmade|crafts?|knitting|рукодели[а-яё]*|своими[ _]*руками|поделк[а-яё]*|вязани[а-яё]*"},
}

type ideaResult struct {
	Items  []store.Post `json:"items"`
	Next   string       `json:"next_cursor,omitempty"`
	Topics []ideaTopic  `json:"topics"`
}

type ideaCursor struct {
	Snapshot int64              `json:"t"`
	Position store.IdeaPosition `json:"c"`
}

func (s *Server) handleIdeas(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	viewer := userIDFrom(r.Context())
	params := r.URL.Query()
	mode, topic := params.Get("mode"), params.Get("topic")
	if mode == "" {
		mode = "day"
	}
	pattern := ""
	for _, item := range ideaTopics {
		if item.ID == topic {
			pattern = "(^|[^[:alnum:]])(" + item.pattern + ")([^[:alnum:]]|$)"
			break
		}
	}
	q := strings.TrimSpace(params.Get("q"))
	limit := 24
	if params.Has("limit") {
		limit, _ = strconv.Atoi(params.Get("limit"))
	}
	if (mode != "day" && mode != "personal" && mode != "trending") || (topic != "" && pattern == "") ||
		limit < 1 || limit > 50 || !utf8.ValidString(q) || utf8.RuneCountInString(q) > 64 || strings.IndexFunc(q, unicode.IsControl) >= 0 {
		writeError(w, 422, "invalid_ideas_filter", "Проверьте режим, тему, поиск и размер страницы.")
		return
	}
	q = strings.ToLower(q)

	// Domain-separated keys bind opaque cursors to one viewer and filter.
	// Mobile/web do not need to retain post IDs, searches or user preferences.
	mac := hmac.New(sha256.New, s.cfg.JWTSecret)
	mac.Write([]byte("socialnet/ideas/v1\x00" + strconv.FormatInt(viewer, 10) + "\x00" + mode + "\x00" + topic + "\x00" + q))
	box, err := auth.NewSecretBox(mac.Sum(nil))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	now := time.Now().UTC()
	state := ideaCursor{Snapshot: now.UnixMicro()}
	if raw := params.Get("before"); raw != "" {
		if len(raw) > 4096 || !readIdeaCursor(box, raw, &state, now) {
			writeError(w, 400, "invalid_cursor", "Обновите подборку и повторите запрос.")
			return
		}
	}
	filter := store.IdeaFilter{At: time.UnixMicro(state.Snapshot).UTC(), Mode: mode, Pattern: pattern, Search: q}
	posts, next, err := s.store.Ideas(r.Context(), viewer, filter, state.Position, limit)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	result := ideaResult{Items: posts, Topics: ideaTopics}
	if next.Before != 0 || len(next.Pending) > 0 {
		state.Position = next
		payload, err := json.Marshal(state)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		sealed, err := box.Seal(payload)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		result.Next = base64.RawURLEncoding.EncodeToString(sealed)
	}
	writeJSON(w, 200, result)
}

func readIdeaCursor(box *auth.SecretBox, raw string, state *ideaCursor, now time.Time) bool {
	encoded, err := base64.RawURLEncoding.Strict().DecodeString(raw)
	if err != nil {
		return false
	}
	data, err := box.Open(encoded)
	if err != nil || json.Unmarshal(data, state) != nil {
		return false
	}
	return state.Snapshot <= now.UnixMicro() && state.Snapshot > now.Add(-24*time.Hour).UnixMicro()
}
