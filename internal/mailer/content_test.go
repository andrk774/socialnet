package mailer

import (
	"io"
	"mime"
	"mime/multipart"
	"net/mail"
	"strings"
	"testing"
)

func TestMessageContentAlternatives(t *testing.T) {
	const unsubscribe = "https://app.test/api/v1/mail/unsubscribe/abcd"
	m := Message{Body: "Добрый день", HTML: "<p>" + strings.Repeat("Сводка недели", 100) + "</p>", UnsubscribeURL: unsubscribe}
	wire, err := messageContent(m)
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := mail.ReadMessage(strings.NewReader(wire))
	if err != nil {
		t.Fatal(err)
	}
	if parsed.Header.Get("List-Unsubscribe") != "<"+unsubscribe+">" || parsed.Header.Get("List-Unsubscribe-Post") != "List-Unsubscribe=One-Click" {
		t.Fatal("missing one-click headers")
	}
	kind, params, err := mime.ParseMediaType(parsed.Header.Get("Content-Type"))
	if err != nil || kind != "multipart/alternative" {
		t.Fatal(kind, err)
	}
	reader := multipart.NewReader(parsed.Body, params["boundary"])
	for i, want := range []string{m.Body, m.HTML} {
		part, err := reader.NextPart()
		if err != nil {
			t.Fatal(err)
		}
		text, err := io.ReadAll(part)
		if err != nil || string(text) != want {
			t.Fatalf("part %d failed to decode: %v", i, err)
		}
	}
	if _, err := reader.NextPart(); err != io.EOF {
		t.Fatal("unexpected MIME part")
	}
	m.UnsubscribeURL = "http://localhost/unsubscribe"
	wire, err = messageContent(m)
	if err != nil || strings.Contains(wire, "List-Unsubscribe") {
		t.Fatal("HTTP one-click header")
	}
	for _, v := range []string{"https://app.test/a\r\nInvalid: true", "https://app.test/>", "file:///tmp/a"} {
		m.UnsubscribeURL = v
		if _, err := messageContent(m); err == nil {
			t.Fatal("accepted malformed link")
		}
	}
}
