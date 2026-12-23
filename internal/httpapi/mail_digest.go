package httpapi

import (
	"context"
	"fmt"
	"html/template"
	"io"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode"

	"github.com/go-chi/chi/v5"
	"socialnet/internal/mailer"
	"socialnet/internal/store"
)

func validateDigestPrefs(d *store.DigestPrefs) bool {
	if d.Frequency != "daily" && d.Frequency != "weekly" {
		return false
	}
	if d.Categories == nil {
		d.Categories = []string{}
	}
	allowed := []string{"posts", "people", "communities", "reactions", "releases", "concerts"}
	if len(d.Categories) > len(allowed) {
		return false
	}
	for _, name := range d.Categories {
		if !slices.Contains(allowed, name) {
			return false
		}
	}
	slices.Sort(d.Categories)
	d.Categories = slices.Compact(d.Categories)
	return true
}

// GET is safe for mail-scanner prefetch. Manual confirmation and RFC 8058 both
// use POST. Neither endpoint reads cookies, redirects, nor reveals an email.
func (s *Server) handleDigestUnsubscribe(w http.ResponseWriter, r *http.Request) {
	key := chi.URLParam(r, "key")
	if !validUUID(key) {
		http.NotFound(w, r)
		return
	}
	page := `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Сводки SocialNet</title><main><h1>Сводки SocialNet</h1>`
	if r.Method == http.MethodPost {
		r.Body = http.MaxBytesReader(w, r.Body, 8192)
		if r.PostFormValue("List-Unsubscribe") != "One-Click" {
			writeError(w, 400, "invalid_request", "missing one-click confirmation")
			return
		}
		if err := s.store.UnsubscribeDigest(r.Context(), key); err != nil {
			s.internalError(w, r, err)
			return
		}
		page += `<p>Запрос обработан. Если вы подписались снова, используйте ссылку в последнем письме.</p>`
	} else {
		page += `<p>Отключить сводки и подборки на этот адрес? Это не затронет служебные письма и чеки.</p><form method="post"><button name="List-Unsubscribe" value="One-Click">Отключить сводки</button></form>`
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; form-action 'self'")
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")
	_, _ = io.WriteString(w, page+"</main></html>")
}

var digestHTML = template.Must(template.New("digest").Parse(`<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{{.Subject}}</title></head><body style="margin:0;background:#eef3fa;color:#192e49;font:16px/1.5 Arial,sans-serif">
<div style="max-width:580px;margin:auto;padding:20px">
<strong style="color:#4a40ab;font-size:19px">SocialNet</strong>
<h1 style="font-size:26px;line-height:1.2">{{.Subject}}</h1>
{{range .Cards}}<div style="background:#fff;padding:20px;margin:14px 0;border-radius:14px;overflow-wrap:anywhere">
<small style="color:#516680">{{.Section}}</small>
<h2 style="font-size:19px;line-height:1.35;margin:6px 0"><a href="{{.Path}}" style="color:#2f4d9f">{{.Title}}</a></h2>
<span style="color:#344760">{{.Detail}}</span></div>{{end}}
<p style="font-size:14px;color:#516680">Сводка уведомлений и выбранных тем в SocialNet.</p>
<a href="{{.Settings}}" style="color:#2f4d9f">Настроить темы</a> · <a href="{{.Unsubscribe}}" style="color:#2f4d9f">Отписаться от сводок</a>
</div></body></html>`))

// Flatten arbitrary content to a bounded line. All links come from local paths,
// never from the text of a post or an artist's ticket URL.
func digestLine(value string) string {
	words := strings.Fields(value)
	for i, word := range words {
		if strings.Contains(word, "://") || strings.Contains(word, "@") || (strings.Contains(strings.Trim(word, ".…"), ".") && strings.IndexFunc(word, unicode.IsLetter) >= 0) {
			words[i] = "[…]"
		}
	}
	text := []rune(strings.Join(words, " "))
	if len(text) > 120 {
		return string(text[:119]) + "…"
	}
	return string(text)
}

func digestMessage(base, key string, c store.DigestCandidate, cards []store.DigestCard) (mailer.Message, error) {
	base = strings.TrimRight(base, "/")
	m := mailer.Message{To: c.Email, Subject: "Ваша подборка дня", UnsubscribeURL: base + "/api/v1/mail/unsubscribe/" + key}
	if c.Frequency == "weekly" {
		m.Subject = "Ваша подборка недели"
	}
	if c.Unread > 0 {
		title := fmt.Sprintf("У вас %d непрочитанных уведомлений", c.Unread)
		if len(cards) == 0 {
			m.Subject = title
		}
		cards = append([]store.DigestCard{{Section: "Пока вас не было", Title: title, Detail: "Открыть уведомления", Path: "/notifications"}}, cards...)
	}
	settings := base + "/settings?tab=notifications"
	var plain, html strings.Builder
	plain.WriteString("SocialNet · " + m.Subject + "\n")
	cards = slices.Clone(cards)
	for i, card := range cards {
		card.Title = digestLine(card.Title)
		card.Detail = digestLine(card.Detail)
		card.Path = base + card.Path
		cards[i] = card
		fmt.Fprintf(&plain, "\n%s\n%s\n%s\n%s\n", card.Section, card.Title, card.Detail, card.Path)
	}
	fmt.Fprintf(&plain, "\nНастроить темы %s\nОтписаться от сводок %s\n", settings, m.UnsubscribeURL)
	err := digestHTML.Execute(&html, struct {
		Subject, Settings, Unsubscribe string
		Cards                          []store.DigestCard
	}{m.Subject, settings, m.UnsubscribeURL, cards})
	if err != nil {
		return mailer.Message{}, err
	}
	m.Body, m.HTML = plain.String(), html.String()
	return m, nil
}

// RunDigest is the existing 15-minute job. The daily missed-notification rule
// remains in force unless a user has explicitly subscribed to additional topics.
func (s *Server) RunDigest(ctx context.Context) (int, error) {
	list, err := s.store.DigestCandidates(ctx, 500)
	if err != nil {
		return 0, err
	}
	sent := 0
	if len(list) == 0 {
		return 0, nil
	}
	base := s.publicURL(ctx)
	for _, c := range list {
		cards, err := s.store.DigestCards(ctx, c)
		if err != nil {
			return sent, err
		}
		empty := len(cards) == 0 && c.Unread == 0
		key, err := s.store.ClaimDigest(ctx, c, empty)
		if err != nil {
			return sent, err
		}
		if key == "" || empty {
			continue
		}
		m, err := digestMessage(base, key, c, cards)
		if err != nil {
			return sent, err
		}
		sendCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
		err = s.sendConfiguredMail(sendCtx, m)
		cancel()
		if err != nil {
			s.log.Warn("digest delivery failed", "err", err)
			continue
		}
		sent++
	}
	return sent, nil
}
