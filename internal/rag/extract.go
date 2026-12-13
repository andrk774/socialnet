// Package rag implements process-local retrieval, without sending documents to an index service.
package rag

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/xml"
	"errors"
	"io"
	"os/exec"
	"strings"
	"time"
)

const MaxFile = 12 << 20
const maxText = 256 << 10

var errFormat = errors.New("unsupported or oversized document")

// Do not pass the application's environment or storage paths to converters.
func Extract(ctx context.Context, ext string, data []byte) (string, error) {
	if len(data) > MaxFile {
		return "", errFormat
	}
	switch ext {
	case "txt", "md":
		return strings.ToValidUTF8(string(data[:min(len(data), maxText)]), " "), nil
	case "docx":
		return wordXML(data)
	case "pdf", "doc":
		ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
		defer cancel()
		var cmd *exec.Cmd
		if ext == "pdf" {
			cmd = exec.CommandContext(ctx, "pdftotext", "-f", "1", "-l", "100", "-enc", "UTF-8", "-", "-")
		} else {
			cmd = exec.CommandContext(ctx, "antiword", "-m", "UTF-8.txt", "-")
		}
		cmd.Env = []string{"LANG=C.UTF-8"}
		cmd.Stdin = bytes.NewReader(data)
		var out limitedText
		cmd.Stdout = &out
		if err := cmd.Run(); err != nil {
			return "", err
		}
		return strings.ToValidUTF8(out.String(), " "), nil
	}
	return "", errFormat
}

type limitedText struct{ b strings.Builder }

func (w *limitedText) Write(p []byte) (int, error) {
	n := min(len(p), maxText-w.b.Len())
	_, _ = w.b.Write(p[:n])
	return len(p), nil
}
func (w *limitedText) String() string { return w.b.String() }

func wordXML(data []byte) (string, error) {
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return "", err
	}
	for _, f := range z.File {
		if f.Name != "word/document.xml" {
			continue
		}
		if f.UncompressedSize64 > 8<<20 {
			return "", errFormat
		}
		r, err := f.Open()
		if err != nil {
			return "", err
		}
		defer func() { _ = r.Close() }()
		d := xml.NewDecoder(io.LimitReader(r, 8<<20))
		var result strings.Builder
		for result.Len() < maxText {
			t, err := d.Token()
			if errors.Is(err, io.EOF) {
				break
			}
			if err != nil {
				return "", err
			}
			switch v := t.(type) {
			case xml.StartElement:
				switch v.Name.Local {
				case "t":
					var s string
					if err := d.DecodeElement(&s, &v); err != nil {
						return "", err
					}
					result.WriteString(s[:min(len(s), maxText-result.Len())])
				case "tab", "br", "p":
					result.WriteByte(' ')
				}
			}
		}
		return strings.ToValidUTF8(result.String(), " "), nil
	}
	return "", errFormat
}
