package rag

import (
	"archive/zip"
	"bytes"
	"context"
	"fmt"
	"os/exec"
	"strings"
	"testing"
)

func TestRetrieval(t *testing.T) {
	var cache Index
	var corpus [][]Chunk
	for _, s := range []string{"Базовый лагерь на берегу озера", "Рюкзак и фонарь", "Departure 07:00", "Маршрут тропа 17", "Правила входа", "Счёт за январь"} {
		x, err := cache.Get(s, func() (string, error) { return s, nil })
		if err != nil {
			t.Fatal(err)
		}
		corpus = append(corpus, x)
	}
	for _, semantic := range []bool{false, true} {
		correct := 0
		for q, want := range map[string]int{"Где переночевать?": 0, "gear": 1, "отправление": 2, "путь": 3, "policy": 4, "январь": 5, "космонавт": -1} {
			res := Search(corpus, q, semantic, 6)
			if want < 0 && len(res) == 0 || len(res) > 0 && res[0].Source == want {
				correct++
			} else if semantic {
				t.Errorf("%s: %v", q, res)
			}
		}
		t.Logf("hybrid=%t correct top-1 or abstention: %d/7", semantic, correct)
	}
}
func TestContextVectors(t *testing.T) {
	var i Index
	var docs [][]Chunk
	for _, s := range []string{"alpha ridge granite", "beta ridge granite", "winter", "sun", "river"} {
		x, _ := i.Get(s, func() (string, error) { return s, nil })
		docs = append(docs, x)
	}
	if len(Search(docs, "alpha", true, 6)) != 2 || len(Search(docs[1:], "alpha", true, 6)) != 0 {
		t.Fatal("context must derive only from visible sources")
	}
}
func TestWord(t *testing.T) {
	var buf bytes.Buffer
	z := zip.NewWriter(&buf)
	f, _ := z.Create("word/document.xml")
	fmt.Fprint(f, "<w:p><w:t>Условия </w:t><w:t>договора</w:t></w:p>")
	z.Close()
	s, e := Extract(context.Background(), "docx", buf.Bytes())
	if e != nil || strings.TrimSpace(s) != "Условия договора" {
		t.Fatal(s, e)
	}
	if _, e = Extract(context.Background(), "docx", []byte("bad")); e == nil {
		t.Fatal("invalid document")
	}
}
func TestPDF(t *testing.T) {
	if _, e := exec.LookPath("pdftotext"); e != nil {
		t.Skip("poppler missing")
	}
	var b strings.Builder
	b.WriteString("%PDF-1.4\n")
	content := "BT /F1 12 Tf 30 50 Td (NORTHCAMP) Tj ET"
	objects := []string{"<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", fmt.Sprintf("<< /Length %d >>\nstream\n%s\nendstream", len(content), content)}
	x := "xref\n0 6\n0000000000 65535 f \n"
	for j, obj := range objects {
		x += fmt.Sprintf("%010d 00000 n \n", b.Len())
		fmt.Fprintf(&b, "%d 0 obj\n%s\nendobj\n", j+1, obj)
	}
	fmt.Fprintf(&b, "%strailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n", x, b.Len())
	s, e := Extract(context.Background(), "pdf", []byte(b.String()))
	if e != nil || !strings.Contains(s, "NORTHCAMP") {
		t.Fatal(s, e)
	}
}
