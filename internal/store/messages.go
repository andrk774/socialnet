package store

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

const MaxChatMembers = 500

type Attachment struct {
	Kind        string `json:"kind"` // photo | track | voice | document
	ID          string `json:"id"`
	URL         string `json:"url"`
	ThumbURL    string `json:"thumb_url,omitempty"`
	Title       string `json:"title,omitempty"`
	Artist      string `json:"artist,omitempty"`
	DurationSec int    `json:"duration_sec,omitempty"`
	Ext         string `json:"ext,omitempty"`  // для документов
	Size        int64  `json:"size,omitempty"` // для документов
}

type ReplyPreview struct {
	ID       int64  `json:"id"`
	AuthorID int64  `json:"author_id,omitempty"`
	Author   string `json:"author,omitempty"`
	Snippet  string `json:"snippet,omitempty"`
	Deleted  bool   `json:"deleted"`
}

type Message struct {
	Reply          *ReplyPreview `json:"reply,omitempty"`
	Replayed       bool          `json:"-"`
	TopicID        *int64        `json:"topic_id,omitempty"`
	ID             int64         `json:"id"`
	ConversationID int64         `json:"conversation_id"`
	SenderID       int64         `json:"sender_id"`
	Kind           string        `json:"kind"` // text | service
	Body           string        `json:"body,omitempty"`
	Ciphertext     []byte        `json:"ciphertext,omitempty"` // base64 в JSON
	Nonce          []byte        `json:"nonce,omitempty"`
	Encrypted      bool          `json:"encrypted"`
	Attachments    []Attachment  `json:"attachments"`
	CreatedAt      time.Time     `json:"created_at"`
	EditedAt       *time.Time    `json:"edited_at,omitempty"`
	DeletedAt      *time.Time    `json:"deleted_at,omitempty"`
}

func VoiceURL(id string) string { return "/api/v1/voice/" + id }

func (s *Store) MessageByID(ctx context.Context, id int64) (*Message, error) {
	items, err := s.messages(ctx, `m.id = $1`, id, 0, 1)
	if err != nil {
		return nil, err
	}
	if len(items) == 0 {
		return nil, ErrNotFound
	}
	return &items[0], nil
}

func pair(a, b int64) (int64, int64) {
	if a < b {
		return a, b
	}
	return b, a
}

// Conversation возвращает (или создаёт) личный диалог двух пользователей.
func (s *Store) Conversation(ctx context.Context, a, b int64) (int64, error) {
	x, y := pair(a, b)
	var id int64
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `
			INSERT INTO conversations (user_a, user_b) VALUES ($1, $2)
			ON CONFLICT (user_a, user_b) DO UPDATE SET user_a = EXCLUDED.user_a
			RETURNING id`, x, y).Scan(&id); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `
			INSERT INTO conversation_state (conversation_id, user_id) VALUES ($1, $2), ($1, $3)
			ON CONFLICT DO NOTHING`, id, x, y)
		return err
	})
	return id, err
}

// ConvInfo — диалог глазами участника.
type ConvInfo struct {
	Channel      bool
	HasEncrypted bool
	ID           int64
	Kind         string // direct | group
	Title        string
	OwnerID      *int64
	MyRole       string
	Members      []int64
	EventID      *int64 // чат похода: состав ведёт сервер
}

// Peer — собеседник в личном диалоге.
func (c *ConvInfo) Peer(me int64) int64 {
	for _, m := range c.Members {
		if m != me {
			return m
		}
	}
	return 0
}

// ConvAccess проверяет участие и возвращает диалог. Для чужого — ErrNotFound
// (не раскрываем, что такой диалог существует).
func (s *Store) ConvAccess(ctx context.Context, convID, user int64) (*ConvInfo, error) {
	c := &ConvInfo{ID: convID}
	err := s.pool.QueryRow(ctx, `
		SELECT c.kind, c.title, c.owner_id, me.role, c.channel_since IS NOT NULL, c.has_encrypted,
		       ARRAY(SELECT user_id FROM conversation_state WHERE conversation_id = c.id ORDER BY user_id), c.event_id
		FROM conversations c
		JOIN conversation_state me ON me.conversation_id = c.id AND me.user_id = $2
		WHERE c.id = $1`, convID, user).Scan(&c.Kind, &c.Title, &c.OwnerID, &c.MyRole, &c.Channel, &c.HasEncrypted, &c.Members, &c.EventID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	return c, err
}

// ConversationPeer — для совместимости: собеседник в личном диалоге.
func (s *Store) ConversationPeer(ctx context.Context, convID, user int64) (int64, error) {
	c, err := s.ConvAccess(ctx, convID, user)
	if err != nil {
		return 0, err
	}
	return c.Peer(user), nil
}

// ---------- групповые чаты ----------

func (s *Store) CreateGroup(ctx context.Context, owner int64, title string, members []int64) (int64, error) {
	var id int64
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `
			INSERT INTO conversations (kind, title, owner_id) VALUES ('group', $1, $2) RETURNING id`,
			title, owner).Scan(&id); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO conversation_state (conversation_id, user_id, role) VALUES ($1, $2, 'owner')`, id, owner); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `
			INSERT INTO conversation_state (conversation_id, user_id)
			SELECT $1, u FROM unnest($2::bigint[]) AS u WHERE u <> $3
			ON CONFLICT DO NOTHING`, id, members, owner)
		return err
	})
	return id, err
}

// AddChatMember: возвращает false, если уже участник. Лимит — MaxChatMembers.
func (s *Store) AddChatMember(ctx context.Context, convID, user int64) (bool, error) {
	tag, err := s.pool.Exec(ctx, `
		INSERT INTO conversation_state (conversation_id, user_id, last_read_id, last_delivered_id)
		SELECT $1, $2, COALESCE(c.last_message_id, 0), COALESCE(c.last_message_id, 0)
		FROM conversations c
		WHERE c.id = $1 AND c.kind = 'group'
		  AND (SELECT count(*) FROM conversation_state WHERE conversation_id = $1) < $3
		ON CONFLICT DO NOTHING`, convID, user, MaxChatMembers)
	return tag.RowsAffected() == 1, err
}

// RemoveChatMember; если ушёл владелец — им становится самый давний админ или участник.
func (s *Store) RemoveChatMember(ctx context.Context, convID, user int64) error {
	return s.inTx(ctx, func(tx pgx.Tx) error {
		var role string
		err := tx.QueryRow(ctx, `
			DELETE FROM conversation_state WHERE conversation_id = $1 AND user_id = $2 RETURNING role`,
			convID, user).Scan(&role)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil || role != "owner" {
			return err
		}
		_, err = tx.Exec(ctx, `
			WITH heir AS (
				SELECT user_id FROM conversation_state WHERE conversation_id = $1
				ORDER BY (role = 'admin') DESC, joined_at, user_id LIMIT 1
			), st AS (
				UPDATE conversation_state SET role = 'owner'
				WHERE conversation_id = $1 AND user_id = (SELECT user_id FROM heir)
			)
			UPDATE conversations SET owner_id = (SELECT user_id FROM heir) WHERE id = $1`, convID)
		return err
	})
}

func (s *Store) SetChatTitle(ctx context.Context, convID int64, title string) error {
	_, err := s.pool.Exec(ctx, `UPDATE conversations SET title = $2 WHERE id = $1 AND kind = 'group'`, convID, title)
	return err
}

func (s *Store) SetChatRole(ctx context.Context, convID, user int64, role string) error {
	tag, err := s.pool.Exec(ctx, `
		UPDATE conversation_state SET role = $3
		WHERE conversation_id = $1 AND user_id = $2 AND role <> 'owner'`, convID, user, role)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

type ChatMember struct {
	UserCard
	Role string `json:"role"`
}

func (s *Store) ChatMembers(ctx context.Context, convID int64) ([]ChatMember, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT `+cardCols+`, st.role
		FROM conversation_state st JOIN users u ON u.id = st.user_id
		WHERE st.conversation_id = $1 ORDER BY st.joined_at, u.id`, convID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []ChatMember{}
	for rows.Next() {
		var m ChatMember
		var avatar *string
		if err := rows.Scan(&m.ID, &m.Username, &m.FirstName, &m.LastName, &avatar, &m.Role); err != nil {
			return nil, err
		}
		m.AvatarURL = MediaURL(avatar, "thumb")
		out = append(out, m)
	}
	return out, rows.Err()
}

// ---------- сообщения ----------

type AttachmentRef struct {
	Kind string // photo | track | voice | document
	ID   string
}

type NewMessage struct {
	AutoReply        bool  `json:",omitempty"`
	ReplyToID        int64 `json:",omitempty"`
	ForwardMessageID int64 `json:",omitempty"`
	ClientID         string
	TopicID          *int64
	ScheduledID      *int64
	ConversationID   int64
	SenderID         int64
	Kind             string // text (по умолчанию) | service
	Body             string
	Ciphertext       []byte
	Nonce            []byte
	Attachments      []AttachmentRef
}

// SendMessage сохраняет сообщение с вложениями. Фото и голосовые — только
// свои, треки — любые доступные (иначе ErrBadMedia).
func (s *Store) SendMessage(ctx context.Context, m NewMessage) (*Message, error) {
	if m.Kind == "" {
		m.Kind = "text"
	}
	var id int64
	replayed := false
	encoded, _ := json.Marshal(m)
	digest := sha256.Sum256(encoded)
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		if m.ClientID != "" {
			if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, fmt.Sprintf("outbox:%d:%s", m.SenderID, m.ClientID)); err != nil {
				return err
			}
			var old []byte
			err := tx.QueryRow(ctx, `SELECT message_id,payload_hash FROM message_requests WHERE sender_id=$1 AND client_id=$2::uuid`, m.SenderID, m.ClientID).Scan(&id, &old)
			if err == nil {
				if !bytes.Equal(old, digest[:]) {
					return ErrConflict
				}
				replayed = true
				return nil
			}
			if !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
		}
		if m.ScheduledID != nil {
			var pending bool
			if err := tx.QueryRow(ctx, `SELECT status='pending' AND send_at<=now() FROM scheduled_messages WHERE id=$1 AND sender_id=$2 AND conversation_id=$3 FOR UPDATE`, *m.ScheduledID, m.SenderID, m.ConversationID).Scan(&pending); err != nil {
				return err
			}
			if !pending {
				return ErrNotPending
			}
			var member bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM conversation_state WHERE conversation_id=$1 AND user_id=$2)`, m.ConversationID, m.SenderID).Scan(&member); err != nil {
				return err
			}
			if !member {
				return ErrNotFound
			}
		}
		// A queued send can race a change of channel mode or membership.
		// Lock the conversation before membership in the same order as delivery.
		if m.Kind == "text" {
			var channel, encrypted bool
			err := tx.QueryRow(ctx, `SELECT channel_since IS NOT NULL,has_encrypted FROM conversations WHERE id=$1 FOR NO KEY UPDATE`, m.ConversationID).Scan(&channel, &encrypted)
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotFound
			}
			if err != nil {
				return err
			}
			if encrypted && (m.AutoReply || m.ScheduledID != nil) {
				return ErrNotFound
			}
			if channel {
				var role string
				err = tx.QueryRow(ctx, `SELECT role FROM conversation_state WHERE conversation_id=$1 AND user_id=$2 FOR SHARE`, m.ConversationID, m.SenderID).Scan(&role)
				if errors.Is(err, pgx.ErrNoRows) || err == nil && role == "member" {
					return ErrNotFound
				}
				if err != nil {
					return err
				}
			}
			if m.AutoReply {
				tag, err := tx.Exec(ctx, `UPDATE conversation_state cs SET last_auto_reply_at=now()
					FROM chat_business b JOIN users u ON u.id=b.user_id
					WHERE cs.conversation_id=$1 AND cs.user_id=$2 AND b.user_id=cs.user_id
					AND b.auto_reply=$3 AND u.banned_at IS NULL AND u.deleted_at IS NULL
					AND (cs.last_auto_reply_at IS NULL OR cs.last_auto_reply_at<now()-interval '24 hours')`, m.ConversationID, m.SenderID, m.Body)
				if err != nil {
					return err
				}
				if tag.RowsAffected() == 0 {
					return ErrNotFound
				}
			}
			if m.Ciphertext != nil && !encrypted {
				if _, err = tx.Exec(ctx, `UPDATE conversations SET has_encrypted=true WHERE id=$1`, m.ConversationID); err != nil {
					return err
				}
				if _, err = tx.Exec(ctx, `UPDATE conversation_state SET draft_enc=NULL,draft_enabled=false,draft_revision=draft_revision+1 WHERE conversation_id=$1`, m.ConversationID); err != nil {
					return err
				}
			}
		}
		if m.ReplyToID != 0 {
			var target int64
			err := tx.QueryRow(ctx, `SELECT id FROM messages WHERE id=$1 AND conversation_id=$2
            AND kind='text' AND deleted_at IS NULL AND ciphertext IS NULL FOR SHARE`, m.ReplyToID, m.ConversationID).Scan(&target)
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotFound
			}
			if err != nil {
				return err
			}
		}
		if m.TopicID != nil {
			var valid bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM chat_topics WHERE id=$1 AND conversation_id=$2 AND NOT closed)`, *m.TopicID, m.ConversationID).Scan(&valid); err != nil {
				return err
			}
			if !valid {
				return ErrNotFound
			}
		}
		if m.ForwardMessageID != 0 {
			// The source message and membership are locked through commit. Never trust
			// client-supplied attachment ids or widen the normal upload-owner checks.
			if m.ForwardMessageID < 0 || m.Body != "" || len(m.Attachments) != 0 || m.Ciphertext != nil || m.Nonce != nil {
				return ErrBadMedia
			}
			err := tx.QueryRow(ctx, `SELECT source.body FROM messages source
				JOIN conversation_state member ON member.conversation_id=source.conversation_id AND member.user_id=$2
				WHERE source.id=$1 AND source.deleted_at IS NULL AND source.ciphertext IS NULL AND source.kind='text'
				FOR SHARE OF source,member`, m.ForwardMessageID, m.SenderID).Scan(&m.Body)
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotFound
			}
			if err != nil {
				return err
			}
			var unavailable bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM message_attachments a
				LEFT JOIN tracks t ON t.id=a.track_id LEFT JOIN documents d ON d.id=a.document_id
				WHERE a.message_id=$1 AND ((a.track_id IS NOT NULL AND (t.id IS NULL OR t.removed_at IS NOT NULL))
				OR (a.document_id IS NOT NULL AND (d.id IS NULL OR d.deleted_at IS NOT NULL OR d.hidden_at IS NOT NULL))))`, m.ForwardMessageID).Scan(&unavailable); err != nil {
				return err
			}
			if unavailable {
				return ErrBadMedia
			}
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO messages (conversation_id, sender_id, kind, body, ciphertext, nonce,topic_id,reply_to_id)
			VALUES ($1, $2, $3, $4, $5, $6,$7,NULLIF($8::bigint,0)) RETURNING id`,
			m.ConversationID, m.SenderID, m.Kind, m.Body, m.Ciphertext, m.Nonce, m.TopicID, m.ReplyToID).Scan(&id); err != nil {
			return err
		}
		if m.ForwardMessageID != 0 {
			if _, err := tx.Exec(ctx, `INSERT INTO message_attachments(message_id,position,kind,media_id,track_id,voice_id,document_id)
				SELECT $1,position,kind,media_id,track_id,voice_id,document_id FROM message_attachments WHERE message_id=$2`, id, m.ForwardMessageID); err != nil {
				return err
			}
		}
		for i, a := range m.Attachments {
			var q string
			switch a.Kind {
			case "photo":
				q = `INSERT INTO message_attachments (message_id, position, kind, media_id)
				     SELECT $1, $2, 'photo', id FROM media WHERE id = $3::uuid AND owner_id = $4`
			case "track":
				q = `INSERT INTO message_attachments (message_id, position, kind, track_id)
				     SELECT $1, $2, 'track', id FROM tracks WHERE id = $3::uuid AND removed_at IS NULL AND $4::bigint > 0`
			case "video":
				q = `INSERT INTO message_attachments (message_id, position, kind, voice_id) SELECT $1,$2,'video',id FROM voices WHERE id=$3::uuid AND owner_id=$4 AND media_type='video'`
			case "voice":
				q = `INSERT INTO message_attachments (message_id, position, kind, voice_id)
				     SELECT $1, $2, 'voice', id FROM voices WHERE id = $3::uuid AND owner_id = $4 AND media_type='voice'`
			case "document":
				q = `INSERT INTO message_attachments (message_id, position, kind, document_id)
				     SELECT $1, $2, 'document', id FROM documents
				     WHERE id = $3::uuid AND owner_id = $4 AND deleted_at IS NULL AND hidden_at IS NULL`
			default:
				return ErrBadMedia
			}
			tag, err := tx.Exec(ctx, q, id, i, a.ID, m.SenderID)
			if err != nil {
				return err
			}
			if tag.RowsAffected() != 1 {
				return ErrBadMedia
			}
			// Compatibility with clients predating the upload purpose field.
			// Do not reclassify explicitly saved gallery photos or album/public assets.
			if a.Kind == "photo" {
				if _, err := tx.Exec(ctx, `UPDATE media m SET upload_purpose='message'
				 WHERE m.id=$1::uuid AND m.owner_id=$2 AND m.upload_purpose='legacy'
				 AND m.album_id IS NULL AND NOT m.is_sticker
				 AND NOT EXISTS(SELECT 1 FROM post_media p WHERE p.media_id=m.id)
				 AND NOT EXISTS(SELECT 1 FROM users u WHERE u.avatar_media_id=m.id)
				 AND NOT EXISTS(SELECT 1 FROM profile_covers p WHERE p.media_id=m.id)
				 AND NOT EXISTS(SELECT 1 FROM stories s WHERE s.media_id=m.id)
				 AND NOT EXISTS(SELECT 1 FROM articles a WHERE a.cover_media_id=m.id OR strpos(a.body,m.id::text)>0)
				 AND NOT EXISTS(SELECT 1 FROM comments c WHERE m.id=ANY(c.media_ids))
				 AND NOT EXISTS(SELECT 1 FROM communities c WHERE c.avatar_media_id=m.id OR c.cover_media_id=m.id)
				 AND NOT EXISTS(SELECT 1 FROM route_points p WHERE p.photo_id=m.id)`, a.ID, m.SenderID); err != nil {
					return err
				}
			}
		}
		if _, err := tx.Exec(ctx, `UPDATE conversations SET last_message_id = $2 WHERE id = $1`, m.ConversationID, id); err != nil {
			return err
		}
		if m.ScheduledID != nil {
			if _, err := tx.Exec(ctx, `UPDATE scheduled_messages SET status='sent',message_id=$2 WHERE id=$1`, *m.ScheduledID, id); err != nil {
				return err
			}
		}
		if m.ClientID != "" {
			if _, err := tx.Exec(ctx, `INSERT INTO message_requests(sender_id,client_id,payload_hash,message_id) VALUES($1,$2::uuid,$3,$4)`, m.SenderID, m.ClientID, digest[:], id); err != nil {
				return err
			}
		}
		// Never mark the incoming message as read for an unattended user.
		if m.AutoReply {
			return nil
		}
		// своё сообщение отправитель уже «прочитал»
		_, err := tx.Exec(ctx, `
			UPDATE conversation_state SET last_read_id = $3, last_delivered_id = $3
			WHERE conversation_id = $1 AND user_id = $2`, m.ConversationID, m.SenderID, id)
		return err
	})
	if err != nil {
		return nil, err
	}
	list, err := s.messages(ctx, `m.id = $1`, id, int64(0), 1)
	if err != nil || len(list) == 0 {
		return nil, err
	}
	list[0].Replayed = replayed
	return &list[0], nil
}

const messageSelect = `
	SELECT m.id, m.conversation_id, m.sender_id, m.kind, m.body, m.ciphertext, m.nonce, m.created_at, m.edited_at, m.deleted_at,m.topic_id,
           CASE WHEN m.deleted_at IS NULL AND m.reply_to_id IS NOT NULL THEN
             COALESCE((SELECT json_build_object('id',o.id,'author_id',o.sender_id,
                 'author',concat_ws(' ',u.first_name,u.last_name),'snippet',left(o.body,160),'deleted',false)
               FROM messages o JOIN users u ON u.id=o.sender_id
               WHERE o.id=m.reply_to_id AND o.conversation_id=m.conversation_id AND o.deleted_at IS NULL AND o.ciphertext IS NULL),
               json_build_object('id',m.reply_to_id,'deleted',true))
           END,
	       COALESCE((SELECT json_agg(json_build_object(
	                   'kind', a.kind, 'media_id', a.media_id, 'track_id', a.track_id, 'voice_id', a.voice_id,
	                   'document_id', a.document_id,
	                   'title', COALESCE(t.title, d.title), 'artist', t.artist, 'ext', d.ext, 'size', d.size_bytes,
	                   'duration_sec', COALESCE(t.duration_sec, v.duration_sec)) ORDER BY a.position)
	                 FROM message_attachments a
	                 LEFT JOIN tracks t ON t.id = a.track_id
	                 LEFT JOIN voices v ON v.id = a.voice_id
	                 LEFT JOIN documents d ON d.id = a.document_id
	                 WHERE a.message_id = m.id AND (a.track_id IS NULL OR t.removed_at IS NULL)
	                   AND (a.document_id IS NULL OR (d.deleted_at IS NULL AND d.hidden_at IS NULL))), '[]')
	FROM messages m`

func (s *Store) messages(ctx context.Context, where string, arg any, before int64, limit int) ([]Message, error) {
	q := messageSelect + ` WHERE ` + where
	args := []any{arg}
	if before > 0 {
		q += ` AND m.id < $2 ORDER BY m.id DESC LIMIT $3`
		args = append(args, before, limit)
	}
	return s.queryMessages(ctx, q, args...)
}

func (s *Store) queryMessages(ctx context.Context, q string, args ...any) ([]Message, error) {
	rows, err := s.pool.Query(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Message{}
	for rows.Next() {
		var m Message
		var att []byte
		if err := rows.Scan(&m.ID, &m.ConversationID, &m.SenderID, &m.Kind, &m.Body, &m.Ciphertext, &m.Nonce,
			&m.CreatedAt, &m.EditedAt, &m.DeletedAt, &m.TopicID, &m.Reply, &att); err != nil {
			return nil, err
		}
		m.Encrypted = m.Ciphertext != nil
		if m.Attachments, err = decodeAttachments(att); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func decodeAttachments(raw []byte) ([]Attachment, error) {
	var rows []struct {
		Kind     string  `json:"kind"`
		MediaID  *string `json:"media_id"`
		TrackID  *string `json:"track_id"`
		VoiceID  *string `json:"voice_id"`
		DocID    *string `json:"document_id"`
		Ext      *string `json:"ext"`
		Size     *int64  `json:"size"`
		Title    *string `json:"title"`
		Artist   *string `json:"artist"`
		Duration *int    `json:"duration_sec"`
	}
	if err := json.Unmarshal(raw, &rows); err != nil {
		return nil, err
	}
	out := make([]Attachment, 0, len(rows))
	for _, r := range rows {
		a := Attachment{Kind: r.Kind}
		switch {
		case r.MediaID != nil:
			a.ID, a.URL, a.ThumbURL = *r.MediaID, *MediaURL(r.MediaID, "full"), *MediaURL(r.MediaID, "thumb")
		case r.TrackID != nil:
			a.ID, a.URL = *r.TrackID, AudioURL(*r.TrackID)
		case r.VoiceID != nil:
			a.ID, a.URL = *r.VoiceID, VoiceURL(*r.VoiceID)
			if r.Kind == "video" {
				a.URL = "/api/v1/video-messages/" + *r.VoiceID
			}
		case r.DocID != nil:
			a.ID, a.URL = *r.DocID, DocumentURL(*r.DocID)
			if r.Ext != nil {
				a.Ext = *r.Ext
			}
			if r.Size != nil {
				a.Size = *r.Size
			}
		}
		if r.Title != nil {
			a.Title = *r.Title
		}
		if r.Artist != nil {
			a.Artist = *r.Artist
		}
		if r.Duration != nil {
			a.DurationSec = *r.Duration
		}
		out = append(out, a)
	}
	return out, nil
}

func (s *Store) Messages(ctx context.Context, convID, before int64, limit int) ([]Message, error) {
	return s.messages(ctx, `m.conversation_id = $1`, convID, before, limit)
}

type ConversationItem struct {
	Channel       bool      `json:"channel,omitempty"`
	Work          bool      `json:"work,omitempty"`
	HasDraft      bool      `json:"has_draft,omitempty"`
	ID            int64     `json:"id"`
	Kind          string    `json:"kind"`
	Title         string    `json:"title,omitempty"`         // для групп
	MembersCount  int       `json:"members_count,omitempty"` // для групп
	EventID       *int64    `json:"event_id,omitempty"`      // чат похода
	Peer          *UserCard `json:"peer,omitempty"`          // для личных диалогов
	LastMessage   Message   `json:"last_message"`
	Unread        int       `json:"unread"`
	FirstUnreadID int64     `json:"first_unread_id"`
	// до какого сообщения собеседник получил / прочитал мои сообщения (личные диалоги)
	PeerDeliveredID int64 `json:"peer_delivered_id"`
	PeerReadID      int64 `json:"peer_read_id"`
}

// Conversations: диалоги и группы с сообщениями, свежие сверху. Курсор — last_message_id.
func (s *Store) Conversations(ctx context.Context, user, before int64, limit int) ([]ConversationItem, error) {
	return s.ConversationFolder(ctx, user, before, limit, "", 0)
}

func (s *Store) ConversationFolder(ctx context.Context, user, before int64, limit int, folder string, conversationID int64) ([]ConversationItem, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT c.id, c.kind, c.title, c.event_id, c.channel_since IS NOT NULL, me.chat_folder='work', me.draft_enc IS NOT NULL,
		       (SELECT count(*) FROM conversation_state x WHERE x.conversation_id = c.id),
		       u.id, u.username, u.first_name, u.last_name, u.avatar_media_id::text,
		       m.id, m.sender_id, m.kind, m.body, m.ciphertext, m.nonce, m.created_at,
		       unread.total, COALESCE(unread.first_id,0),
		       COALESCE(peer.last_delivered_id, 0), COALESCE(peer.last_read_id, 0)
		FROM conversation_state me
		JOIN conversations c ON c.id = me.conversation_id
		JOIN messages m ON m.id = c.last_message_id
		CROSS JOIN LATERAL (
		    SELECT count(*) AS total, min(x.id) AS first_id FROM messages x
		    WHERE x.conversation_id = c.id AND x.id > me.last_read_id
		      AND x.sender_id <> $1 AND x.deleted_at IS NULL
		) unread
		LEFT JOIN users u ON c.kind = 'direct' AND u.id = CASE WHEN c.user_a = $1 THEN c.user_b ELSE c.user_a END
		LEFT JOIN conversation_state peer ON peer.conversation_id = c.id AND peer.user_id = u.id
		WHERE me.user_id = $1 AND c.last_message_id < $2 AND ($5::bigint=0 OR c.id=$5)
		  AND ($4='' OR ($4='personal' AND c.kind='direct') OR ($4='groups' AND c.kind='group' AND c.channel_since IS NULL)
			OR ($4='channels' AND c.channel_since IS NOT NULL) OR ($4='work' AND me.chat_folder='work')
			OR ($4='drafts' AND me.draft_enc IS NOT NULL))
		ORDER BY c.last_message_id DESC LIMIT $3`, user, before, limit, folder, conversationID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []ConversationItem{}
	for rows.Next() {
		var (
			c                        ConversationItem
			pID                      *int64
			pUser, pFirst, pLast, av *string
		)
		if err := rows.Scan(&c.ID, &c.Kind, &c.Title, &c.EventID, &c.Channel, &c.Work, &c.HasDraft, &c.MembersCount, &pID, &pUser, &pFirst, &pLast, &av,
			&c.LastMessage.ID, &c.LastMessage.SenderID, &c.LastMessage.Kind, &c.LastMessage.Body, &c.LastMessage.Ciphertext,
			&c.LastMessage.Nonce, &c.LastMessage.CreatedAt, &c.Unread, &c.FirstUnreadID, &c.PeerDeliveredID, &c.PeerReadID); err != nil {
			return nil, err
		}
		if pID != nil {
			c.Peer = &UserCard{ID: *pID, Username: *pUser, FirstName: *pFirst, LastName: *pLast, AvatarURL: MediaURL(av, "thumb")}
		}
		if c.Kind == "direct" {
			c.MembersCount = 0
		}
		c.LastMessage.ConversationID = c.ID
		c.LastMessage.Encrypted = c.LastMessage.Ciphertext != nil
		c.LastMessage.Attachments = []Attachment{}
		out = append(out, c)
	}
	return out, rows.Err()
}

// MarkRead / MarkDelivered двигают отметку только вперёд и не дальше
// последнего сообщения диалога.
func (s *Store) MarkRead(ctx context.Context, convID, user, upTo int64) (int64, error) {
	var v int64
	err := s.pool.QueryRow(ctx, `
		UPDATE conversation_state st SET
			last_read_id = GREATEST(st.last_read_id, LEAST($3, c.last_message_id)),
			last_delivered_id = GREATEST(st.last_delivered_id, LEAST($3, c.last_message_id))
		FROM conversations c
		WHERE c.id = st.conversation_id AND st.conversation_id = $1 AND st.user_id = $2
		RETURNING st.last_read_id`, convID, user, upTo).Scan(&v)
	return v, err
}

func (s *Store) MarkDelivered(ctx context.Context, convID, user, upTo int64) (int64, error) {
	var v int64
	err := s.pool.QueryRow(ctx, `
		UPDATE conversation_state st SET
			last_delivered_id = GREATEST(st.last_delivered_id, LEAST($3, c.last_message_id))
		FROM conversations c
		WHERE c.id = st.conversation_id AND st.conversation_id = $1 AND st.user_id = $2
		RETURNING st.last_delivered_id`, convID, user, upTo).Scan(&v)
	return v, err
}

// ---------- голосовые ----------

func (s *Store) CreateVoice(ctx context.Context, id string, owner int64, seconds int) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO voices (id, owner_id, duration_sec) VALUES ($1::uuid, $2, $3)`, id, owner, seconds)
	return err
}

// VoiceAccess: слушать голосовое может автор и участники чатов, где оно отправлено.
func (s *Store) VoiceAccess(ctx context.Context, id string, user int64) (bool, error) {
	var ok bool
	err := s.pool.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM voices WHERE id = $1::uuid AND owner_id = $2)
		    OR EXISTS (SELECT 1 FROM message_attachments a
		               JOIN messages m ON m.id = a.message_id
		               JOIN conversation_state st ON st.conversation_id = m.conversation_id AND st.user_id = $2
		               WHERE a.voice_id = $1::uuid)`, id, user).Scan(&ok)
	return ok, err
}

// ---------- ключи для сквозного шифрования ----------

func (s *Store) SetIdentityKey(ctx context.Context, user int64, key []byte) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO user_keys (user_id, identity_key) VALUES ($1, $2)
		ON CONFLICT (user_id) DO UPDATE SET identity_key = EXCLUDED.identity_key, updated_at = now()`,
		user, key)
	return err
}

func (s *Store) IdentityKey(ctx context.Context, user int64) ([]byte, time.Time, error) {
	var key []byte
	var updated time.Time
	err := s.pool.QueryRow(ctx, `SELECT identity_key, updated_at FROM user_keys WHERE user_id = $1`,
		user).Scan(&key, &updated)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, updated, ErrNotFound
	}
	return key, updated, err
}

func (s *Store) CreateVideoMessage(ctx context.Context, id string, owner int64, seconds int) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO voices (id,owner_id,duration_sec,media_type) VALUES ($1::uuid,$2,$3,'video')`, id, owner, seconds)
	return err
}
