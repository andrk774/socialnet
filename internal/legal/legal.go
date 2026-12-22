// Package legal — юридические документы сайта: пользовательское соглашение,
// политика обработки персональных данных и отдельное согласие на обработку
// (152-ФЗ требует, чтобы согласие было самостоятельным документом).
//
// Тексты — шаблоны: перед запуском их должен проверить юрист, а оператор —
// подать уведомление в Роскомнадзор. Реквизиты оператора подставляются из
// настроек (LEGAL_*), в тексте — плейсхолдеры {{operator}} и т. п.
//
// Изменили документ — поднимите его Version и общий Revision: все
// пользователи при следующем входе примут новую редакцию, а до этого
// не смогут ничего менять на сайте (только читать, выйти или удалить аккаунт).
package legal

import (
	"embed"
	"html/template"
	"strings"
)

// Revision — общая редакция комплекта. Пользователь, принявший меньшую,
// должен принять документы заново.
const Revision = 3

type Doc struct {
	Key     string // terms | privacy | consent
	Title   string
	Version string // дата редакции
	file    string
}

var Docs = []Doc{
	{Key: "terms", Title: "Пользовательское соглашение", Version: "2026-12-15", file: "docs/terms.md"},
	{Key: "privacy", Title: "Политика обработки персональных данных", Version: "2026-12-15", file: "docs/privacy.md"},
	{Key: "consent", Title: "Согласие на обработку персональных данных", Version: "2026-12-15", file: "docs/consent.md"},
	{Key: "community", Title: "Правила сообщества", Version: "2026-12-15", file: "docs/community.md"},
	{Key: "moderation", Title: "Модерация и обжалование", Version: "2026-12-15", file: "docs/moderation.md"},
}

//go:embed docs/*.md
var files embed.FS

func ByKey(key string) (Doc, bool) {
	for _, d := range Docs {
		if d.Key == key {
			return d, true
		}
	}
	return Doc{}, false
}

// Operator — реквизиты оператора персональных данных.
type Operator struct {
	Name    string // ИП Иванов Иван Иванович / ООО «…»
	INN     string
	Address string
	Email   string
	SiteURL string
}

func (o Operator) replacer() *strings.Replacer {
	or := func(v, placeholder string) string {
		if strings.TrimSpace(v) == "" {
			return placeholder
		}
		return v
	}
	return strings.NewReplacer(
		"{{operator}}", or(o.Name, "[данные оператора пока не указаны]"),
		"{{inn}}", or(o.INN, "[не указан]"),
		"{{address}}", or(o.Address, "[не указан]"),
		"{{email}}", or(o.Email, "[не указана]"),
		"{{site}}", or(o.SiteURL, "[адрес сайта не указан]"),
	)
}

// Block — абзац, заголовок или список: всё, что умеет разметка документов.
type Block struct {
	Kind  string // h2 | p | ul
	Text  string
	Items []string
}

// Render разбирает документ: «## » — заголовок, «- » — пункт списка,
// пустая строка — конец абзаца. HTML в тексте не допускается: в шаблоне
// всё выводится как текст.
func Render(d Doc, op Operator) ([]Block, error) {
	raw, err := files.ReadFile(d.file)
	if err != nil {
		return nil, err
	}
	text := op.replacer().Replace(strings.ReplaceAll(string(raw), "\r\n", "\n"))
	var out []Block
	var para []string
	flush := func() {
		if len(para) > 0 {
			out = append(out, Block{Kind: "p", Text: strings.Join(para, " ")})
			para = nil
		}
	}
	for _, line := range strings.Split(text, "\n") {
		line = strings.TrimSpace(line)
		switch {
		case line == "":
			flush()
		case strings.HasPrefix(line, "## "):
			flush()
			out = append(out, Block{Kind: "h2", Text: strings.TrimPrefix(line, "## ")})
		case strings.HasPrefix(line, "- "):
			flush()
			item := strings.TrimPrefix(line, "- ")
			if n := len(out); n > 0 && out[n-1].Kind == "ul" {
				out[n-1].Items = append(out[n-1].Items, item)
			} else {
				out = append(out, Block{Kind: "ul", Items: []string{item}})
			}
		default:
			para = append(para, line)
		}
	}
	flush()
	return out, nil
}

// Page — HTML-страница документа (без скриптов, стили — общие).
// Link only known local legal routes; all document/operator text stays escaped.
func inlineLinks(text string) template.HTML {
	escaped := template.HTMLEscapeString(text)
	escaped = strings.ReplaceAll(escaped, "Пользовательское соглашение", `<a href="/legal/terms">Пользовательское соглашение</a>`)
	escaped = strings.ReplaceAll(escaped, "Политикой обработки персональных данных", `<a href="/legal/privacy">Политикой обработки персональных данных</a>`)
	// #nosec G203 -- all input is HTMLEscapeString-escaped before replacing literal labels with constant local links.
	return template.HTML(strings.ReplaceAll(escaped, "Политика обработки персональных данных", `<a href="/legal/privacy">Политика обработки персональных данных</a>`))
}

var Page = template.Must(template.New("legal").Funcs(template.FuncMap{"inlineLinks": inlineLinks}).Parse(`<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{{.Doc.Title}} — socialnet</title>
<link rel="icon" href="/static/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/static/styles.css">
</head><body class="legal-page" id="top">
<nav class="reader-nav" aria-label="Навигация">
<a class="reader-brand" href="/">SocialNet</a><a href="/legal-info">Все документы</a><a href="/coins">Монеты</a>
</nav>
{{define "contents"}}{{range $i, $block := .Blocks}}{{if eq .Kind "h2"}}<a href="#section-{{$i}}">{{.Text}}</a>{{end}}{{end}}{{end}}
<div class="reader-layout">
<nav class="reader-index" aria-label="Разделы документа"><strong>Содержание</strong>{{template "contents" .}}</nav>
<main class="legal">
<h1>{{.Doc.Title}}</h1>
<p class="muted">Редакция от {{.Doc.Version}}</p>
{{if .Demo}}<aside class="demo-operator"><strong>Тестовые реквизиты</strong><br>Название оператора, ИНН и адрес приведены для примера. Они не подтверждают личность оператора.</aside>{{end}}
<div class="reader-options">
<details class="reader-compact"><summary>Содержание</summary><nav aria-label="Разделы документа">{{template "contents" .}}</nav></details>
<label><input type="checkbox" id="large-text"> Крупный текст</label>
</div>
<article class="reader-copy">
{{range $i, $block := .Blocks}}{{if eq .Kind "h2"}}<h2 id="section-{{$i}}">{{.Text}}</h2>
{{else if eq .Kind "ul"}}<ul>{{range .Items}}<li>{{inlineLinks .}}</li>{{end}}</ul>
{{else}}<p>{{inlineLinks .Text}}</p>
{{end}}{{end}}
</article>
<a class="reader-top" href="#top">↑ К началу документа</a>
<nav class="legal-nav" aria-label="Документы">{{range .All}}<a href="/legal/{{.Key}}">{{.Title}}</a> {{end}}</nav>
</main></div></body></html>
`))
