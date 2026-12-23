package mailer

import (
	"errors"
	"io"
	"mime"
	"mime/multipart"
	"mime/quotedprintable"
	"net/textproto"
	"net/url"
	"strings"
)

// The original plain-text path stays intact for service mail. For HTML mail
// always include a plain alternative, without dependencies on remote content.
func messageContent(m Message) (string, error) {
	if m.HTML == "" {
		return "Content-Type: text/plain; charset=utf-8\r\n" +
			"Content-Transfer-Encoding: 8bit\r\n\r\n" + strings.ReplaceAll(m.Body, "\n", "\r\n"), nil
	}
	var buf strings.Builder
	if link := m.UnsubscribeURL; link != "" {
		u, err := url.Parse(link)
		if err != nil || u.Hostname() == "" || u.User != nil || (u.Scheme != "http" && u.Scheme != "https") || strings.ContainsAny(link, "<> \t\r\n") {
			return "", errors.New("invalid unsubscribe URL")
		}
		// RFC 8058 one-click requires HTTPS. Local HTTP still has the manual form.
		if u.Scheme == "https" {
			buf.WriteString("List-Unsubscribe: <" + link + ">\r\nList-Unsubscribe-Post: List-Unsubscribe=One-Click\r\n")
		}
	}
	mw := multipart.NewWriter(&buf)
	buf.WriteString("Content-Type: " + mime.FormatMediaType("multipart/alternative", map[string]string{"boundary": mw.Boundary()}) + "\r\n\r\n")
	for _, part := range []struct{ kind, value string }{{"plain", m.Body}, {"html", m.HTML}} {
		header := textproto.MIMEHeader{}
		header.Set("Content-Type", "text/"+part.kind+"; charset=utf-8")
		header.Set("Content-Transfer-Encoding", "quoted-printable")
		w, err := mw.CreatePart(header)
		if err != nil {
			return "", err
		}
		q := quotedprintable.NewWriter(w)
		if _, err := io.WriteString(q, part.value); err != nil {
			return "", err
		}
		if err := q.Close(); err != nil {
			return "", err
		}
	}
	if err := mw.Close(); err != nil {
		return "", err
	}
	return buf.String(), nil
}
