package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"unicode/utf8"
)

func TestVideoSummaryRejectBoilerplate(t *testing.T) {
	var m summaryMaterial
	m.add("captions", "Субтитры", "[музыка]\nЧто такое вайбкодинг?\nЧто такое вайбкодинг?\n♪")
	m.add("description", "Описание автора", "Создаём приложение по обычному текстовому заданию.")
	for _, raw := range []string{"", "   ", "...", "НЕТ_ДАННЫХ", "К сожалению, в предоставленных субтитрах недостаточно информации для создания содержательного обзора или выделения ключевых моментов. Текст носит риторический характер и не содержит фактических данных.", "Insufficient information to summarize."} {
		got := m.response(raw, "Тема")
		text := got["text"].(string)
		if got["mode"] != "extract" || strings.Count(text, "Что такое") != 1 || !strings.Contains(text, "Создаём приложение") || strings.Contains(text, "музыка") {
			t.Fatal(got)
		}
	}
	if got := m.response("Автор создаёт приложение по описанию.", ""); got["mode"] != "summary" {
		t.Fatal(got)
	}
	blank := summaryMaterial{}
	blank.add("captions", "Субтитры", "[Music]\n(тишина)\n♪")
	if got := blank.response("", "Вайкодинг"); got["mode"] != "metadata" || !strings.Contains(got["text"].(string), "Вайкодинг") {
		t.Fatal(got)
	}
}

func TestVideoSummaryQuestions(t *testing.T) {
	var material summaryMaterial
	const questions = "Что это значит? Вы знаете? Кто знает? Интересно, правда?"
	material.add("captions", "Субтитры", questions)
	if material.canSummarize() || !strings.Contains(material.response("", "")["text"].(string), questions) {
		t.Fatal("rhetorical questions invited an invented answer")
	}
	material.add("speech", "Фрагменты речи", "Автор проверяет сгенерированный код и исправляет ошибки.")
	if !material.canSummarize() {
		t.Fatal("missed additional speech")
	}
}

func TestVideoSummaryRepeatedQuestion(t *testing.T) {
	const q = "Зачем всё это? Зачем?"
	for raw, want := range map[string]string{
		q + "\nКак быть?\n" + q:       "Зачем всё это?",
		q + "\n" + q:                  "",
		q + "\nОтвет уже есть.\n" + q: "",
		"Кто?\nКак?\nКто?":            "",
	} {
		if got := repeatedQuestion(raw); got != want {
			t.Errorf("%q: got %q, want %q", raw, got, want)
		}
	}
}

func TestVideoSummaryLongTranscript(t *testing.T) {
	var m summaryMaterial
	m.add("captions", "Субтитры", "Начинаем. "+strings.Repeat("Пишем код. ", 3000)+"Завершаем.")
	for _, text := range []string{m.prompt(), m.response("", "")["text"].(string)} {
		if utf8.RuneCountInString(text) > 10200 || !utf8.ValidString(text) || !strings.Contains(text, "Начинаем") || !strings.Contains(text, "Завершаем") {
			t.Fatalf("missing context in %d bytes", len(text))
		}
	}
}

func TestVideoSummaryGatewayFallback(t *testing.T) {
	s, owner, other, _, _ := setupWallet(t)
	var calls atomic.Int32
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req aiTextRequest
		if r.URL.Path != "/v1/chat/completions" || r.Header.Get("Idempotency-Key") == "" || r.Header.Get("X-Mango-User") == "" ||
			json.NewDecoder(r.Body).Decode(&req) != nil || len(req.Messages) != 2 || !strings.Contains(req.Messages[1].Content, "команда") {
			t.Error("unexpected inference request")
			w.WriteHeader(400)
			return
		}
		switch calls.Add(1) {
		case 1:
			writeJSON(w, 200, map[string]any{"choices": []any{map[string]any{"message": map[string]string{"content": "В предоставленных субтитрах недостаточно информации для пересказа."}}}})
		case 2:
			writeJSON(w, 200, map[string]any{"choices": []any{}})
		case 3:
			w.WriteHeader(503)
		default:
			writeJSON(w, 200, map[string]any{"choices": []any{map[string]any{"message": map[string]string{"content": "Команда подготовила выпуск приложения."}}}})
		}
	}))
	defer upstream.Close()
	t.Setenv("SOCIAL_AI_GATEWAY_URL", upstream.URL+"/v1")
	t.Setenv("SOCIAL_AI_GATEWAY_KEY_FILE", "")
	owner.req("PUT", p("/admin/ai"), map[string]any{"mode": "gateway", "base_url": upstream.URL + "/v1", "text_model": "demo", "api_key": "test-key", "allow_users": true, "monthly_microusd": 400, "request_microusd": 100}, 204)
	var id string
	pool := s.store.Pool()
	err := pool.QueryRow(t.Context(), "INSERT INTO videos(owner_id,title,description,status,duration_sec,source_sha256,audience) VALUES($1,'Релиз','В мае команда подготовила новую версию приложения для Android.','ready',10,'\\x00','only_me') RETURNING id::text", owner.ID).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	path := p("/videos/%s/summary", id)
	body := map[string]any{"include_media": true}
	other.req("POST", path, body, 404)
	if calls.Load() != 0 {
		t.Fatal("unavailable video sent")
	}
	for i := 1; i <= 4; i++ {
		got := owner.req("POST", path, body, 200)
		if i < 4 && (got["mode"] != "extract" || !strings.Contains(got["text"].(string), "В мае")) {
			t.Fatal(got)
		}
		if i == 4 && got["mode"] != "summary" {
			t.Fatal(got)
		}
		if int(calls.Load()) != i {
			t.Fatal("repeated provider call", calls.Load())
		}
	}
	owner.req("POST", path, body, 429)
	if calls.Load() != 4 {
		t.Fatal("exceeded budget")
	}
}

func TestVideoSummaryLocalMedia(t *testing.T) {
	src := os.Getenv("SOCIAL_TEST_SUMMARY_MP4")
	if src == "" {
		t.Skip("supply the mixed-language MP4 fixture")
	}
	s, owner, other, _, _ := setupWallet(t)
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req aiTextRequest
		if r.URL.Path != "/v1/chat/completions" || r.Header.Get("Content-Type") != "application/json" ||
			json.NewDecoder(r.Body).Decode(&req) != nil || len(req.Messages) != 2 ||
			!strings.Contains(req.Messages[1].Content, "fellow Americans") || !strings.Contains(req.Messages[1].Content, "Запуск проекта 21 мая") {
			t.Error("expected only text from the two modalities")
		}
		writeJSON(w, 200, map[string]any{"choices": []any{}})
	}))
	defer upstream.Close()
	t.Setenv("SOCIAL_AI_GATEWAY_KEY_FILE", "")
	t.Setenv("SOCIAL_AI_GATEWAY_URL", upstream.URL+"/v1")
	owner.req("PUT", p("/admin/ai"), map[string]any{"mode": "gateway", "base_url": upstream.URL + "/v1", "text_model": "demo", "api_key": "test-key", "allow_users": true}, 204)
	var id string
	pool := s.store.Pool()
	if err := pool.QueryRow(t.Context(), "INSERT INTO videos(owner_id,title,status,duration_sec,source_sha256,audience) VALUES($1,'Пример','ready',11,'\\x00','everyone') RETURNING id::text", owner.ID).Scan(&id); err != nil {
		t.Fatal(err)
	}
	dst, err := s.avStore.Path("videos", id, "360p.mp4")
	if err != nil {
		t.Fatal(err)
	}
	if err = os.MkdirAll(filepath.Dir(dst), 0700); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(src)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(dst, data, 0600); err != nil {
		t.Fatal(err)
	}
	path := p("/videos/%s/summary", id)
	if got := owner.req("POST", path, map[string]any{}, 200); got["mode"] != "metadata" {
		t.Fatal("legacy request initiated media inference", got)
	}
	body := map[string]any{"include_media": true}
	screenOnly := other.req("POST", path, body, 200)
	if screenOnly["source"] != "screen" || strings.Contains(screenOnly["text"].(string), "Americans") {
		t.Fatal("unauthorized speech", screenOnly)
	}
	result := owner.req("POST", path, body, 200)
	text := result["text"].(string)
	if result["mode"] != "extract" || !strings.Contains(text, "fellow Americans") || strings.Count(text, "Запуск проекта 21 мая") != 1 {
		t.Fatal(result)
	}
	var calls, captions int
	if err = pool.QueryRow(t.Context(), "SELECT (SELECT count(*) FROM ai_requests),(SELECT count(*) FROM video_captions WHERE video_id=$1)", id).Scan(&calls, &captions); err != nil || calls != 1 || captions != 0 {
		t.Fatal(calls, captions, err)
	}
}
