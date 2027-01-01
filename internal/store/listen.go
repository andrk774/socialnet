package store

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
)

// ListenSave contains only references to catalogue tracks, never client-provided
// metadata, URLs, device identifiers or a history of earlier selections.
type ListenSave struct {
	ProfileStatus bool     `json:"profile_status,omitempty"`
	IDs           []string `json:"ids"`
	Index         int      `json:"index"`
	PositionMS    int      `json:"position_ms"`
	Playing       bool     `json:"playing"`
	Sharing       bool     `json:"sharing"`
	Revision      string   `json:"revision,omitempty"`
	Poll          []string `json:"poll,omitempty"`
}
type ListenState struct {
	Tracks      []Track `json:"tracks"`
	Index       int     `json:"index"`
	PositionMS  int     `json:"position_ms"`
	Playing     bool    `json:"playing"`
	Sharing     bool    `json:"sharing"`
	Revision    string  `json:"revision"`
	ResumeAudio bool    `json:"resume_audio,omitempty"`
}
type ListenFriend struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}
type ListenLive struct {
	Track      Track `json:"track"`
	PositionMS int   `json:"position_ms"`
	Playing    bool  `json:"playing"`
}

var ErrListenPrivate = errors.New("profile or presence visible only to owner")

// A new source is selected explicitly, without a revision. Heartbeats require
// compare-and-swap, so an old device cannot undo a takeover or a deletion.
func (s *Store) SaveListen(ctx context.Context, me int64, v ListenSave) (string, error) {
	var revision string
	var available, allowed bool
	err := s.pool.QueryRow(ctx, `
        SELECT EXISTS(SELECT 1 FROM tracks WHERE id=$2::uuid AND removed_at IS NULL),
               profile_visibility IN ('everyone','friends') AND online_visibility IN ('everyone','friends')
        FROM users WHERE id=$1`, me, v.IDs[v.Index]).Scan(&available, &allowed)
	if err != nil {
		return "", err
	}
	if !available {
		return "", ErrNotFound
	}
	if (v.Sharing || v.ProfileStatus) && !allowed {
		return "", ErrListenPrivate
	}
	if len(v.Poll) == 0 {
		v.Poll = nil
	} else {
		var eligible int
		err = s.pool.QueryRow(ctx, "SELECT count(*) FROM tracks WHERE id=ANY($1::text[]::uuid[]) AND removed_at IS NULL", v.Poll).Scan(&eligible)
		if err != nil {
			return "", err
		}
		if eligible != len(v.Poll) {
			return "", ErrNotFound
		}
	}
	if v.Revision == "" {
		err = s.pool.QueryRow(ctx, `
            INSERT INTO music_listen (user_id, ids, selected, position_ms, playing, sharing, poll, profile_status)
            VALUES ($1,$2::text[]::uuid[],$3,$4,$5,$6,$7::text[]::uuid[],$8)
            ON CONFLICT (user_id) DO UPDATE SET ids=excluded.ids, selected=excluded.selected,
                position_ms=excluded.position_ms, playing=excluded.playing, sharing=excluded.sharing,
                profile_status=excluded.profile_status,poll=excluded.poll,poll_round=excluded.poll_round, revision=excluded.revision, saved_at=now()
            RETURNING revision::text`, me, v.IDs, v.Index, v.PositionMS, v.Playing, v.Sharing, v.Poll, v.ProfileStatus).Scan(&revision)
	} else {
		err = s.pool.QueryRow(ctx, `
            UPDATE music_listen SET ids=$2::text[]::uuid[], selected=$3, position_ms=$4,
                playing=$5, sharing=$6, profile_status=$10, revision=gen_random_uuid(), saved_at=now(),poll=$8::text[]::uuid[],
                poll_round=CASE WHEN poll IS NOT DISTINCT FROM $8::text[]::uuid[]
                  AND ids[selected+1]=$9::uuid AND saved_at>now()-interval '18 seconds'
                  THEN poll_round ELSE gen_random_uuid() END
            WHERE user_id=$1 AND revision=$7::uuid
            RETURNING revision::text`, me, v.IDs, v.Index, v.PositionMS, v.Playing, v.Sharing, v.Revision, v.Poll, v.IDs[v.Index], v.ProfileStatus).Scan(&revision)
		if errors.Is(err, pgx.ErrNoRows) {
			return "", ErrConflict
		}
	}
	return revision, err
}

func (s *Store) ClearListen(ctx context.Context, me int64) error {
	_, err := s.pool.Exec(ctx, "DELETE FROM music_listen WHERE user_id=$1", me)
	return err
}

// Clients refresh a live session every six seconds. Extrapolate between
// heartbeats using the database clock, never wall clocks from two devices.
const listenFresh = `l.saved_at > now()-interval '18 seconds'`

func listenPosition(ms, age, duration int, playing bool) int {
	if playing {
		ms += max(age, 0)
	}
	if duration > 0 {
		ms = min(ms, duration*1000-1)
	}
	return max(ms, 0)
}

func (s *Store) ListenState(ctx context.Context, me int64) (*ListenState, error) {
	var ids []string
	var state ListenState
	var selected, age int
	err := s.pool.QueryRow(ctx, `
        SELECT ids::text[], selected, position_ms, playing AND `+listenFresh+`,
               sharing AND `+listenFresh+`, revision::text,
               playing AND NOT sharing AND NOT (`+listenFresh+`) AND saved_at>now()-interval '10 minutes',
               LEAST(18000,extract(epoch FROM now()-saved_at)*1000)::int
        FROM music_listen l WHERE user_id=$1`, me).Scan(&ids, &selected, &state.PositionMS, &state.Playing, &state.Sharing, &state.Revision, &state.ResumeAudio, &age)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	tracks, err := s.queryTracks(ctx, false, trackSelect+`
        FROM tracks t WHERE t.id=ANY($2::text[]::uuid[]) AND t.removed_at IS NULL`, me, ids)
	if err != nil {
		return nil, err
	}
	byID := make(map[string]Track, len(tracks))
	for _, t := range tracks {
		byID[t.ID] = t
	}
	if len(tracks) == 0 {
		return nil, nil
	}
	// Keep intentional repetitions. If the selected track was taken down,
	// resume paused at the next surviving track (or the last one).
	for i, id := range ids {
		if i == selected {
			state.Index = len(state.Tracks)
		}
		if t, ok := byID[id]; ok {
			state.Tracks = append(state.Tracks, t)
		}
	}
	if t, ok := byID[ids[selected]]; ok {
		state.PositionMS = listenPosition(state.PositionMS, age, t.DurationSec, state.Playing)
	} else {
		state.Index = min(state.Index, len(state.Tracks)-1)
		state.PositionMS, state.Playing, state.Sharing, state.ResumeAudio = 0, false, false, false
	}
	return &state, nil
}

// Same visibility criteria for discovery and playback. A queue is never read
// by the friend endpoints. Even the in_my_music flag is relative to the viewer.
const listenVisible = `
    FROM music_listen l
    JOIN users u ON u.id=l.user_id
    JOIN tracks t ON t.id=l.ids[l.selected+1] AND t.removed_at IS NULL
    JOIN follows a ON a.follower_id=$1 AND a.followee_id=u.id
    JOIN follows b ON b.follower_id=u.id AND b.followee_id=$1
    WHERE l.sharing AND ` + listenFresh + `
      AND u.id<>$1 AND u.banned_at IS NULL
      AND u.profile_visibility IN ('everyone','friends') AND u.online_visibility IN ('everyone','friends')
      AND NOT EXISTS (SELECT 1 FROM blocks WHERE blocker_id=$1 AND blocked_id=u.id)
      AND NOT EXISTS (SELECT 1 FROM blocks WHERE blocker_id=u.id AND blocked_id=$1)`

func (s *Store) ListenFriends(ctx context.Context, me int64) ([]ListenFriend, error) {
	rows, err := s.pool.Query(ctx, `SELECT u.id,coalesce(nullif(btrim(u.first_name||' '||u.last_name),''),u.username::text)`+listenVisible+`
        ORDER BY u.id LIMIT 100`, me)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return pgx.CollectRows(rows, pgx.RowToStructByPos[ListenFriend])
}

func (s *Store) FriendListen(ctx context.Context, me, owner int64) (*ListenLive, error) {
	var result ListenLive
	var id string
	var age int
	err := s.pool.QueryRow(ctx, `SELECT t.id::text,l.position_ms,l.playing,
        (extract(epoch FROM now()-l.saved_at)*1000)::int`+listenVisible+` AND u.id=$2`, me, owner).
		Scan(&id, &result.PositionMS, &result.Playing, &age)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	track, err := s.Track(ctx, me, id)
	if err != nil {
		return nil, err
	}
	if track.Removed {
		return nil, ErrNotFound
	}
	result.Track = *track
	result.PositionMS = listenPosition(result.PositionMS, age, track.DurationSec, result.Playing)
	return &result, nil
}

// MusicProfileStatus never contains the playback queue, position or a media URL.
type MusicProfileStatus struct {
	ID     string `json:"id"`
	Title  string `json:"title"`
	Artist string `json:"artist"`
}

// The profile badge and a friends-only joint session are separate opt-ins.
// Evaluate visibility and blocks on every read, including after privacy changes.
func (s *Store) ProfileMusic(ctx context.Context, me, owner int64) (*MusicProfileStatus, error) {
	var result MusicProfileStatus
	err := s.pool.QueryRow(ctx, `
		SELECT t.id::text, t.title, t.artist
		FROM music_listen l
		JOIN users u ON u.id=l.user_id
		JOIN tracks t ON t.id=l.ids[l.selected+1] AND t.removed_at IS NULL
		WHERE u.id=$2 AND u.banned_at IS NULL AND l.playing AND l.profile_status AND `+listenFresh+`
		  AND u.profile_visibility IN ('everyone','friends') AND u.online_visibility IN ('everyone','friends')
		  AND (u.id=$1 OR (u.profile_visibility='everyone' AND u.online_visibility='everyone')
		    OR (EXISTS (SELECT 1 FROM follows WHERE follower_id=$1 AND followee_id=u.id)
		        AND EXISTS (SELECT 1 FROM follows WHERE follower_id=u.id AND followee_id=$1)))
		  AND NOT EXISTS (SELECT 1 FROM blocks WHERE blocker_id=$1 AND blocked_id=u.id)
		  AND NOT EXISTS (SELECT 1 FROM blocks WHERE blocker_id=u.id AND blocked_id=$1)
		  AND NOT EXISTS (SELECT 1 FROM music_track_preferences WHERE user_id=u.id AND track_id=t.id AND hidden)`,
		me, owner).Scan(&result.ID, &result.Title, &result.Artist)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &result, nil
}
