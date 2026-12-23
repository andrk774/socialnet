package httpapi

import (
	"bytes"
	"errors"
	"io"
	"net/http"
	"strings"
	"unicode/utf8"

	"socialnet/internal/antivirus"
	"socialnet/internal/av"
	"socialnet/internal/rag"
)

// Limit buffered multipart bodies as well as the separate OCR/ASR work queue.
var assistantUploads = make(chan struct{}, 2)

func (s *Server) handleAssistantExtract(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	c, err := s.loadAI(r.Context())
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	c = mangoText(r.Context(), c)
	if !c.Enabled || !c.KeySet || c.TextModel == "" || (c.Mode == "gateway" && !trustedAIGateway(c.BaseURL)) || (!c.AllowUsers && !viewerFrom(r.Context()).Can("system.manage")) {
		writeError(w, 403, "disabled", "Нет доступа к ассистенту")
		return
	}
	select {
	case assistantUploads <- struct{}{}:
		defer func() { <-assistantUploads }()
	default:
		w.Header().Set("Retry-After", "15")
		writeError(w, 429, "busy", "Обработка занята")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, rag.MaxFile+(32<<10))
	m, err := r.MultipartReader()
	if err != nil {
		writeError(w, 400, "file", "Нужен файл")
		return
	}
	part, err := m.NextPart()
	if err != nil || part.FormName() != "file" {
		writeError(w, 400, "file", "Выберите один файл")
		return
	}
	data, err := io.ReadAll(io.LimitReader(part, rag.MaxFile+1))
	if err != nil || len(data) > rag.MaxFile {
		writeError(w, 413, "too_large", "Файл до 12 МиБ")
		return
	}
	if _, err = m.NextPart(); !errors.Is(err, io.EOF) {
		writeError(w, 400, "file", "Выберите один файл")
		return
	}
	if antivirusError(w, antivirus.Scan(r.Context(), bytes.NewReader(data), int64(len(data)))) {
		return
	}
	result, err := av.ExtractForAssistant(r.Context(), data)
	switch {
	case errors.Is(err, av.ErrAssistantBusy):
		w.Header().Set("Retry-After", "15")
		writeError(w, 429, "busy", "Обработка занята")
	case errors.Is(err, av.ErrUnsupported):
		writeError(w, 415, "unsupported", "Формат не поддерживается")
	case err != nil:
		writeError(w, 422, "unreadable", "Не удалось извлечь текст или речь")
	default:
		// The chat endpoint accepts at most 4000 characters, including the user's prompt.
		if utf8.RuneCountInString(result.Text) > 3200 {
			result.Text = summarySample(result.Text, 3200)
			result.Scope += ". Показаны выдержки"
		}
		result.Text = strings.ToValidUTF8(result.Text, " ")
		writeJSON(w, 200, result)
	}
}
