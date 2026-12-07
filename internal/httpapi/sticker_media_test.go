package httpapi

import (
	"socialnet/internal/store"
	"testing"
)

func TestGeneratedStickerMedia(t *testing.T) {
	ts, s, _ := setupFull(t, 1000)
	a, b := register(t, ts, "sticker_owner"), register(t, ts, "sticker_recipient")
	_, photo := upload(t, ts, a, pngBytes(30, 30))
	photoID := photo["id"].(string)
	generated, err := s.store.CreateStickerMedia(t.Context(), a.ID, "image/png", 30, 30, 100)
	if err != nil {
		t.Fatal(err)
	}
	check := func() {
		t.Helper()
		list := items(a.req("GET", p("/photos"), nil, 200))
		if len(list) != 1 || list[0].(map[string]any)["id"] != photoID {
			t.Fatal("stickers leaked into photos", list)
		}
	}
	check() // Generated assets are excluded even before adding them to the sticker set.
	a.req("POST", p("/stickers"), map[string]any{"id": generated, "title": "Generated"}, 204)
	if len(items(a.req("GET", p("/stickers"), nil, 200))) != 1 {
		t.Fatal("missing sticker")
	}
	check()
	conv, err := s.store.Conversation(t.Context(), a.ID, b.ID)
	if err != nil {
		t.Fatal(err)
	}
	_, err = s.store.SendMessage(t.Context(), store.NewMessage{ConversationID: conv, SenderID: a.ID, Attachments: []store.AttachmentRef{{Kind: "photo", ID: generated}}})
	if err != nil {
		t.Fatal(err)
	}
	a.req("POST", p("/stickers/remove"), map[string]any{"id": generated}, 204)
	check()
	allowed, err := s.store.MediaAccess(t.Context(), b.ID, generated)
	if err != nil || !allowed {
		t.Fatal("sent sticker became inaccessible", err)
	}
	if _, err = s.store.Media(t.Context(), generated); err != nil {
		t.Fatal("sticker media was deleted", err)
	}
}
func TestStickerMediaAlbumSeparation(t *testing.T) {
	ts := setup(t, 1000)
	a, b := register(t, ts, "sticker_album"), register(t, ts, "sticker_foreign")
	_, photo := upload(t, ts, a, pngBytes(30, 30))
	id := photo["id"].(string)
	album := a.req("POST", p("/photo-albums"), map[string]any{"title": "Photos"}, 201)
	a.req("PATCH", p("/photos"), map[string]any{"ids": []string{id}, "album_id": album["id"]}, 204)
	b.req("POST", p("/stickers"), map[string]any{"id": id, "title": "Foreign"}, 404)
	if len(items(a.req("GET", p("/photos"), nil, 200))) != 1 {
		t.Fatal("foreign conversion changed photo")
	}
	a.req("POST", p("/stickers"), map[string]any{"id": id, "title": "My sticker"}, 204)
	if len(items(a.req("GET", p("/photos"), nil, 200))) != 0 {
		t.Fatal("sticker in photo gallery")
	}
	albums := items(a.req("GET", p("/photo-albums"), nil, 200))
	entry := albums[0].(map[string]any)
	if entry["count"] != float64(0) || entry["cover_url"] != nil {
		t.Fatal("sticker counted in album", entry)
	}
	a.req("PATCH", p("/photos"), map[string]any{"ids": []string{id}, "archived": true}, 404)
}
