package httpapi

import (
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

type learnLesson struct {
	Best  int    `json:"best"`
	Level int    `json:"level"`
	Day   string `json:"day"`
}
type learnProfile struct {
	Lessons map[string]learnLesson `json:"lessons"`
	Words   []string               `json:"words"`
	Days    []string               `json:"days"`
	Team    bool                   `json:"team"`
}
type learnSnapshot struct {
	Owner    int64        `json:"owner"`
	Revision int64        `json:"revision"`
	Profile  learnProfile `json:"profile"`
}

var learnKey = regexp.MustCompile(`^[a-z][a-z0-9-]{1,39}$`)

func (p learnProfile) valid(now time.Time) bool {
	if p.Lessons == nil || p.Words == nil || p.Days == nil || len(p.Lessons) > 128 || len(p.Words) > 300 || len(p.Days) > 366 {
		return false
	}
	validDay := func(day string) bool {
		d, err := time.Parse(time.DateOnly, day)
		return err == nil && d.Year() >= 2020 && !d.After(now.UTC().Add(24*time.Hour))
	}
	for i, d := range p.Days {
		if !validDay(d) || i > 0 && d <= p.Days[i-1] {
			return false
		}
	}
	for k, l := range p.Lessons {
		if !learnKey.MatchString(k) || !validDay(l.Day) || l.Best < 0 || l.Best > 3 || l.Level < 0 || l.Level > 4 {
			return false
		}
	}
	seen := make(map[string]bool)
	for _, v := range p.Words {
		key := strings.ToLower(v)
		if strings.TrimSpace(v) != v || v == "" || utf8.RuneCountInString(v) > 80 || strings.ContainsAny(v, "\x00\r\n") || seen[key] {
			return false
		}
		seen[key] = true
	}
	return true
}

// Return only the sum of active days for opted-in, reciprocal, unblocked friends.
// This is a self-reported challenge, never used for entitlements or account rewards.
const learnFriendsSQL = `
SELECT count(*) FROM follows a
JOIN follows b ON a.follower_id=b.followee_id AND a.followee_id=b.follower_id
JOIN users u ON u.id=a.followee_id AND u.banned_at IS NULL
JOIN learn_profiles p ON p.user_id=u.id AND p.profile->>'team'='true'
CROSS JOIN LATERAL jsonb_array_elements_text(p.profile->'days') AS t(day)
WHERE a.follower_id=$1 AND u.id<>$1
AND t.day BETWEEN $2 AND $3
AND NOT EXISTS(SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=u.id)
OR (blocker_id=u.id AND blocked_id=$1))`

func (s *Server) handleLearn(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	ctx := r.Context()
	uid := userIDFrom(ctx)
	now := time.Now().UTC()
	doc := learnSnapshot{Owner: uid, Profile: learnProfile{Lessons: map[string]learnLesson{}, Words: []string{}, Days: []string{}}}
	pool := s.store.Pool()
	if r.Method == http.MethodGet {
		var raw []byte
		err := pool.QueryRow(ctx, "SELECT revision,profile FROM learn_profiles WHERE user_id=$1", uid).Scan(&doc.Revision, &raw)
		if err == nil {
			err = json.Unmarshal(raw, &doc.Profile)
		}
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			s.internalError(w, r, err)
			return
		}
	} else {
		var change learnSnapshot
		r.Body = http.MaxBytesReader(w, r.Body, 256<<10)
		if !decodeJSON(w, r, &change) {
			return
		}
		if change.Owner != uid {
			writeError(w, 403, "wrong_account", "Account changed")
			return
		}
		if change.Revision < 0 || !change.Profile.valid(now) {
			writeError(w, 422, "invalid_progress", "Invalid learning profile")
			return
		}
		doc = change
		raw, err := json.Marshal(doc.Profile)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if doc.Revision == 0 {
			err = pool.QueryRow(ctx, `INSERT INTO learn_profiles(user_id,revision,profile) VALUES($1,1,$2)
     ON CONFLICT DO NOTHING RETURNING revision`, uid, raw).Scan(&doc.Revision)
		} else {
			err = pool.QueryRow(ctx, `UPDATE learn_profiles SET revision=revision+1,profile=$2
     WHERE user_id=$1 AND revision=$3 RETURNING revision`, uid, raw, doc.Revision).Scan(&doc.Revision)
		}
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, 409, "stale_progress", "Refresh learning profile")
			return
		}
		if err != nil {
			s.internalError(w, r, err)
			return
		}
	}
	days := 0
	if doc.Profile.Team {
		err := pool.QueryRow(ctx, learnFriendsSQL, uid, now.AddDate(0, 0, -6).Format(time.DateOnly), now.Format(time.DateOnly)).Scan(&days)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
	}
	writeJSON(w, 200, struct {
		learnSnapshot
		FriendDays int `json:"friendDays"`
	}{doc, days})
}
