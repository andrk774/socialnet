package store

import (
	"bytes"
	"context"
	"errors"
	"strconv"

	"github.com/jackc/pgx/v5"
)

var ErrImportConflict = errors.New("import key belongs to a different payload")
var ErrPlaylistLimit = errors.New("playlist exceeds 1000 tracks")

func (s *Store) ImportedTrack(ctx context.Context, owner int64, key string, fingerprint []byte) (string, error) {
	var id string
	var stored []byte
	err := s.pool.QueryRow(ctx, `SELECT track_id::text, fingerprint FROM music_track_imports WHERE owner_id=$1 AND import_key=$2`, owner, key).Scan(&id, &stored)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNotFound
	}
	if err == nil && fingerprint != nil && !bytes.Equal(stored, fingerprint) {
		return "", ErrImportConflict
	}
	return id, err
}

// The receipt, track and library entry commit together. Concurrent uploads may
// transcode twice, but only one track becomes visible. The caller removes the loser.
func (s *Store) CreateImportedTrack(ctx context.Context, t NewTrack, key string, fingerprint []byte) (string, error) {
	id := t.ID
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, "music-track:"+strconv.FormatInt(t.UploaderID, 10)+":"+key); err != nil {
			return err
		}
		var stored []byte
		err := tx.QueryRow(ctx, `SELECT track_id::text, fingerprint FROM music_track_imports WHERE owner_id=$1 AND import_key=$2`, t.UploaderID, key).Scan(&id, &stored)
		if err == nil {
			if !bytes.Equal(stored, fingerprint) {
				return ErrImportConflict
			}
			return nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		id = t.ID
		if _, err = tx.Exec(ctx, `INSERT INTO tracks (id,uploader_id,title,artist,duration_sec,size_bytes,source_sha256) VALUES ($1::uuid,$2,$3,$4,$5,$6,$7)`, t.ID, t.UploaderID, t.Title, t.Artist, t.DurationSec, t.Size, t.SourceSHA); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `INSERT INTO user_tracks (user_id,track_id) VALUES ($1,$2::uuid)`, t.UploaderID, t.ID); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `INSERT INTO music_track_imports (owner_id,import_key,track_id,fingerprint) VALUES ($1,$2,$3::uuid,$4)`, t.UploaderID, key, t.ID, fingerprint)
		return err
	})
	return id, err
}

// Merge the currently known source order, retaining all other existing entries.
// A partial import catalogue must never delete songs added by the user or unseen songs.
func (s *Store) SyncImportedPlaylist(ctx context.Context, owner int64, key, title, previousKey string, legacyID int64, ids []string) (int64, error) {
	var pid int64
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, owner); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, "music-playlist:"+strconv.FormatInt(owner, 10)+":"+key); err != nil {
			return err
		}
		err := tx.QueryRow(ctx, `SELECT playlist_id FROM music_playlist_imports WHERE owner_id=$1 AND import_key=$2`, owner, key).Scan(&pid)
		if errors.Is(err, pgx.ErrNoRows) {
			if legacyID > 0 {
				err = tx.QueryRow(ctx, `SELECT id FROM playlists WHERE id=$1 AND owner_id=$2 FOR UPDATE`, legacyID, owner).Scan(&pid)
				if errors.Is(err, pgx.ErrNoRows) {
					return ErrNotFound
				}
				if err != nil {
					return err
				}
				var used bool
				if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM music_playlist_imports WHERE playlist_id=$1)`, pid).Scan(&used); err != nil {
					return err
				}
				if used {
					var prior string
					if err = tx.QueryRow(ctx, `SELECT import_key FROM music_playlist_imports WHERE owner_id=$1 AND playlist_id=$2`, owner, pid).Scan(&prior); err != nil {
						return err
					}
					if previousKey == "" || prior != previousKey {
						return ErrImportConflict
					}
					if _, err = tx.Exec(ctx, `DELETE FROM music_playlist_imports WHERE owner_id=$1 AND import_key=$2`, owner, prior); err != nil {
						return err
					}
				}
			} else {
				if err = tx.QueryRow(ctx, `INSERT INTO playlists(owner_id,title) VALUES($1,$2) RETURNING id`, owner, title).Scan(&pid); err != nil {
					return err
				}
			}
			if _, err = tx.Exec(ctx, `INSERT INTO music_playlist_imports(owner_id,import_key,playlist_id) VALUES($1,$2,$3)`, owner, key, pid); err != nil {
				return err
			}
		} else if err != nil {
			return err
		}
		var locked int64
		if err = tx.QueryRow(ctx, `SELECT id FROM playlists WHERE id=$1 AND owner_id=$2 FOR UPDATE`, pid, owner).Scan(&locked); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `UPDATE playlists SET title=$2 WHERE id=$1`, pid, title); err != nil {
			return err
		}
		resolved := []string{}
		unique := map[string]bool{}
		for _, id := range ids {
			var canonical string
			e := tx.QueryRow(ctx, `SELECT canonical_id::text FROM music_import_aliases WHERE owner_id=$1 AND duplicate_id=$2::uuid`, owner, id).Scan(&canonical)
			if e == nil {
				id = canonical
			} else if !errors.Is(e, pgx.ErrNoRows) {
				return e
			}
			if !unique[id] {
				resolved = append(resolved, id)
				unique[id] = true
			}
		}
		ids = resolved
		ordered := append([]string{}, ids...)
		seen := map[string]bool{}
		for _, id := range ids {
			if seen[id] {
				return ErrImportConflict
			}
			seen[id] = true
			var valid bool
			if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM tracks WHERE id=$1::uuid AND uploader_id=$2 AND removed_at IS NULL)`, id, owner).Scan(&valid); err != nil {
				return err
			}
			if !valid {
				return ErrNotFound
			}
		}
		rows, err := tx.Query(ctx, `SELECT track_id::text FROM playlist_tracks WHERE playlist_id=$1 ORDER BY position,track_id`, pid)
		if err != nil {
			return err
		}
		for rows.Next() {
			var id string
			if err = rows.Scan(&id); err != nil {
				rows.Close()
				return err
			}
			if !seen[id] {
				ordered = append(ordered, id)
			}
		}
		err = rows.Err()
		rows.Close()
		if err != nil {
			return err
		}
		if len(ordered) > 1000 {
			return ErrPlaylistLimit
		}
		if _, err = tx.Exec(ctx, `DELETE FROM playlist_tracks WHERE playlist_id=$1`, pid); err != nil {
			return err
		}
		for i, id := range ordered {
			if _, err = tx.Exec(ctx, `INSERT INTO playlist_tracks(playlist_id,track_id,position) VALUES($1,$2::uuid,$3)`, pid, id, i+1); err != nil {
				return err
			}
		}
		return nil
	})
	return pid, err
}
