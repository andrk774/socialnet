package store

import (
	"context"
	"errors"
	"sort"

	"github.com/jackc/pgx/v5"
)

// ResolveImportAlias is scoped to the library owner. No other user's links change.
func (s *Store) ResolveImportAlias(ctx context.Context, owner int64, id string) (string, error) {
	var target string
	err := s.pool.QueryRow(ctx, `SELECT canonical_id::text FROM music_import_aliases WHERE owner_id=$1 AND duplicate_id=$2::uuid`, owner, id).Scan(&target)
	if errors.Is(err, pgx.ErrNoRows) {
		return id, nil
	}
	return target, err
}

// Exact source hashes only: matching names or durations are not evidence of duplicates.
func (s *Store) DuplicateMusic(ctx context.Context, owner int64) ([][]Track, bool, error) {
	rows, err := s.pool.Query(ctx, `SELECT (array_agg(t.id::text ORDER BY t.created_at,t.id))[1:51]
 FROM tracks t JOIN user_tracks u ON u.track_id=t.id AND u.user_id=$1
 WHERE t.uploader_id=$1 AND t.removed_at IS NULL AND octet_length(t.source_sha256)=32
 GROUP BY t.source_sha256 HAVING count(*)>1 ORDER BY min(t.created_at), min(t.id::text) LIMIT 101`, owner)
	if err != nil {
		return nil, false, err
	}
	groups := [][]string{}
	for rows.Next() {
		var ids []string
		if err = rows.Scan(&ids); err != nil {
			rows.Close()
			return nil, false, err
		}
		groups = append(groups, ids)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return nil, false, err
	}
	more := len(groups) > 100
	if more {
		groups = groups[:100]
	}
	out := [][]Track{}
	for _, ids := range groups {
		if len(ids) > 50 {
			more = true
			ids = ids[:50]
		}
		tracks := []Track{}
		for _, id := range ids {
			t, e := s.Track(ctx, owner, id)
			if e != nil {
				return nil, false, e
			}
			tracks = append(tracks, *t)
		}
		out = append(out, tracks)
	}
	return out, more, nil
}

// MergeDuplicateMusic consolidates the owner's library and playlists, preserving
// physical tracks, other users' libraries and every existing public URL.
func (s *Store) MergeDuplicateMusic(ctx context.Context, owner int64, keep string, duplicates []string) error {
	return s.inTx(ctx, func(tx pgx.Tx) error {
		// Same owner lock is used by playlist synchronization; no lock-order inversion.
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, owner); err != nil {
			return err
		}
		ids := append([]string{keep}, duplicates...)
		sort.Strings(ids)
		var hash []byte
		for _, id := range ids {
			var sha []byte
			err := tx.QueryRow(ctx, `SELECT source_sha256 FROM tracks WHERE id=$1::uuid AND uploader_id=$2 AND removed_at IS NULL FOR UPDATE`, id, owner).Scan(&sha)
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotFound
			}
			if err != nil {
				return err
			}
			if len(sha) != 32 {
				return ErrImportConflict
			}
			if hash == nil {
				hash = sha
			} else if string(hash) != string(sha) {
				return ErrImportConflict
			}
		}
		var aliased bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM music_import_aliases WHERE owner_id=$1 AND duplicate_id=$2::uuid)`, owner, keep).Scan(&aliased); err != nil {
			return err
		}
		if aliased {
			return ErrImportConflict
		}
		rows, err := tx.Query(ctx, `SELECT id FROM playlists WHERE owner_id=$1 ORDER BY id FOR UPDATE`, owner)
		if err != nil {
			return err
		}
		pids := []int64{}
		for rows.Next() {
			var id int64
			if err = rows.Scan(&id); err != nil {
				rows.Close()
				return err
			}
			pids = append(pids, id)
		}
		err = rows.Err()
		rows.Close()
		if err != nil {
			return err
		}
		for _, pid := range pids {
			// Collapse into the earliest occupied slot and preserve the relative order of others.
			var position *int
			if err = tx.QueryRow(ctx, `SELECT min(position) FROM playlist_tracks WHERE playlist_id=$1 AND track_id=ANY($2::uuid[])`, pid, ids).Scan(&position); err != nil {
				return err
			}
			if position == nil {
				continue
			}
			if _, err = tx.Exec(ctx, `DELETE FROM playlist_tracks WHERE playlist_id=$1 AND track_id=ANY($2::uuid[])`, pid, ids); err != nil {
				return err
			}
			if _, err = tx.Exec(ctx, `INSERT INTO playlist_tracks(playlist_id,track_id,position) VALUES($1,$2::uuid,$3)`, pid, keep, *position); err != nil {
				return err
			}
		}
		if _, err = tx.Exec(ctx, `INSERT INTO user_tracks(user_id,track_id) VALUES($1,$2::uuid) ON CONFLICT DO NOTHING`, owner, keep); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `DELETE FROM user_tracks WHERE user_id=$1 AND track_id=ANY($2::uuid[])`, owner, duplicates); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `UPDATE music_track_imports SET track_id=$2::uuid WHERE owner_id=$1 AND track_id=ANY($3::uuid[])`, owner, keep, duplicates); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `UPDATE music_import_aliases SET canonical_id=$2::uuid WHERE owner_id=$1 AND canonical_id=ANY($3::uuid[])`, owner, keep, duplicates); err != nil {
			return err
		}
		for _, id := range duplicates {
			if _, err = tx.Exec(ctx, `INSERT INTO music_import_aliases(owner_id,duplicate_id,canonical_id) VALUES($1,$2::uuid,$3::uuid) ON CONFLICT(owner_id,duplicate_id) DO UPDATE SET canonical_id=excluded.canonical_id`, owner, id, keep); err != nil {
				return err
			}
		}
		return nil
	})
}
