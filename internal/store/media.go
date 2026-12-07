package store

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
)

func (s *Store) CreateMedia(ctx context.Context, owner int64, mime string, w, h int, size int64) (string, error) {
	return s.createMedia(ctx, owner, mime, w, h, size, false, "legacy")
}

func (s *Store) CreatePhotoMedia(ctx context.Context, owner int64, mime string, w, h int, size int64) (string, error) {
	return s.createMedia(ctx, owner, mime, w, h, size, false, "photo")
}

func (s *Store) CreateMessageMedia(ctx context.Context, owner int64, mime string, w, h int, size int64) (string, error) {
	return s.createMedia(ctx, owner, mime, w, h, size, false, "message")
}

// CreateStickerMedia classifies generated assets atomically, before they can
// appear in a photo-library request. Removing a sticker never turns it into a photo.
func (s *Store) CreateStickerMedia(ctx context.Context, owner int64, mime string, w, h int, size int64) (string, error) {
	return s.createMedia(ctx, owner, mime, w, h, size, true, "legacy")
}
func (s *Store) createMedia(ctx context.Context, owner int64, mime string, w, h int, size int64, sticker bool, purpose string) (string, error) {
	var id string
	err := s.pool.QueryRow(ctx, `INSERT INTO media(owner_id,mime,width,height,size_bytes,is_sticker,upload_purpose)
 VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id::text`, owner, mime, w, h, size, sticker, purpose).Scan(&id)
	return id, err
}

type MediaInfo struct {
	OwnerID int64
	Mime    string
}

func (s *Store) Media(ctx context.Context, id string) (MediaInfo, error) {
	var m MediaInfo
	err := s.pool.QueryRow(ctx, `SELECT owner_id, mime FROM media WHERE id = $1::uuid`, id).Scan(&m.OwnerID, &m.Mime)
	if errors.Is(err, pgx.ErrNoRows) {
		return m, ErrNotFound
	}
	return m, err
}

// DeleteMedia удаляет только своё фото. Из постов оно пропадёт (ON DELETE CASCADE),
// аватар сбросится (ON DELETE SET NULL).
func (s *Store) DeleteMedia(ctx context.Context, id string, owner int64) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM media WHERE id = $1::uuid AND owner_id = $2`, id, owner)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}
