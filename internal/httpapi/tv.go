package httpapi

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"regexp"
	"strings"

	"github.com/jackc/pgx/v5"
	"socialnet/internal/auth"
	"socialnet/internal/qr"
	"socialnet/internal/store"
)

func tvDigits(n int64) string {
	v, err := rand.Int(rand.Reader, big.NewInt(n))
	if err != nil {
		panic(err)
	}
	return fmt.Sprintf("%0*d", len(fmt.Sprint(n))-1, v)
}

func (s *Server) tvResult(w http.ResponseWriter, r *http.Request, err error, out any) {
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		writeError(w, 404, "tv_expired", "Код недействителен или подключение завершено")
	case err != nil:
		s.internalError(w, r, err)
	default:
		writeJSON(w, 200, out)
	}
}

func (s *Server) tvOpen(w http.ResponseWriter, r *http.Request) {
	if !decodeJSON(w, r, &struct{}{}) {
		return
	}
	db := s.store.Pool()
	if _, err := db.Exec(r.Context(), "DELETE FROM tv_links WHERE expires_at<=now() OR seen_at < now()-interval '2 minutes'"); err != nil {
		s.internalError(w, r, err)
		return
	}
	token, key := randomToken("tv_", 32)
	for range 5 {
		pin := tvDigits(1000000)
		code, err := qr.Encode([]byte(strings.TrimRight(s.cfg.AppURL, "/")+"/#tv="+pin), qr.M)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		tag, err := db.Exec(r.Context(), "INSERT INTO tv_links(screen,pin) VALUES($1,$2) ON CONFLICT DO NOTHING", key, auth.HashRefreshToken(pin))
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if tag.RowsAffected() != 1 {
			continue
		}
		svg := base64.StdEncoding.EncodeToString([]byte(code.SVG("#111831", "#ffffff")))
		writeJSON(w, 200, map[string]string{"screen": token, "code": pin, "qr": "data:image/svg+xml;base64," + svg})
		return
	}
	writeError(w, 503, "tv_busy", "Попробуйте подключиться позже")
}

var tvPin = regexp.MustCompile("^[0-9]{6}$")

// Claim exactly once. Neither the link nor its QR code grants account access.
// The person at the TV also verifies the challenge before any media is sent.
func (s *Server) tvLink(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Code string `json:"code"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	if !tvPin.MatchString(in.Code) {
		writeError(w, 422, "tv_pin", "Введите шесть цифр")
		return
	}
	tok, key := randomToken("remote_", 32)
	challenge := tvDigits(10000)
	var ok bool
	err := s.store.Pool().QueryRow(r.Context(), `UPDATE tv_links SET controller=$1,owner_id=$2,challenge=$3,pin=NULL,
 expires_at=now()+interval '90 seconds' WHERE pin=$4 AND expires_at>now() AND seen_at>now()-interval '30 seconds' RETURNING true`,
		key, userIDFrom(r.Context()), challenge, auth.HashRefreshToken(in.Code)).Scan(&ok)
	s.tvResult(w, r, err, map[string]string{"controller": tok, "challenge": challenge})
}

type tvItem struct {
	URL    string `json:"url"`
	Title  string `json:"title"`
	Artist string `json:"artist,omitempty"`
	Cover  string `json:"cover,omitempty"`
}

var tvPath = regexp.MustCompile(`^/(audio|video)/([a-f0-9-]{36})(\.mp3|/(?:360p\.mp4|720p\.mp4|master\.m3u8))$`)

// Resolve from the public catalog, never trust sender metadata or arbitrary URLs.
func (s *Server) tvItems(ctx context.Context, paths []string) ([]tvItem, error) {
	ids := make([]string, 0, len(paths))
	for _, path := range paths {
		m := tvPath.FindStringSubmatch(path)
		if m == nil || !validUUID(m[2]) {
			return nil, nil
		}
		if m[1] == "video" {
			if len(paths) != 1 || m[3] == ".mp3" {
				return nil, nil
			}
			v, err := s.store.Video(ctx, m[2])
			if errors.Is(err, store.ErrNotFound) {
				return nil, nil
			}
			if err != nil {
				return nil, err
			}
			if v.Status != "ready" || v.Audience != "everyone" {
				return nil, nil
			}
			if ok, err := s.videoVisible(ctx, 0, v); err != nil || !ok {
				return nil, err
			}
			source := v.MP4URL
			if source == "" {
				source = v.HLSURL
			}
			if source == "" {
				return nil, nil
			}
			return []tvItem{{URL: source, Title: v.Title}}, nil
		}
		if m[3] != ".mp3" {
			return nil, nil
		}
		ids = append(ids, m[2])
	}
	rows, err := s.store.Pool().Query(ctx, `SELECT t.id::text,t.title,t.artist,t.has_cover
 FROM unnest($1::text[]) WITH ORDINALITY AS q(id,n) JOIN tracks t ON t.id=q.id::uuid
 WHERE t.removed_at IS NULL ORDER BY q.n`, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]tvItem, 0, len(ids))
	for rows.Next() {
		var item tvItem
		var id string
		var cover bool
		if err := rows.Scan(&id, &item.Title, &item.Artist, &cover); err != nil {
			return nil, err
		}
		item.URL = store.AudioURL(id)
		if cover {
			item.Cover = "/audio-covers/" + id + ".jpg"
		}
		out = append(out, item)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(out) != len(ids) {
		return nil, nil
	}
	return out, nil
}

type tvStatus struct {
	Confirmed bool   `json:"confirmed"`
	Challenge string `json:"challenge"`
	Playback  string `json:"state"`
	Position  int    `json:"position"`
	Duration  int    `json:"duration"`
	Index     int    `json:"index"`
	Count     int    `json:"count"`
	Title     string `json:"title"`
	Revision  int64  `json:"revision"`
	Applied   int64  `json:"applied"`
}

func (s *Server) tvControl(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Controller string   `json:"controller"`
		Action     string   `json:"action"`
		Paths      []string `json:"paths"`
		Index      int      `json:"index"`
		Position   int      `json:"position"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	ctx := r.Context()
	db := s.store.Pool()
	key, uid := auth.HashRefreshToken(in.Controller), userIDFrom(ctx)
	const match = ` WHERE controller=$1 AND owner_id=$2 AND expires_at>now() AND seen_at>now()-interval '45 seconds'`
	var st tvStatus
	err := db.QueryRow(ctx, `SELECT confirmed,challenge,playback,position_ms,duration_ms,item_index,
 jsonb_array_length(playlist),coalesce(playlist->item_index->>'title',''),revision,applied FROM tv_links`+match, key, uid).
		Scan(&st.Confirmed, &st.Challenge, &st.Playback, &st.Position, &st.Duration, &st.Index, &st.Count, &st.Title, &st.Revision, &st.Applied)
	if err != nil || in.Action == "status" {
		s.tvResult(w, r, err, st)
		return
	}
	if in.Action == "close" {
		_, err = db.Exec(ctx, "DELETE FROM tv_links"+match, key, uid)
		s.tvResult(w, r, err, map[string]bool{"closed": true})
		return
	}
	if !st.Confirmed || st.Revision != st.Applied {
		writeError(w, 409, "tv_wait", "Дождитесь подтверждения телевизора")
		return
	}
	invalid := func() {
		writeError(w, 422, "tv_item", "Нужен доступный всем трек или ролик SocialNet. Очередь до 2000 треков.")
	}
	if in.Position < 0 || in.Position > 86400000 || in.Index < 0 {
		invalid()
		return
	}
	var playlist []byte
	switch in.Action {
	case "load":
		if len(in.Paths) > 2000 || in.Index >= len(in.Paths) {
			invalid()
			return
		}
		list, err := s.tvItems(ctx, in.Paths)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if len(list) == 0 {
			invalid()
			return
		}
		playlist, err = json.Marshal(list)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
	case "play", "pause", "seek", "next", "previous":
		if st.Count == 0 || (in.Action == "next" && st.Index+1 >= st.Count) || (in.Action == "previous" && st.Index == 0) {
			invalid()
			return
		}
	default:
		invalid()
		return
	}
	tag, err := db.Exec(ctx, `UPDATE tv_links SET revision=revision+1,command=$3,target_ms=$4,target_index=$5,playlist=coalesce($6::jsonb,playlist)`+match+` AND revision=$7 AND applied=revision`,
		key, uid, in.Action, in.Position, in.Index, playlist, st.Revision)
	if err == nil && tag.RowsAffected() != 1 {
		writeError(w, 409, "tv_wait", "Повторите команду")
		return
	}
	st.Revision++
	s.tvResult(w, r, err, st)
}

func (s *Server) tvPulse(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Screen   string `json:"screen"`
		Action   string `json:"action"`
		Applied  int64  `json:"applied"`
		Index    int    `json:"index"`
		Position int    `json:"position"`
		Duration int    `json:"duration"`
		State    string `json:"state"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	db, ctx, key := s.store.Pool(), r.Context(), auth.HashRefreshToken(in.Screen)
	if in.Action == "close" {
		_, err := db.Exec(ctx, "DELETE FROM tv_links WHERE screen=$1", key)
		s.tvResult(w, r, err, map[string]bool{"closed": true})
		return
	}
	switch in.State {
	case "idle", "playing", "paused", "loading", "blocked", "ended", "error":
	default:
		writeError(w, 422, "tv_state", "Неизвестное состояние")
		return
	}
	if in.Index < 0 || in.Index >= 2000 || in.Position < 0 || in.Duration < 0 || in.Duration > 86400000 || in.Position > 86400000 {
		writeError(w, 422, "tv_position", "Некорректная позиция")
		return
	}
	var out struct {
		Challenge string          `json:"challenge"`
		Confirmed bool            `json:"confirmed"`
		Revision  int64           `json:"revision"`
		Action    string          `json:"action"`
		Position  int             `json:"position"`
		Index     int             `json:"index"`
		Items     json.RawMessage `json:"items,omitempty"`
	}
	err := db.QueryRow(ctx, `UPDATE tv_links SET seen_at=now(),
 confirmed=confirmed OR ($2 AND controller IS NOT NULL),
 expires_at=CASE WHEN $2 AND controller IS NOT NULL AND NOT confirmed THEN now()+interval '6 hours' ELSE expires_at END,
 applied=$3,item_index=$4,position_ms=$5,duration_ms=$6,playback=$7
 WHERE screen=$1 AND expires_at>now() AND seen_at>now()-interval '2 minutes' AND $3 BETWEEN applied AND revision
 AND ($4=0 OR $4<jsonb_array_length(playlist) OR $3<revision)
 RETURNING challenge,confirmed,revision,command,target_ms,target_index,
 CASE WHEN revision>$3 AND command='load' THEN playlist END`,
		key, in.Action == "accept", in.Applied, in.Index, in.Position, in.Duration, in.State).
		Scan(&out.Challenge, &out.Confirmed, &out.Revision, &out.Action, &out.Position, &out.Index, &out.Items)
	s.tvResult(w, r, err, out)
}

func (s *Server) tvLyrics(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Screen string `json:"screen"`
		URL    string `json:"url"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	m := tvPath.FindStringSubmatch(in.URL)
	if m == nil || m[1] != "audio" || m[3] != ".mp3" || !validUUID(m[2]) {
		http.NotFound(w, r)
		return
	}
	var ok bool
	err := s.store.Pool().QueryRow(r.Context(), `SELECT true FROM tv_links WHERE screen=$1 AND confirmed AND expires_at>now()
 AND seen_at>now()-interval '45 seconds' AND playlist @> jsonb_build_array(jsonb_build_object('url',$2::text))`, auth.HashRefreshToken(in.Screen), in.URL).Scan(&ok)
	if err != nil {
		s.tvResult(w, r, err, nil)
		return
	}
	t, err := s.store.Track(r.Context(), 0, m[2])
	if errors.Is(err, store.ErrNotFound) || err == nil && t.Removed {
		http.NotFound(w, r)
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	s.readLyrics(w, r, t, false, "")
}
