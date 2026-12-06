package httpapi

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"image/png"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"os"
	"strings"
	"testing"
)

func TestAIImageSourceOwnership(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "edit_owner"), register(t, ts, "edit_other")
	if err := s.store.SetRole(t.Context(), a.ID, "admin"); err != nil {
		t.Fatal(err)
	}
	a.req("PUT", p("/admin/ai"), map[string]any{"enabled": true, "allow_users": true, "base_url": "https://api.openai.com/v1", "image_model": "gpt-image-2", "api_key": "fake-image-key"}, 204)
	var form bytes.Buffer
	writer := multipart.NewWriter(&form)
	_ = writer.WriteField("purpose", "sticker")
	part, _ := writer.CreateFormFile("file", "source.png")
	_, _ = part.Write(pngBytes(40, 30))
	_ = writer.Close()
	req, _ := http.NewRequest("POST", ts.URL+p("/media"), &form)
	req.Header.Set("Authorization", "Bearer "+a.Token)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	response, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	if response.StatusCode != 201 {
		t.Fatal(response.StatusCode)
	}
	var asset map[string]any
	if err = json.NewDecoder(response.Body).Decode(&asset); err != nil {
		t.Fatal(err)
	}
	id := asset["id"].(string)
	if len(items(a.req("GET", p("/photos"), nil, 200))) != 0 {
		t.Fatal("source image in gallery")
	}
	source, err := s.aiSourceImage(t.Context(), a.ID, id)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = png.Decode(bytes.NewReader(source)); err != nil {
		t.Fatal("source is not PNG", err)
	}
	if _, err = s.aiSourceImage(t.Context(), b.ID, id); err == nil {
		t.Fatal("foreign image accepted")
	}
	b.req("POST", p("/ai/generate"), map[string]any{"kind": "image", "prompt": "Edit", "source_media_id": id}, 422)
	a.req("POST", p("/ai/generate"), map[string]any{"kind": "image", "prompt": "Edit", "source_media_id": "https://internal.example/secret"}, 422)
	var count int
	if err = s.store.Pool().QueryRow(t.Context(), "SELECT count(*) FROM ai_requests").Scan(&count); err != nil || count != 0 {
		t.Fatal("invalid source consumed budget", count, err)
	}
}
func TestAIImageEditMultipart(t *testing.T) {
	image := pngBytes(32, 32)
	raw, contentType, err := aiImageEditBody("gpt-image-2", "Make it blue", image)
	if err != nil {
		t.Fatal(err)
	}
	_, params, err := mime.ParseMediaType(contentType)
	if err != nil {
		t.Fatal(err)
	}
	form, err := multipart.NewReader(bytes.NewReader(raw), params["boundary"]).ReadForm(1 << 20)
	if err != nil {
		t.Fatal(err)
	}
	defer form.RemoveAll()
	if form.Value["model"][0] != "gpt-image-2" || !strings.Contains(form.Value["prompt"][0], "Make it blue") || len(form.Value["response_format"]) != 0 {
		t.Fatal("wrong edit fields")
	}
	file := form.File["image"][0]
	stream, err := file.Open()
	if err != nil {
		t.Fatal(err)
	}
	defer stream.Close()
	got, err := io.ReadAll(stream)
	if err != nil || !bytes.Equal(got, image) || file.Header.Get("Content-Type") != "image/png" {
		t.Fatal("source image not sent intact", err)
	}
}
func TestAIConfiguredImageEditSmoke(t *testing.T) {
	key, model := os.Getenv("SOCIAL_AI_PROBE_KEY"), os.Getenv("SOCIAL_AI_PROBE_IMAGE_MODEL")
	if key == "" || model == "" {
		t.Skip("no explicit image probe credentials")
	}
	body, contentType, err := aiImageEditBody(model, "Turn this simple shape into a small blue sticker icon on a white background.", pngBytes(256, 256))
	if err != nil {
		t.Fatal(err)
	}
	var out struct {
		Data []struct {
			Base64 string `json:"b64_json"`
		} `json:"data"`
	}
	err = aiRequestBody(t.Context(), aiSettings{BaseURL: "https://api.openai.com/v1", Mode: "direct", APIKey: key}, "/images/edits", bytes.NewReader(body), contentType, &out)
	if err != nil {
		t.Fatal(err)
	}
	if len(out.Data) == 0 {
		t.Fatal("no edited image")
	}
	decoded, err := base64.StdEncoding.DecodeString(out.Data[0].Base64)
	if err != nil || len(decoded) == 0 {
		t.Fatal("invalid edited image", err)
	}
	if _, err = png.Decode(bytes.NewReader(decoded)); err != nil {
		t.Fatal("edited output is not PNG", err)
	}
	t.Log("configured model returned an edited PNG through the AI proxy")
}
