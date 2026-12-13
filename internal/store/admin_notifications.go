package store

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5"
)

var ErrAdminNotificationForbidden = errors.New("administrator required")

type AdminNotificationReceipt struct {
	EmailQueued    bool  `json:"email_queued"`
	NotificationID int64 `json:"notification_id"`
	MessageID      int64 `json:"message_id"`
	ConversationID int64 `json:"conversation_id"`
	Replayed       bool  `json:"replayed"`
}

// One transaction covers the message, inbox notification and idempotency receipt.
// The administrator id is authenticated, the sender is always server-owned.
func (s *Store) SendAdminNotification(ctx context.Context, actor, recipient int64, key, kind, body string, sendEmail bool) (*AdminNotificationReceipt, error) {
	var receipt *AdminNotificationReceipt
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		var err error
		receipt, err = sendAdminNotificationTx(ctx, tx, actor, recipient, key, kind, body, sendEmail)
		return err
	})
	return receipt, err
}

func sendAdminNotificationTx(ctx context.Context, tx pgx.Tx, actor, recipient int64, key, kind, body string, sendEmail bool) (*AdminNotificationReceipt, error) {
	receipt := &AdminNotificationReceipt{}
	payload := []any{recipient, kind, body}
	// Preserve hashes of requests accepted before the email option existed.
	if sendEmail {
		payload = append(payload, true)
	}
	encoded, _ := json.Marshal(payload)
	digest := sha256.Sum256(encoded)
	err := func() error {
		var allowed bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND role='admin' AND banned_at IS NULL AND deleted_at IS NULL)`, actor).Scan(&allowed); err != nil {
			return err
		}
		if !allowed {
			return ErrAdminNotificationForbidden
		}
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, fmt.Sprintf("admin-notification:%d:%s", actor, key)); err != nil {
			return err
		}
		var previous []byte
		err := tx.QueryRow(ctx, `SELECT notification_id,message_id,conversation_id,email_queued,payload_hash FROM admin_notification_requests WHERE actor_id=$1 AND request_id=$2::uuid`, actor, key).Scan(&receipt.NotificationID, &receipt.MessageID, &receipt.ConversationID, &receipt.EmailQueued, &previous)
		if err == nil {
			if !bytes.Equal(previous, digest[:]) {
				return ErrConflict
			}
			receipt.Replayed = true
			return nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		var target int64
		err = tx.QueryRow(ctx, `SELECT id FROM users WHERE id=$1 AND deleted_at IS NULL AND banned_at IS NULL AND bot_community_id IS NULL AND system_identity IS NULL FOR SHARE`, recipient).Scan(&target)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		var sender int64
		err = tx.QueryRow(ctx, `SELECT id FROM users WHERE system_identity=$1 AND password_hash='!bot' AND banned_at IS NULL AND deleted_at IS NULL FOR SHARE`, kind).Scan(&sender)
		if err != nil {
			return err
		}
		a, b := pair(sender, recipient)
		if err = tx.QueryRow(ctx, `INSERT INTO conversations(user_a,user_b) VALUES($1,$2) ON CONFLICT(user_a,user_b) DO UPDATE SET user_a=EXCLUDED.user_a RETURNING id`, a, b).Scan(&receipt.ConversationID); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `INSERT INTO conversation_state(conversation_id,user_id) VALUES($1,$2),($1,$3) ON CONFLICT DO NOTHING`, receipt.ConversationID, a, b); err != nil {
			return err
		}
		if err = tx.QueryRow(ctx, `INSERT INTO messages(conversation_id,sender_id,body) VALUES($1,$2,$3) RETURNING id`, receipt.ConversationID, sender, body).Scan(&receipt.MessageID); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `UPDATE conversations SET last_message_id=$2 WHERE id=$1`, receipt.ConversationID, receipt.MessageID); err != nil {
			return err
		}
		if err = tx.QueryRow(ctx, `INSERT INTO notifications(user_id,type,actor_id,body,conversation_id) VALUES($1,$2,$3,$4,$5) RETURNING id`, recipient, "admin_"+kind, sender, body, receipt.ConversationID).Scan(&receipt.NotificationID); err != nil {
			return err
		}
		if sendEmail {
			subject := "Служебное уведомление SocialNet"
			if kind == "team" {
				subject = "Сообщение от команды SocialNet"
			}
			tag, e := tx.Exec(ctx, `INSERT INTO mail_outbox(to_addr,subject,body,notice_user_id)
 SELECT email,$2,$3,id FROM users WHERE id=$1 AND email_verified_at IS NOT NULL AND char_length(email) BETWEEN 3 AND 254`, recipient, subject, body)
			if e != nil {
				return e
			}
			receipt.EmailQueued = tag.RowsAffected() == 1
		}
		_, err = tx.Exec(ctx, `INSERT INTO admin_notification_requests(actor_id,request_id,recipient_id,payload_hash,notification_id,message_id,conversation_id,email_queued) VALUES($1,$2::uuid,$3,$4,$5,$6,$7,$8)`, actor, key, recipient, digest[:], receipt.NotificationID, receipt.MessageID, receipt.ConversationID, receipt.EmailQueued)
		return err
	}()
	return receipt, err
}
