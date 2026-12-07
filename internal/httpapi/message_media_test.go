package httpapi

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"
)

func uploadPurpose(t *testing.T, ts *httptest.Server, u *tuser, purpose string) string {
	t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	if err := mw.WriteField("purpose", purpose); err != nil {
		t.Fatal(err)
	}
	fw, err := mw.CreateFormFile("file", "chat.png")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = fw.Write(pngBytes(30, 50)); err != nil {
		t.Fatal(err)
	}
	if err = mw.Close(); err != nil {
		t.Fatal(err)
	}
	req, err := http.NewRequest("POST", ts.URL+p("/media"), &body)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Authorization", "Bearer "+u.Token)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	var value map[string]any
	if err := json.NewDecoder(res.Body).Decode(&value); err != nil {
		t.Fatal(err)
	}
	if res.StatusCode != 201 {
		t.Fatalf("upload %d: %v", res.StatusCode, value)
	}
	return value["id"].(string)
}

func TestMessagePhotosStayOutOfLibrary(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b, outsider := register(t, ts, "photo_sender"), register(t, ts, "photo_receiver"), register(t, ts, "photo_outsider")
	chatID := uploadPurpose(t, ts, a, "message")
	galleryID := uploadPurpose(t, ts, a, "photo")
	_, legacy := upload(t, ts, a, pngBytes(30, 50))
	legacyID := legacy["id"].(string)
	check := func(want ...string) {
		t.Helper()
		found := map[string]bool{}
		for _, item := range items(a.req("GET", p("/photos"), nil, 200)) {
			found[item.(map[string]any)["id"].(string)] = true
		}
		if len(found) != len(want) {
			t.Fatalf("gallery got %v, want %v", found, want)
		}
		for _, id := range want {
			if !found[id] {
				t.Fatalf("missing gallery photo %s", id)
			}
		}
	}
	check(galleryID, legacyID) // Hidden even before a chat upload is sent.
	for _, id := range []string{chatID, galleryID, legacyID} {
		a.req("POST", p("/users/%d/messages", b.ID), map[string]any{"attachments": []map[string]string{{"kind": "photo", "id": id}}}, 201)
		for _, recipient := range []*tuser{a, b, outsider} {
			allowed, err := s.store.MediaAccess(t.Context(), recipient.ID, id)
			if err != nil || allowed != (recipient != outsider) {
				t.Fatalf("private image access: user %d allowed %v: %v", recipient.ID, allowed, err)
			}
		}
	}
	check(galleryID) // Old clients are classified on send; explicit gallery photos stay.
	a.req("PATCH", p("/photos"), map[string]any{"ids": []string{chatID}, "archived": true}, 404)
	a.req("PATCH", p("/photos/%s", chatID), map[string]any{"description": "private"}, 404)
	b.req("GET", p("/photos"), nil, 200)
	// Sending an old album photo must not remove it from that album.
	_, albumPhoto := upload(t, ts, a, pngBytes(30, 30))
	albumID := albumPhoto["id"].(string)
	album := a.req("POST", p("/photo-albums"), map[string]any{"title": "Saved"}, 201)
	a.req("PATCH", p("/photos"), map[string]any{"ids": []string{albumID}, "album_id": album["id"]}, 204)
	a.req("POST", p("/users/%d/messages", b.ID), map[string]any{"attachments": []map[string]string{{"kind": "photo", "id": albumID}}}, 201)
	check(galleryID, albumID)
}
