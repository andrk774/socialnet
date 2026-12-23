package store

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"slices"

	"github.com/jackc/pgx/v5"
)

const notificationRecipients = `deleted_at IS NULL AND banned_at IS NULL AND bot_community_id IS NULL AND system_identity IS NULL`

type AdminNotificationBatch struct {
	SendEmail   bool   `json:"send_email"`
	EmailQueued int    `json:"email_queued"`
	RequestID   string `json:"request_id"`
	Total       int    `json:"total"`
	Processed   int    `json:"processed"`
	Skipped     int    `json:"skipped"`
	Status      string `json:"status"`
	Replayed    bool   `json:"replayed"`
}
type AdminNotificationDelivery struct {
	Recipient int64
	Receipt   *AdminNotificationReceipt
}

func (s *Store) AdminNotificationRecipientCount(ctx context.Context, scope AdminScope) (int, error) {
	var n int
	where, args := scope.predicate()
	err := s.pool.QueryRow(ctx, `SELECT count(*) FROM `+adminProfiles+` WHERE `+notificationRecipients+" AND "+where, args...).Scan(&n)
	return n, err
}
func (s *Store) AdminNotificationBatch(ctx context.Context, actor int64, key string) (*AdminNotificationBatch, error) {
	b := &AdminNotificationBatch{RequestID: key}
	err := s.pool.QueryRow(ctx, `SELECT cardinality(recipients),processed,skipped,status,send_email,email_queued FROM admin_notification_batches WHERE actor_id=$1 AND request_id=$2::uuid`, actor, key).Scan(&b.Total, &b.Processed, &b.Skipped, &b.Status, &b.SendEmail, &b.EmailQueued)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrNotFound
	}
	return b, err
}
func (s *Store) QueueAdminNotifications(ctx context.Context, actor int64, key, kind, body string, ids []int64, all, sendEmail bool, scope *AdminScope) (*AdminNotificationBatch, error) {
	ids = slices.Clone(ids)
	slices.Sort(ids)
	ids = slices.Compact(ids)
	payload := []any{kind, body, ids, all}
	if sendEmail {
		payload = append(payload, true)
	}
	if scope != nil {
		if all || len(ids) != 0 || !scope.Valid() || !scope.Active() {
			return nil, ErrConflict
		}
		payload = append(payload, scope)
	}
	encoded, _ := json.Marshal(payload)
	hash := sha256.Sum256(encoded)
	b := &AdminNotificationBatch{RequestID: key, Status: "queued", SendEmail: sendEmail}
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, fmt.Sprintf("notification-batch:%d:%s", actor, key)); err != nil {
			return err
		}
		var previous []byte
		err := tx.QueryRow(ctx, `SELECT payload_hash,cardinality(recipients),processed,skipped,status,send_email,email_queued FROM admin_notification_batches WHERE actor_id=$1 AND request_id=$2::uuid`, actor, key).Scan(&previous, &b.Total, &b.Processed, &b.Skipped, &b.Status, &b.SendEmail, &b.EmailQueued)
		if err == nil {
			if !bytes.Equal(hash[:], previous) {
				return ErrConflict
			}
			b.Replayed = true
			return nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		var recipients []int64
		if scope != nil {
			where, args := scope.predicate()
			err = tx.QueryRow(ctx, `SELECT coalesce(array_agg(id ORDER BY id),'{}'::bigint[]) FROM `+adminProfiles+` WHERE `+notificationRecipients+" AND "+where, args...).Scan(&recipients)
		} else {
			err = tx.QueryRow(ctx, `SELECT COALESCE(array_agg(id ORDER BY id),'{}'::bigint[]) FROM users WHERE `+notificationRecipients+` AND ($1::boolean OR id=ANY($2::bigint[]))`, all, ids).Scan(&recipients)
		}
		if err != nil {
			return err
		}
		if scope == nil && !all && len(recipients) != len(ids) {
			return ErrNotFound
		}
		b.Total = len(recipients)
		if b.Total == 0 {
			return ErrNotFound
		}
		_, err = tx.Exec(ctx, `INSERT INTO admin_notification_batches(actor_id,request_id,payload_hash,kind,body,recipients,send_email) VALUES($1,$2::uuid,$3,$4,$5,$6,$7)`, actor, key, hash[:], kind, body, recipients, sendEmail)
		return err
	})
	return b, err
}

// A bounded transaction commits progress together with messages and inbox rows.
// SKIP LOCKED allows several API instances to run workers without duplicates.
func (s *Store) ProcessAdminNotificationBatch(ctx context.Context) ([]AdminNotificationDelivery, error) {
	deliveries := []AdminNotificationDelivery{}
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		var actor int64
		var key, kind, body string
		var sendEmail bool
		var queued int
		var recipients []int64
		var processed, skipped int
		err := tx.QueryRow(ctx, `SELECT actor_id,request_id::text,kind,body,recipients,processed,skipped,send_email FROM admin_notification_batches WHERE status='queued' ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1`).Scan(&actor, &key, &kind, &body, &recipients, &processed, &skipped, &sendEmail)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		var allowed bool
		if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND role='admin' AND banned_at IS NULL AND deleted_at IS NULL)`, actor).Scan(&allowed); err != nil {
			return err
		}
		if !allowed {
			_, err = tx.Exec(ctx, `UPDATE admin_notification_batches SET status='cancelled' WHERE actor_id=$1 AND request_id=$2::uuid`, actor, key)
			return err
		}
		stop := min(processed+25, len(recipients))
		for _, id := range recipients[processed:stop] {
			digest := sha256.Sum256([]byte(fmt.Sprintf("notification:%d:%s:%d", actor, key, id)))
			childKey := fmt.Sprintf("%x-%x-%x-%x-%x", digest[:4], digest[4:6], digest[6:8], digest[8:10], digest[10:16])
			receipt, e := sendAdminNotificationTx(ctx, tx, actor, id, childKey, kind, body, sendEmail)
			if errors.Is(e, ErrNotFound) {
				skipped++
				continue
			}
			if e != nil {
				return e
			}
			if receipt.EmailQueued {
				queued++
			}
			if !receipt.Replayed {
				deliveries = append(deliveries, AdminNotificationDelivery{Recipient: id, Receipt: receipt})
			}
		}
		status := "queued"
		if stop == len(recipients) {
			status = "completed"
		}
		_, err = tx.Exec(ctx, `UPDATE admin_notification_batches SET processed=$3,skipped=$4,status=$5,email_queued=email_queued+$6 WHERE actor_id=$1 AND request_id=$2::uuid`, actor, key, stop, skipped, status, queued)
		return err
	})
	if err != nil {
		return nil, err
	}
	return deliveries, nil
}
