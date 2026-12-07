package httpapi

import (
	"context"
	"github.com/jackc/pgx/v5"
	"net/http"
)

// Zero is allowed only for server/external streams: no application viewer cap.
// It is not a claim about the media server's measured capacity.
type communicationLimits struct {
	CallSpeakers      int `json:"call_speakers"`
	CallViewers       int `json:"call_viewers"`
	PeerLiveViewers   int `json:"peer_live_viewers"`
	ServerLiveViewers int `json:"server_live_viewers"`
}
type limitReader interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

func readCommunicationLimits(ctx context.Context, q limitReader) (communicationLimits, error) {
	var v communicationLimits
	err := q.QueryRow(ctx, `SELECT call_speakers,call_viewers,peer_live_viewers,server_live_viewers FROM communication_limits WHERE id=true`).Scan(&v.CallSpeakers, &v.CallViewers, &v.PeerLiveViewers, &v.ServerLiveViewers)
	return v, err
}
func (v communicationLimits) valid() bool {
	return v.CallSpeakers >= 2 && v.CallSpeakers <= 32 && v.CallViewers >= 1 && v.CallViewers <= 128 && v.PeerLiveViewers >= 1 && v.PeerLiveViewers <= 128 && v.ServerLiveViewers >= 0 && v.ServerLiveViewers <= 100000
}
func (v communicationLimits) liveLimit(stream liveStream) int {
	if stream.Transport == "peer" && stream.ExternalURL == "" {
		return v.PeerLiveViewers
	}
	return v.ServerLiveViewers
}
func (s *Server) handleCommunicationLimits(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPut {
		var v communicationLimits
		if !decodeJSON(w, r, &v) {
			return
		}
		if !v.valid() {
			writeError(w, 422, "validation_failed", "Собеседники: 2–32; зрители прямого соединения: 1–128; зрители серверного эфира: 0–100000. Ноль снимает прикладной лимит только серверного эфира.")
			return
		}
		_, err := s.store.Pool().Exec(r.Context(), `UPDATE communication_limits SET call_speakers=$1,call_viewers=$2,peer_live_viewers=$3,server_live_viewers=$4 WHERE id=true`, v.CallSpeakers, v.CallViewers, v.PeerLiveViewers, v.ServerLiveViewers)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, v)
		return
	}
	v, err := readCommunicationLimits(r.Context(), s.store.Pool())
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, v)
}
