package httpapi

import (
	"context"
	"crypto/sha256"
	"errors"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"

	"socialnet/internal/store"
)

func (s *Server) handleDescribePhoto(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if !validUUID(id) {
		writeError(w, 404, "not_found", "photo not found")
		return
	}
	var req struct {
		Description string `json:"description"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if utf8.RuneCountInString(req.Description) > 2000 {
		writeError(w, 422, "validation_failed", "description too long")
		return
	}
	err := s.store.DescribePhoto(r.Context(), userIDFrom(r.Context()), id, req.Description)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, 404, "not_found", "photo not found")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(204)
}

func (s *Server) handlePopularCommunities(w http.ResponseWriter, r *http.Request) {
	items, err := s.store.PopularCommunities(r.Context(), userIDFrom(r.Context()))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
}

// Only the profile preview collapses exact copies. Keep separate IDs for
// captions, albums, posts and comments. A read failure must not hide a photo.
func (s *Server) profilePhotos(ctx context.Context, owner int64) ([]store.LibraryPhoto, error) {
	const slots = 6
	recent, err := s.store.RecentPhotos(ctx, owner, slots*4)
	if err != nil {
		return nil, err
	}
	out := make([]store.LibraryPhoto, 0, slots)
	seen := make(map[[sha256.Size]byte]bool)
	sizes := make(map[int64]int)
	for _, p := range recent {
		sizes[p.SizeBytes]++
	}
	for _, p := range recent {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		if sizes[p.SizeBytes] > 1 {
			if hash, ok := s.photoDigest(p); ok {
				if seen[hash] {
					continue
				}
				seen[hash] = true
			}
		}
		out = append(out, p)
		if len(out) == slots {
			break
		}
	}
	return out, nil
}

// A bounded per-server cache holds only digests for immutable photo IDs.
// Reopen first so a missing or changed object never hides another photo.
type photoHashKey struct {
	ID       string
	Size     int64
	Modified time.Time
}
type photoHashCache struct {
	mu   sync.Mutex
	sums map[photoHashKey][sha256.Size]byte
}

func (c *photoHashCache) lookup(key photoHashKey) ([sha256.Size]byte, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	sum, ok := c.sums[key]
	return sum, ok
}
func (c *photoHashCache) remember(key photoHashKey, sum [sha256.Size]byte) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.sums == nil || len(c.sums) >= 2048 {
		c.sums = make(map[photoHashKey][sha256.Size]byte)
	}
	c.sums[key] = sum
}

func (s *Server) photoDigest(p store.LibraryPhoto) ([sha256.Size]byte, bool) {
	var digest [sha256.Size]byte
	file, modified, err := s.files.Open(p.ID, "full")
	if err != nil {
		return digest, false
	}
	defer func() { _ = file.Close() }()
	key := photoHashKey{p.ID, p.SizeBytes, modified}
	if !modified.IsZero() {
		if prev, ok := s.photoHashes.lookup(key); ok {
			return prev, true
		}
	}
	h := sha256.New()
	n, err := io.Copy(h, file)
	if err != nil || n != p.SizeBytes {
		return digest, false
	}
	h.Sum(digest[:0])
	if !modified.IsZero() {
		s.photoHashes.remember(key, digest)
	}
	return digest, true
}

func (s *Server) handleLibraryPhotos(w http.ResponseWriter, r *http.Request) {
	if r.URL.Query().Get("view") == "profile" {
		photos, err := s.profilePhotos(r.Context(), userIDFrom(r.Context()))
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]any{"items": photos, "next_cursor": nil})
		return
	}
	after := r.URL.Query().Get("after")
	if after != "" && !validUUID(after) {
		writeError(w, 400, "bad_request", "invalid cursor")
		return
	}
	items, err := s.store.LibraryPhotos(r.Context(), userIDFrom(r.Context()), after, 200)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	var next *string
	if len(items) == 200 {
		next = &items[len(items)-1].ID
	}
	writeJSON(w, 200, map[string]any{"items": items, "next_cursor": next})
}
func (s *Server) handlePhotoAlbums(w http.ResponseWriter, r *http.Request) {
	items, err := s.store.PhotoAlbums(r.Context(), userIDFrom(r.Context()))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
}
func (s *Server) handleCreatePhotoAlbum(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Title string `json:"title"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	req.Title = strings.TrimSpace(req.Title)
	if n := utf8.RuneCountInString(req.Title); n < 1 || n > 100 {
		writeError(w, 422, "validation_failed", "title must be 1-100 characters")
		return
	}
	id, err := s.store.CreatePhotoAlbum(r.Context(), userIDFrom(r.Context()), req.Title)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 201, map[string]any{"id": id, "title": req.Title})
}
func (s *Server) handleOrganizePhotos(w http.ResponseWriter, r *http.Request) {
	var req struct {
		IDs      []string `json:"ids"`
		AlbumID  *int64   `json:"album_id"`
		Archived *bool    `json:"archived"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if len(req.IDs) < 1 || len(req.IDs) > 200 || (req.AlbumID == nil && req.Archived == nil) {
		writeError(w, 422, "validation_failed", "select 1-200 photos and an action")
		return
	}
	seen := map[string]bool{}
	for i, id := range req.IDs {
		id = strings.ToLower(id)
		if !validUUID(id) || seen[id] {
			writeError(w, 422, "validation_failed", "invalid or duplicate photo")
			return
		}
		seen[id] = true
		req.IDs[i] = id
	}
	err := s.store.OrganizePhotos(r.Context(), userIDFrom(r.Context()), req.IDs, req.AlbumID, req.Archived)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, 404, "not_found", "photo or album not found")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(204)
}
