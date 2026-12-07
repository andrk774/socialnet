package store

import (
	"context"
	"errors"
	"slices"

	"github.com/jackc/pgx/v5"
)

var ErrPlaylistOrderConflict = errors.New("playlist order changed")

// ReorderPlaylist serializes with add/remove/import and rejects stale snapshots.
// Replaying an already committed order succeeds without changing anything.
func (s *Store) ReorderPlaylist(ctx context.Context, owner, id int64, expected, wanted []string) error {
	return s.inTx(ctx, func(tx pgx.Tx) error {
		var actualOwner int64
		if err := tx.QueryRow(ctx, `SELECT owner_id FROM playlists WHERE id=$1 FOR UPDATE`, id).Scan(&actualOwner); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotFound
			}
			return err
		}
		if actualOwner != owner {
			return ErrNotFound
		}
		rows, err := tx.Query(ctx, `SELECT pt.track_id::text FROM playlist_tracks pt JOIN tracks t ON t.id=pt.track_id WHERE pt.playlist_id=$1 AND t.removed_at IS NULL ORDER BY pt.position, pt.track_id`, id)
		if err != nil {
			return err
		}
		current, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return err
		}
		if slices.Equal(current, wanted) {
			return nil
		}
		if !slices.Equal(current, expected) || !samePlaylistMembers(current, wanted) {
			return ErrPlaylistOrderConflict
		}
		_, err = tx.Exec(ctx, `UPDATE playlist_tracks pt SET position=ordered.pos FROM unnest($2::uuid[]) WITH ORDINALITY AS ordered(track_id,pos) WHERE pt.playlist_id=$1 AND pt.track_id=ordered.track_id`, id, wanted)
		return err
	})
}

func samePlaylistMembers(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	members := make(map[string]bool, len(a))
	for _, id := range a {
		members[id] = true
	}
	for _, id := range b {
		if !members[id] {
			return false
		}
		delete(members, id)
	}
	return len(members) == 0
}
