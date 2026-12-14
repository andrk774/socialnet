package store

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"socialnet/internal/musiclist"
)

type ListChoice struct {
	ID      string `json:"id"`
	Seconds int    `json:"seconds"`
}
type ListResult struct {
	Item             musiclist.Item `json:"item"`
	Status           string         `json:"status"`
	Choices          []ListChoice   `json:"choices,omitempty"`
	NextChoiceOffset int            `json:"next_choice_offset,omitempty"`
}

const choicePageSize = 12

// Look up all titles in one query. A unique match is never inferred from a
// truncated text-search page. Bound the number of alternate recordings returned.
func (s *Store) PreviewList(ctx context.Context, owner int64, items []musiclist.Item, offset int) ([]ListResult, error) {
	data, err := json.Marshal(items)
	if err != nil {
		return nil, err
	}
	results := make([]ListResult, len(items))
	for n, item := range items {
		results[n] = ListResult{Item: item, Status: "ready"}
	}
	rows, err := s.pool.Query(ctx, `
 WITH entries AS (
 SELECT ord-1 AS idx, v->>'kind' AS kind, lower(v->>'artist') AS artist, lower(coalesce(v->>'title','')) AS title
 FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS e(v,ord)
 ), matches AS (
 SELECT e.idx,t.id::text AS id,t.duration_sec,row_number() OVER(PARTITION BY e.idx ORDER BY t.created_at DESC,t.id) AS seq
 FROM entries e JOIN tracks t ON lower(btrim(regexp_replace(t.artist, '[[:space:]]+', ' ', 'g')))=e.artist AND lower(btrim(regexp_replace(t.title, '[[:space:]]+', ' ', 'g')))=e.title
 WHERE e.kind='track' AND t.removed_at IS NULL)
 SELECT idx,id,duration_sec,seq FROM matches WHERE seq>$3 AND seq<=$4
 UNION ALL SELECT e.idx,'',0,0 FROM entries e JOIN music_import_favorites f ON f.user_id=$2
 AND f.kind=e.kind AND lower(f.artist)=e.artist AND lower(f.title)=e.title
 ORDER BY 1,4`, data, owner, offset, offset+choicePageSize+1)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var n, seq int
		var c ListChoice
		if err = rows.Scan(&n, &c.ID, &c.Seconds, &seq); err != nil {
			return nil, err
		}
		if c.ID == "" {
			results[n].Status = "existing"
		} else if seq > offset+choicePageSize {
			results[n].NextChoiceOffset = offset + choicePageSize
		} else {
			results[n].Choices = append(results[n].Choices, c)
		}
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	seen := map[[4]string]bool{}
	for i := range results {
		r := &results[i]
		v := &r.Item
		key := [4]string{v.Kind, strings.ToLower(v.Artist), strings.ToLower(v.Title), strings.ToLower(v.Playlist)}
		if seen[key] {
			r.Status = "duplicate"
			v.Skip = true
			r.NextChoiceOffset = 0
			r.Choices = nil
			continue
		}
		seen[key] = true
		if v.Kind == "track" {
			switch len(r.Choices) {
			case 0:
				r.Status = "missing"
			case 1:
				if offset == 0 {
					v.TrackID = r.Choices[0].ID
				} else {
					r.Status = "choose"
				}
			default:
				r.Status = "choose"
			}
		}
	}
	return results, nil
}

// All rows in an import are committed together. The same owner and list
// identity resolve to one playlist on retries, including a lost HTTP reply.
func (s *Store) SaveList(ctx context.Context, owner int64, source, requestID string, items []musiclist.Item) ([]ListResult, error) {
	out := make([]ListResult, len(items))
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, owner); err != nil {
			return err
		}
		var hash [32]byte
		if requestID != "" {
			data, err := json.Marshal([]any{source, items})
			if err != nil {
				return err
			}
			hash = sha256.Sum256(data)
			var previous []byte
			var statuses []string
			err = tx.QueryRow(ctx, `SELECT fingerprint,statuses FROM music_list_receipts WHERE user_id=$1 AND request_id=$2`, owner, requestID).Scan(&previous, &statuses)
			if err == nil {
				if !bytes.Equal(previous, hash[:]) || len(statuses) != len(items) {
					return ErrImportConflict
				}
				for i, status := range statuses {
					out[i] = ListResult{Item: items[i], Status: status}
				}
				return nil
			}
			if !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
		}
		playlists := map[string]int64{}
		for i, v := range items {
			out[i] = ListResult{Item: v, Status: "skipped"}
			if v.Skip {
				continue
			}
			if v.Kind != "track" {
				tag, err := tx.Exec(ctx, `INSERT INTO music_import_favorites(user_id,kind,artist,title) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`, owner, v.Kind, v.Artist, v.Title)
				if err != nil {
					return err
				}
				if tag.RowsAffected() > 0 {
					out[i].Status = "imported"
				}
				continue
			}
			if v.TrackID == "" {
				out[i].Status = "missing"
				continue
			}
			var valid string
			err := tx.QueryRow(ctx, `SELECT id::text FROM tracks WHERE id=$1::uuid AND removed_at IS NULL
 AND lower(btrim(regexp_replace(artist, '[[:space:]]+', ' ', 'g')))=lower($2) AND lower(btrim(regexp_replace(title, '[[:space:]]+', ' ', 'g')))=lower($3) FOR SHARE`, v.TrackID, v.Artist, v.Title).Scan(&valid)
			if errors.Is(err, pgx.ErrNoRows) {
				out[i].Status = "missing"
				continue
			}
			if err != nil {
				return err
			}
			title := v.Playlist
			key := fmt.Sprintf("list:%x", sha256.Sum256([]byte(source+"\x00"+strings.ToLower(title))))
			pid := playlists[key]
			if pid == 0 {
				err = tx.QueryRow(ctx, `SELECT playlist_id FROM music_playlist_imports WHERE owner_id=$1 AND import_key=$2`, owner, key).Scan(&pid)
				if errors.Is(err, pgx.ErrNoRows) {
					if err = tx.QueryRow(ctx, `INSERT INTO playlists(owner_id,title) VALUES ($1,$2) RETURNING id`, owner, title).Scan(&pid); err != nil {
						return err
					}
					_, err = tx.Exec(ctx, `INSERT INTO music_playlist_imports(owner_id,import_key,playlist_id) VALUES($1,$2,$3)`, owner, key, pid)
				}
				if err != nil {
					return err
				}
				if err = tx.QueryRow(ctx, `SELECT id FROM playlists WHERE owner_id=$1 AND id=$2 FOR UPDATE`, owner, pid).Scan(&pid); err != nil {
					return err
				}
				playlists[key] = pid
			}
			tag, err := tx.Exec(ctx, `INSERT INTO playlist_tracks(playlist_id,track_id,position)
 SELECT $1,$2::uuid,coalesce(max(position),0)+1 FROM playlist_tracks WHERE playlist_id=$1 ON CONFLICT DO NOTHING`, pid, valid)
			if err != nil {
				return err
			}
			if tag.RowsAffected() == 1 {
				out[i].Status = "imported"
			}
		}
		for _, pid := range playlists {
			var size int
			if err := tx.QueryRow(ctx, `SELECT count(*) FROM playlist_tracks WHERE playlist_id=$1`, pid).Scan(&size); err != nil {
				return err
			}
			if size > 1000 {
				return ErrPlaylistLimit
			}
		}
		if requestID != "" {
			statuses := make([]string, len(out))
			for i, row := range out {
				statuses[i] = row.Status
			}
			if _, err := tx.Exec(ctx, `INSERT INTO music_list_receipts(user_id,request_id,fingerprint,statuses) VALUES($1,$2,$3,$4)`, owner, requestID, hash[:], statuses); err != nil {
				return err
			}
			_, err := tx.Exec(ctx, `DELETE FROM music_list_receipts WHERE user_id=$1 AND request_id IN (
                SELECT request_id FROM music_list_receipts WHERE user_id=$1 ORDER BY created_at DESC,request_id OFFSET 20)`, owner)
			return err
		}
		return nil
	})
	return out, err
}
