package httpapi

import (
	"errors"
	"net/http"
	"regexp"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"socialnet/internal/auth"
)

type familyLink struct {
	ID       int64  `json:"id"`
	Username string `json:"username"`
	Role     string `json:"role"`
	Active   bool   `json:"active"`
	Mode     string `json:"mode"`
}

type familyRequest struct {
	Action   string `json:"action"`
	ID       int64  `json:"id"`
	Username string `json:"username"`
	Consent  bool   `json:"consent"`
	PIN      string `json:"pin"`
	Mode     string `json:"mode"`
}

var familyPIN = regexp.MustCompile(`^[0-9]{6}$`)

// The account owner invites an existing friend. Family membership never
// authenticates a different account or gives access to private content.
func (s *Server) handleFamily(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	me := userIDFrom(ctx)
	pool := s.store.Pool()
	if r.Method == http.MethodGet {
		rows, err := pool.Query(ctx, `SELECT f.id,u.username,
    CASE WHEN f.owner_id=$1 THEN 'owner' ELSE 'guardian' END,
    f.accepted_at IS NOT NULL, f.mode
    FROM family_controls f JOIN users u ON u.id=CASE WHEN f.owner_id=$1 THEN f.guardian_id ELSE f.owner_id END
    WHERE (f.owner_id=$1 OR f.guardian_id=$1)
    AND (f.accepted_at IS NOT NULL OR f.created_at>now()-interval '7 days')
    ORDER BY f.owner_id=$1 DESC,f.id DESC`, me)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		links, err := pgx.CollectRows(rows, pgx.RowToStructByPos[familyLink])
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, map[string]any{"items": links})
		return
	}
	var in familyRequest
	if !decodeJSON(w, r, &in) {
		return
	}
	invalid := func() {
		writeError(w, 422, "family_invalid", "Проверьте данные, согласие и шестизначный PIN.")
	}
	unavailable := func() {
		writeError(w, 409, "family_unavailable", "Проверьте, что вы друзья, и обновите список приглашений.")
	}
	var err error
	switch in.Action {
	case "invite":
		name := strings.TrimPrefix(strings.TrimSpace(in.Username), "@")
		if !in.Consent || !usernameRe.MatchString(name) {
			invalid()
			return
		}
		var id int64
		err = pool.QueryRow(ctx, `INSERT INTO family_controls(owner_id,guardian_id)
    SELECT $1,u.id FROM users u
    JOIN follows a ON a.follower_id=$1 AND a.followee_id=u.id
    JOIN follows b ON b.followee_id=$1 AND b.follower_id=u.id
    WHERE u.username=$2 AND u.banned_at IS NULL AND u.deleted_at IS NULL AND u.bot_community_id IS NULL
    AND NOT EXISTS(SELECT FROM blocks WHERE (blocker_id=$1 AND blocked_id=u.id) OR (blocked_id=$1 AND blocker_id=u.id))
    ON CONFLICT (owner_id) DO UPDATE SET id=DEFAULT, guardian_id=EXCLUDED.guardian_id,created_at=now()
    WHERE family_controls.accepted_at IS NULL AND family_controls.created_at<=now()-interval '7 days'
    RETURNING id`, me, name).Scan(&id)
	case "leave":
		// Either party can withdraw consent immediately. Never reopen anything.
		err = pool.QueryRow(ctx, `DELETE FROM family_controls WHERE id=$1 AND (owner_id=$2 OR guardian_id=$2) RETURNING id`, in.ID, me).Scan(&in.ID)
	case "accept", "mode":
		accepting := in.Action == "accept"
		if !familyPIN.MatchString(in.PIN) || accepting && !in.Consent || !accepting && in.Mode != "friends" && in.Mode != "private" {
			invalid()
			return
		}
		var owner int64
		var hash string
		err = pool.QueryRow(ctx, `SELECT f.owner_id,COALESCE(f.pin_hash,'') FROM family_controls f JOIN users u ON u.id=f.owner_id
    WHERE f.id=$1 AND f.guardian_id=$2 AND (f.accepted_at IS NULL)=$3
    AND (NOT $3 OR f.created_at>now()-interval '7 days') AND u.deleted_at IS NULL AND u.banned_at IS NULL`, in.ID, me, accepting).Scan(&owner, &hash)
		if err != nil {
			break
		}
		if !s.mfaLimiter.allow("family:" + strconv.FormatInt(me, 10)) {
			writeError(w, 429, "rate_limited", "Слишком много попыток. Повторите позже.")
			return
		}
		if accepting {
			in.Mode = "friends"
			hash, err = auth.HashPassword(in.PIN)
		} else {
			var valid bool
			valid, err = auth.VerifyPassword(in.PIN, hash)
			if err == nil && !valid {
				writeError(w, 403, "family_pin", "Неверный PIN.")
				return
			}
		}
		if err != nil {
			break
		}
		err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
			// Same lock order as UpdatePrivacy. Lowering the policy never loosens
			// the owner's existing settings automatically.
			if err := tx.QueryRow(ctx, `SELECT id FROM users WHERE id=$1 AND deleted_at IS NULL FOR NO KEY UPDATE`, owner).Scan(&owner); err != nil {
				return err
			}
			if err := tx.QueryRow(ctx, `UPDATE family_controls SET mode=$4,pin_hash=$5,accepted_at=COALESCE(accepted_at,now())
        WHERE id=$1 AND guardian_id=$2 AND (accepted_at IS NULL)=$3
        AND (NOT $3 OR created_at>now()-interval '7 days') RETURNING id`, in.ID, me, accepting, in.Mode, hash).Scan(&in.ID); err != nil {
				return err
			}
			_, err := tx.Exec(ctx, `UPDATE users SET searchable=false,
       profile_visibility=CASE WHEN $2 OR profile_visibility='only_me' THEN 'only_me' ELSE 'friends' END,
       online_visibility=CASE WHEN $2 OR online_visibility='only_me' THEN 'only_me' ELSE 'friends' END,
       friends_visibility=CASE WHEN $2 OR friends_visibility='only_me' THEN 'only_me' ELSE 'friends' END,
       message_privacy=CASE WHEN $2 OR message_privacy='nobody' THEN 'nobody' ELSE 'friends' END,
       updated_at=now() WHERE id=$1`, owner, in.Mode == "private")
			return err
		})
	default:
		invalid()
		return
	}
	var fk *pgconn.PgError
	if errors.Is(err, pgx.ErrNoRows) || errors.As(err, &fk) && fk.Code == "23503" {
		unavailable()
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	s.event(r, me, "family_"+in.Action)
	w.WriteHeader(http.StatusNoContent)
}
