package store

import (
	"context"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5"
	"time"
)

type ReportChatMessage struct {
	ID              int64      `json:"id"`
	SenderID        int64      `json:"sender_id"`
	Author          string     `json:"author"`
	Body            string     `json:"body"`
	CreatedAt       time.Time  `json:"created_at"`
	EditedAt        *time.Time `json:"edited_at,omitempty"`
	Deleted         bool       `json:"deleted"`
	Encrypted       bool       `json:"encrypted"`
	AttachmentCount int        `json:"attachment_count"`
}

type ReportChat struct {
	ConversationID int64               `json:"conversation_id"`
	TargetID       int64               `json:"target_id"`
	Items          []ReportChatMessage `json:"items"`
	NextCursor     *int64              `json:"next_cursor"`
}

// ReportConversation grants read-only history access through an open message
// report, never membership. The report lock serializes closing with reads;
// the audit insert must succeed before any history is returned.
func (s *Store) ReportConversation(ctx context.Context, actor, reportID, before int64, limit int) (*ReportChat, error) {
	out := &ReportChat{Items: []ReportChatMessage{}}
	if limit < 1 || limit > 100 {
		limit = 50
	}
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `SELECT m.conversation_id,m.id FROM reports r
   JOIN messages m ON m.id=r.target_id
   JOIN users u ON u.id=$2 AND u.role IN ('moderator','admin') AND u.banned_at IS NULL
   WHERE r.id=$1 AND r.target_type='message' AND r.status='open'
   FOR SHARE OF r,u`, reportID, actor).Scan(&out.ConversationID, &out.TargetID)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `SELECT m.id,m.sender_id,trim(u.first_name || ' ' || u.last_name),
   CASE WHEN m.deleted_at IS NOT NULL OR octet_length(m.ciphertext)>0 THEN '' ELSE coalesce(m.body,'') END,
   m.created_at,m.edited_at,m.deleted_at IS NOT NULL,coalesce(octet_length(m.ciphertext)>0,false),
   CASE WHEN m.deleted_at IS NOT NULL OR octet_length(m.ciphertext)>0 THEN 0 ELSE (SELECT count(*) FROM message_attachments a WHERE a.message_id=m.id) END
   FROM messages m JOIN users u ON u.id=m.sender_id
   WHERE m.conversation_id=$1 AND m.id<$2 ORDER BY m.id DESC LIMIT $3`, out.ConversationID, before, limit+1)
		if err != nil {
			return err
		}
		for rows.Next() {
			var m ReportChatMessage
			if err = rows.Scan(&m.ID, &m.SenderID, &m.Author, &m.Body, &m.CreatedAt, &m.EditedAt, &m.Deleted, &m.Encrypted, &m.AttachmentCount); err != nil {
				rows.Close()
				return err
			}
			out.Items = append(out.Items, m)
		}
		err = rows.Err()
		rows.Close()
		if err != nil {
			return err
		}
		if len(out.Items) > limit {
			out.Items = out.Items[:limit]
			cursor := out.Items[limit-1].ID
			out.NextCursor = &cursor
		}
		_, err = tx.Exec(ctx, `INSERT INTO moderation_log(moderator_id,action,target_type,target_id,report_id,note)
   VALUES($1,'view_report_chat','conversation',$2,$3,$4)`, actor, out.ConversationID, reportID, fmt.Sprintf("before=%d; messages=%d", before, len(out.Items)))
		return err
	})
	return out, err
}
