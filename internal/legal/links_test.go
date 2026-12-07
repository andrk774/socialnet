package legal

import (
	"strings"
	"testing"
)

func TestLegalLinksEscapeDocumentHTML(t *testing.T) {
	got := string(inlineLinks(`<img src=x onerror="alert(1)"> Пользовательское соглашение <script>alert(1)</script>`))
	if strings.Contains(got, "<img") || strings.Contains(got, "<script") || !strings.Contains(got, "&lt;img") {
		t.Fatal("document HTML was not escaped")
	}
	if !strings.Contains(got, `<a href="/legal/terms">Пользовательское соглашение</a>`) {
		t.Fatal("known local legal link missing")
	}
}
