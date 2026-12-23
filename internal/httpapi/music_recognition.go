package httpapi

import (
	"context"
	"encoding/binary"
	"errors"
	"io"
	"math/bits"
	"net/http"
	"os"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"socialnet/internal/av"
	"socialnet/internal/store"
)

// Eight seconds at 8 kHz, 1024-sample windows every 256 samples. The
// first two windows are used for the time differences.
const recognitionWords = (8*8000-1024)/256 + 1 - 2
const recognitionBits = recognitionWords * 32
const recognitionThreshold = recognitionBits * 34 / 100
const recognitionMargin = recognitionBits * 2 / 100

var recognitionSlots = make(chan struct{}, 2)

func parseRecognitionQuery(data []byte) ([]uint32, bool) {
	if len(data) != recognitionWords*4 {
		return nil, false
	}
	words := make([]uint32, recognitionWords)
	unique := make(map[uint32]bool)
	for i := range words {
		word := binary.LittleEndian.Uint32(data[i*4:])
		words[i] = word
		if count := bits.OnesCount32(word); count >= 6 && count <= 26 {
			unique[word] = true
		}
	}
	return words, len(unique) >= recognitionWords*3/4
}

// Search all offsets. Check a sparse subset before the full distance so
// unrelated audio, with about 50% of bits different, is cheap to reject.
func recognitionDistance(signature []byte, query []uint32) int {
	best := recognitionBits
	if len(query) != recognitionWords {
		return best
	}
	for offset := 0; offset+4*len(query) <= len(signature); offset += 4 {
		data := signature[offset:]
		difference := 0
		for j := 0; j < len(query); j += 16 {
			difference += bits.OnesCount32(binary.LittleEndian.Uint32(data[j*4:]) ^ query[j])
		}
		if difference > 16*32*43/100 {
			continue
		}
		difference = 0
		for j, w := range query {
			difference += bits.OnesCount32(binary.LittleEndian.Uint32(data[j*4:]) ^ w)
			if difference >= best {
				break
			}
		}
		if difference < best {
			best = difference
		}
	}
	return best
}

func (s *Server) handleMusicRecognition(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	user := userIDFrom(r.Context())
	if !s.uploadLimiter.allow("recognition:" + strconv.FormatInt(user, 10)) {
		writeError(w, 429, "rate_limited", "try again later")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 2048)
	var payload struct {
		Fingerprint []byte `json:"fingerprint"`
	}
	if !decodeJSON(w, r, &payload) {
		return
	}
	query, ok := parseRecognitionQuery(payload.Fingerprint)
	if !ok {
		writeError(w, 422, "invalid_fingerprint", "expected a valid eight-second fingerprint")
		return
	}
	select {
	case recognitionSlots <- struct{}{}:
		defer func() { <-recognitionSlots }()
	default:
		writeError(w, 503, "busy", "recognition busy")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	rows, err := s.store.Pool().Query(ctx, `SELECT t.id::text,t.title,t.artist,f.signature
        FROM track_fingerprints f JOIN tracks t ON t.id=f.track_id
        WHERE f.signature IS NOT NULL AND t.removed_at IS NULL AND octet_length(f.signature)>=$1`, recognitionWords*4)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer rows.Close()
	var match, title, artist string
	best, second, indexed := recognitionBits, recognitionBits, 0
	for rows.Next() {
		var id, name, by string
		var data []byte
		if err = rows.Scan(&id, &name, &by, &data); err != nil {
			s.internalError(w, r, err)
			return
		}
		indexed++
		d := recognitionDistance(data, query)
		// Multiple uploads of the same artist/title are a single result.
		same := name == title && by == artist
		if d < best {
			if !same {
				second = best
			}
			match, title, artist, best = id, name, by, d
		} else if !same && d < second {
			second = d
		}
	}
	if errors.Is(ctx.Err(), context.DeadlineExceeded) {
		writeError(w, 503, "busy", "recognition timed out")
		return
	}
	if err = rows.Err(); err != nil {
		s.internalError(w, r, err)
		return
	}
	var track *store.Track
	// Require both an absolute match and a margin over competing titles.
	if best <= recognitionThreshold && second-best >= recognitionMargin {
		track, err = s.store.Track(ctx, user, match)
		if errors.Is(err, store.ErrNotFound) || (err == nil && track.Removed) {
			track = nil
		} else if err != nil {
			s.internalError(w, r, err)
			return
		}
	}
	writeJSON(w, 200, map[string]any{"track": track, "indexed": indexed})
}

// Index existing and future uploads in the background, one at a time. A
// lease avoids duplicate decoding by replicas and recovers after interruption.
func (s *Server) RunMusicRecognitionWorker(ctx context.Context) {
	if !av.Available() {
		return
	}
	delay := time.Second
	for {
		select {
		case <-ctx.Done():
			return
		case <-time.After(delay):
		}
		delay = time.Second
		select {
		case s.avSem <- struct{}{}:
		default:
			continue
		}
		err := s.indexNextTrack(ctx)
		<-s.avSem
		if errors.Is(err, pgx.ErrNoRows) {
			delay = 20 * time.Second
		} else if err != nil && ctx.Err() == nil {
			s.log.Warn("music recognition indexing", "err", err)
			delay = 5 * time.Second
		}
	}
}

func (s *Server) indexNextTrack(parent context.Context) error {
	ctx, cancel := context.WithTimeout(parent, 90*time.Second)
	defer cancel()
	var id string
	err := s.store.Pool().QueryRow(ctx, `INSERT INTO track_fingerprints(track_id,retry_at)
        SELECT t.id,now()+interval '15 minutes'
        FROM tracks t LEFT JOIN track_fingerprints f ON f.track_id=t.id
        WHERE t.removed_at IS NULL AND t.duration_sec >= 8 AND f.signature IS NULL
        AND (f.retry_at IS NULL OR f.retry_at<now())
        ORDER BY t.created_at DESC,t.id LIMIT 1
        ON CONFLICT(track_id) DO UPDATE SET retry_at=excluded.retry_at
        WHERE track_fingerprints.signature IS NULL AND track_fingerprints.retry_at<now()
        RETURNING track_id::text`).Scan(&id)
	if err != nil {
		return err
	}
	path, err := s.avStore.Path("tracks", id, "audio.mp3")
	if err != nil {
		return err
	}
	if remote := s.avStore.Remote; remote != nil {
		key, err := s.avStore.Key("tracks", id, "audio.mp3")
		if err != nil {
			return err
		}
		obj, err := remote.Get(ctx, key, "")
		if err != nil {
			return err
		}
		defer func() { _ = obj.Body.Close() }()
		dir, err := s.avStore.TempDir()
		if err != nil {
			return err
		}
		tmp, err := os.CreateTemp(dir, "recognition-*.mp3")
		if err != nil {
			return err
		}
		path = tmp.Name()
		defer func() { _ = os.Remove(path) }()
		n, err := io.Copy(tmp, io.LimitReader(obj.Body, maxTrackBytes+1))
		closeErr := tmp.Close()
		if err != nil {
			return err
		}
		if closeErr != nil {
			return closeErr
		}
		if n > maxTrackBytes {
			return errors.New("audio exceeds track limit")
		}
	}
	signature, err := av.RecognitionSignature(ctx, path)
	if err != nil {
		return err
	}
	_, err = s.store.Pool().Exec(ctx, `UPDATE track_fingerprints SET signature=$2 WHERE track_id=$1`, id, signature)
	return err
}
