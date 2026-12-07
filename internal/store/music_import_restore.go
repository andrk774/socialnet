package store

import (
	"bytes"
	"context"
	"errors"
	"strconv"

	"github.com/jackc/pgx/v5"
)

// RestoreMusicImport binds only an exact source-file hash owned by this user.
// Metadata similarity is deliberately not evidence of an import identity.
func (s *Store) RestoreMusicImport(ctx context.Context, owner int64, key string, sha, fingerprint []byte) (id, state string, err error) {
	state = "missing"
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		if _, e := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, "music-track:"+strconv.FormatInt(owner, 10)+":"+key); e != nil {
			return e
		}
		var prior []byte
		e := tx.QueryRow(ctx, `SELECT t.id::text,t.source_sha256 FROM music_track_imports i JOIN tracks t ON t.id=i.track_id WHERE i.owner_id=$1 AND i.import_key=$2 AND t.uploader_id=$1 AND t.removed_at IS NULL FOR SHARE OF t`, owner, key).Scan(&id, &prior)
		if e == nil {
			if !bytes.Equal(prior, sha) {
				return ErrImportConflict
			}
			state = "imported"
			return nil
		}
		if !errors.Is(e, pgx.ErrNoRows) {
			return e
		}
		// A removed receipt must not be silently rebound to another track.
		var exists bool
		if e = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM music_track_imports WHERE owner_id=$1 AND import_key=$2)`, owner, key).Scan(&exists); e != nil {
			return e
		}
		if exists {
			return ErrImportConflict
		}
		rows, e := tx.Query(ctx, `SELECT id::text FROM tracks WHERE uploader_id=$1 AND source_sha256=$2 AND removed_at IS NULL ORDER BY created_at,id LIMIT 2 FOR SHARE`, owner, sha)
		if e != nil {
			return e
		}
		ids, e := pgx.CollectRows(rows, pgx.RowTo[string])
		if e != nil {
			return e
		}
		if len(ids) == 0 {
			return nil
		}
		if len(ids) > 1 {
			state = "ambiguous"
			return nil
		}
		id = ids[0]
		if _, e = tx.Exec(ctx, `INSERT INTO music_track_imports(owner_id,import_key,track_id,fingerprint) VALUES($1,$2,$3::uuid,$4)`, owner, key, id, fingerprint); e != nil {
			return e
		}
		state = "imported"
		return nil
	})
	return
}
