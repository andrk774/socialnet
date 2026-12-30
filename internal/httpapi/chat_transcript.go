package httpapi

import (
	"bytes"
	"crypto/rand"
	"errors"
	"io"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

func (s *Server) handleVoiceConsent(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "vid")
	var req struct {
		Allowed *bool `json:"allowed"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if !validUUID(id) || req.Allowed == nil {
		writeError(w, 422, "invalid_consent", "Выберите запись и разрешение.")
		return
	}
	tag, err := s.store.Pool().Exec(r.Context(), `UPDATE voices SET allow_transcription=$3
		WHERE id=$1::uuid AND owner_id=$2 AND media_type='voice'`, id, userIDFrom(r.Context()), *req.Allowed)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 404, "not_found", "Запись недоступна.")
		return
	}
	w.WriteHeader(204)
}

// Only the attachment ID crosses this boundary. Never invoke an AI provider,
// reserve a quota or return a reusable authorization token here.
func (s *Server) handleLocalVoiceAccess(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	conv, ok := s.conversation(w, r)
	if !ok {
		return
	}
	mid, ok := pathID(w, r, "mid")
	if !ok {
		return
	}
	var req struct {
		VoiceID string `json:"voice_id"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if !validUUID(req.VoiceID) {
		writeError(w, 422, "invalid_voice", "Выберите голосовое сообщение.")
		return
	}
	if s.allowVoiceTranscript(w, r, conv.ID, mid, req.VoiceID) {
		writeJSON(w, 200, map[string]bool{"allowed": true})
	}
}

func (s *Server) allowVoiceTranscript(w http.ResponseWriter, r *http.Request, conversation, mid int64, voiceID string) bool {
	// VoiceAccess alone would also allow an unrelated message, a forwarded
	// copy, or an unsent upload. Scope consent to the original sent voice.
	ctx := r.Context()
	uid := userIDFrom(ctx)
	var permission bool
	err := s.store.Pool().QueryRow(ctx, `SELECT v.owner_id=$1 OR (v.allow_transcription AND m.sender_id=v.owner_id)
			FROM messages m JOIN conversation_state st ON st.conversation_id=m.conversation_id AND st.user_id=$1
			JOIN message_attachments a ON a.message_id=m.id AND a.kind='voice'
			JOIN voices v ON v.id=a.voice_id AND v.media_type='voice'
			JOIN conversations c ON c.id=m.conversation_id
			WHERE c.id=$2 AND m.id=$3 AND v.id=$4::uuid AND NOT c.has_encrypted
			AND m.kind='text' AND m.deleted_at IS NULL AND m.ciphertext IS NULL`, uid, conversation, mid, voiceID).Scan(&permission)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "Голосовое недоступно.")
		return false
	}
	if err != nil {
		s.internalError(w, r, err)
		return false
	}
	if !permission {
		writeError(w, 403, "voice_consent_required", "Автор не разрешил расшифровку этой записи.")
		return false
	}
	return true
}

func (s *Server) handleVoiceTranscript(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	conv, ok := s.conversation(w, r)
	if !ok {
		return
	}
	mid, ok := pathID(w, r, "mid")
	if !ok {
		return
	}
	var req struct {
		VoiceID string `json:"voice_id"`
		Consent bool   `json:"consent"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if !validUUID(req.VoiceID) || !req.Consent {
		writeError(w, 422, "invalid_consent", "Подтвердите передачу голосового в Mango AI.")
		return
	}
	ctx := r.Context()
	uid := userIDFrom(ctx)
	allowed := func() bool { return s.allowVoiceTranscript(w, r, conv.ID, mid, req.VoiceID) }
	if !allowed() {
		return
	}
	c, err := s.loadAI(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if !c.Enabled || !c.KeySet || c.Mode != "gateway" || c.SpeechModel == "" || (!c.AllowUsers && !viewerFrom(ctx).Can("system.manage")) {
		writeError(w, 403, "speech_disabled", "Для расшифровки нужен доступ к Mango AI с моделью распознавания речи.")
		return
	}
	dir, err := os.MkdirTemp("", "chat-voice-")
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = os.RemoveAll(dir) }()
	path := filepath.Join(dir, "voice.mp3")
	if err = s.avStore.Fetch(ctx, "voices", req.VoiceID, "voice.mp3", path); err != nil {
		writeError(w, 503, "voice_unavailable", "Не удалось загрузить аудио.")
		return
	}
	body, contentType, err := voiceForm(path, c.SpeechModel)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if !allowed() {
		return
	}
	// Share the daily text quota and the instance-wide paid AI budget.
	var calls int
	err = s.store.Pool().QueryRow(ctx, `INSERT INTO ai_usage VALUES($1,CURRENT_DATE,'text',1)
		ON CONFLICT(user_id,day,kind) DO UPDATE SET calls=ai_usage.calls+1 WHERE ai_usage.calls<30 RETURNING calls`, uid).Scan(&calls)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 429, "quota", "Дневной лимит ИИ исчерпан.")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	c.RequestID = "voice:" + rand.Text()
	if err = s.reserveAI(ctx, c, uid, c.RequestID); err != nil {
		writeError(w, 429, "quota", "Резерв Mango AI недоступен.")
		return
	}
	var out speechResult
	if err = aiRequestBody(ctx, c, "/audio/transcriptions", body, contentType, &out); err != nil {
		writeAIProviderError(w, err)
		return
	}
	out.Text = strings.TrimSpace(out.Text)
	if out.Text == "" || utf8.RuneCountInString(out.Text) > 12000 {
		writeError(w, 502, "speech_unavailable", "Не удалось распознать речь.")
		return
	}
	if allowed() {
		writeJSON(w, 200, map[string]string{"text": out.Text})
	}
}

func voiceForm(path, model string) (io.Reader, string, error) {
	f, err := os.Open(path) // #nosec G304 -- fixed filename inside a newly created private temp directory.
	if err != nil {
		return nil, "", err
	}
	defer func() { _ = f.Close() }()
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	if err = form.WriteField("model", model); err != nil {
		return nil, "", err
	}
	if err = form.WriteField("response_format", "json"); err != nil {
		return nil, "", err
	}
	part, err := form.CreateFormFile("file", "voice.mp3")
	if err != nil {
		return nil, "", err
	}
	const maxSize = 8 << 20
	n, err := io.Copy(part, io.LimitReader(f, maxSize+1))
	if err != nil {
		return nil, "", err
	}
	if n < 1 || n > maxSize {
		return nil, "", errors.New("invalid voice size")
	}
	if err = form.Close(); err != nil {
		return nil, "", err
	}
	return &body, form.FormDataContentType(), nil
}
