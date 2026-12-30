package httpapi

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"socialnet/internal/store"
)

func (s *Server) chatWorkspaceRoutes(r chi.Router) {
	r.Patch("/conversations/{id}/scheduled-messages/{scheduled}", s.handleScheduledMessages)
	r.Put("/voice/{vid}/transcription-consent", s.handleVoiceConsent)
	r.Post("/conversations/{id}/messages/{mid}/local-voice-access", s.handleLocalVoiceAccess)
	r.Get("/conversations/{id}/draft", s.handleChatDraft)
	r.Put("/conversations/{id}/draft", s.handleChatDraft)
	r.Put("/conversations/{id}/folder", s.handleChatFolder)
	r.Get("/conversations/{id}/channel", s.handleChatChannel)
	r.Put("/conversations/{id}/channel", s.handleChatChannel)
	r.Get("/messages/business", s.handleChatBusiness)
	r.Put("/messages/business", s.handleChatBusiness)
}

type chatDraft struct {
	UserID   int64  `json:"user_id"`
	Enabled  bool   `json:"enabled"`
	Revision int64  `json:"revision"`
	Body     string `json:"body"`
}

func (s *Server) handleChatDraft(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	c, ok := s.conversation(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	uid := userIDFrom(ctx)
	pool := s.store.Pool()
	prefix := []byte(fmt.Sprintf("chat-draft:%d:%d:", uid, c.ID))
	d := chatDraft{UserID: uid}
	var sealed []byte
	var err error
	if r.Method == http.MethodGet {
		err = pool.QueryRow(ctx, `SELECT draft_enabled,draft_revision,draft_enc FROM conversation_state
			WHERE conversation_id=$1 AND user_id=$2`, c.ID, uid).Scan(&d.Enabled, &d.Revision, &sealed)
		if err == nil && len(sealed) > 0 {
			var raw []byte
			raw, err = s.box.Open(sealed)
			if err == nil && !bytes.HasPrefix(raw, prefix) {
				err = errors.New("invalid draft binding")
			}
			if err == nil {
				d.Body = string(raw[len(prefix):])
			}
		}
	} else {
		var req struct {
			UserID   int64   `json:"user_id"`
			Enabled  *bool   `json:"enabled"`
			Revision *int64  `json:"revision"`
			Body     *string `json:"body"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		// Bind writes to the loaded account, including retries after a session refresh.
		if req.UserID != uid || req.Enabled == nil || req.Revision == nil || *req.Revision < 0 || req.Body == nil || utf8.RuneCountInString(*req.Body) > 4000 || (!*req.Enabled && *req.Body != "") {
			writeError(w, 422, "invalid_draft", "Проверьте аккаунт, версию и длину черновика.")
			return
		}
		d.Enabled, d.Body = *req.Enabled, *req.Body
		if d.Enabled && c.HasEncrypted {
			writeError(w, 409, "encrypted_chat", "Синхронизация черновиков в этом диалоге недоступна.")
			return
		}
		if d.Body != "" {
			sealed, err = s.box.Seal(append(prefix, d.Body...))
			if err != nil {
				s.internalError(w, r, err)
				return
			}
		}
		// Clear operations increment the revision too, so a late writer cannot
		// resurrect a draft after a successful send or opt-out.
		err = pool.QueryRow(ctx, `UPDATE conversation_state st SET draft_enabled=$3,draft_enc=$4,draft_revision=draft_revision+1
			FROM conversations c WHERE st.conversation_id=$1 AND st.user_id=$2 AND c.id=st.conversation_id
			AND st.draft_revision=$5 AND NOT c.has_encrypted
			AND EXISTS(SELECT 1 FROM users WHERE id=$2 AND deleted_at IS NULL)
			RETURNING draft_revision`, c.ID, uid, d.Enabled, sealed, *req.Revision).Scan(&d.Revision)
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, 409, "draft_conflict", "Черновик уже изменён. Выберите версию.")
			return
		}
		if err == nil {
			s.hub.Publish(uid, "chat_draft", map[string]int64{"conversation_id": c.ID, "revision": d.Revision})
		}
	}
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "not_found", "Беседа недоступна.")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, struct {
		chatDraft
		Encrypted bool   `json:"encrypted"`
		Group     bool   `json:"group"`
		Channel   bool   `json:"channel"`
		Role      string `json:"role"`
	}{d, c.HasEncrypted, c.Kind == "group", c.Channel, c.MyRole})
}

func (s *Server) handleChatFolder(w http.ResponseWriter, r *http.Request) {
	c, ok := s.conversation(w, r)
	if !ok {
		return
	}
	var req struct {
		Folder *string `json:"folder"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if req.Folder == nil || (*req.Folder != "" && *req.Folder != "work") {
		writeError(w, 422, "invalid_folder", "Выберите папку «Работа» или уберите отметку.")
		return
	}
	uid := userIDFrom(r.Context())
	tag, err := s.store.Pool().Exec(r.Context(), `UPDATE conversation_state SET chat_folder=$3 WHERE conversation_id=$1 AND user_id=$2`, c.ID, uid, *req.Folder)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() != 1 {
		writeError(w, 404, "not_found", "Беседа недоступна.")
		return
	}
	s.hub.Publish(uid, "chat_folder", map[string]int64{"conversation_id": c.ID})
	w.WriteHeader(204)
}

func (s *Server) handleChatChannel(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	c, ok := s.groupConv(w, r)
	if !ok || hikeChatLocked(w, c) {
		return
	}
	if c.MyRole == "member" || (r.Method == http.MethodPut && c.MyRole != "owner") {
		writeError(w, 403, "forbidden", "Недостаточно прав для управления каналом.")
		return
	}
	ctx := r.Context()
	pool := s.store.Pool()
	if r.Method == http.MethodPut {
		var req struct {
			Enabled *bool `json:"enabled"`
		}
		if !decodeJSON(w, r, &req) {
			return
		}
		if req.Enabled == nil {
			writeError(w, 422, "invalid_channel", "Укажите режим канала.")
			return
		}
		tag, err := pool.Exec(ctx, `UPDATE conversations SET channel_since=CASE WHEN $3 THEN COALESCE(channel_since,now()) END
			WHERE id=$1 AND owner_id=$2 AND kind='group' AND event_id IS NULL`, c.ID, userIDFrom(ctx), *req.Enabled)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if tag.RowsAffected() != 1 {
			writeError(w, 403, "forbidden", "Только владелец может менять режим канала.")
			return
		}
		for _, uid := range c.Members {
			s.hub.Publish(uid, "chat_channel", map[string]int64{"conversation_id": c.ID})
		}
		w.WriteHeader(204)
		return
	}
	// A group read receipt is a high-water mark, not a play counter. Count
	// current subscribers only, excluding posts that predate their membership.
	var stats struct {
		Enabled        bool `json:"enabled"`
		Subscribers    int  `json:"subscribers"`
		NewSubscribers int  `json:"new_subscribers"`
		Posts          int  `json:"posts"`
		Reach          int  `json:"reach"`
		Views          int  `json:"views"`
		Reactions      int  `json:"reactions"`
	}
	err := pool.QueryRow(ctx, `WITH scope AS (
		SELECT channel_since,GREATEST(channel_since,now()-interval '30 days') AS since FROM conversations WHERE id=$1
	), audience AS (
		SELECT st.user_id,st.last_read_id,st.joined_at FROM conversation_state st JOIN users u ON u.id=st.user_id
		WHERE st.conversation_id=$1 AND st.role='member' AND u.deleted_at IS NULL
	), posts AS (
		SELECT m.id,m.created_at,m.sender_id FROM messages m,scope s WHERE m.conversation_id=$1
		AND m.kind='text' AND m.deleted_at IS NULL AND s.channel_since IS NOT NULL AND m.created_at>=s.since
	), reads AS (
		SELECT a.user_id FROM audience a JOIN posts p ON p.id<=a.last_read_id AND p.created_at>=a.joined_at AND a.user_id<>p.sender_id
	)
	SELECT channel_since IS NOT NULL,(SELECT count(*) FROM audience),
	(SELECT count(*) FROM audience WHERE joined_at>=scope.since AND scope.channel_since IS NOT NULL),
	(SELECT count(*) FROM posts),(SELECT count(DISTINCT user_id) FROM reads),(SELECT count(*) FROM reads),
	(SELECT count(*) FROM message_reactions r JOIN posts p ON r.message_id=p.id JOIN audience a ON a.user_id=r.user_id)
	FROM scope`, c.ID).Scan(&stats.Enabled, &stats.Subscribers, &stats.NewSubscribers, &stats.Posts, &stats.Reach, &stats.Views, &stats.Reactions)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, stats)
}

type chatBusiness struct {
	AutoReply string   `json:"auto_reply"`
	Templates []string `json:"templates"`
}

func (s *Server) handleChatBusiness(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	ctx := r.Context()
	uid := userIDFrom(ctx)
	pool := s.store.Pool()
	b := chatBusiness{Templates: []string{}}
	var err error
	if r.Method == http.MethodGet {
		err = pool.QueryRow(ctx, `SELECT auto_reply,templates FROM chat_business WHERE user_id=$1`, uid).Scan(&b.AutoReply, &b.Templates)
		if errors.Is(err, pgx.ErrNoRows) {
			err = nil
		}
	} else {
		if !decodeJSON(w, r, &b) {
			return
		}
		b.AutoReply = strings.TrimSpace(b.AutoReply)
		if b.Templates == nil || len(b.Templates) > 12 || utf8.RuneCountInString(b.AutoReply) > 1000 {
			writeError(w, 422, "invalid_business", "Допустимо до 12 шаблонов и 1000 символов в автоответе.")
			return
		}
		for i, v := range b.Templates {
			v = strings.TrimSpace(v)
			if v == "" || utf8.RuneCountInString(v) > 1000 {
				writeError(w, 422, "invalid_business", "Шаблон должен содержать от 1 до 1000 символов.")
				return
			}
			b.Templates[i] = v
		}
		_, err = pool.Exec(ctx, `INSERT INTO chat_business(user_id,auto_reply,templates) VALUES($1,$2,$3)
			ON CONFLICT(user_id) DO UPDATE SET auto_reply=excluded.auto_reply,templates=excluded.templates`, uid, b.AutoReply, b.Templates)
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, b)
}

// Auto-replies are plain direct text, never recursive bot or service events.
// SendMessage atomically enforces a 24 hour cooldown per recipient pair.
func (s *Server) businessReply(ctx context.Context, c *store.ConvInfo, sender int64) {
	uid := c.Peer(sender)
	var body string
	err := s.store.Pool().QueryRow(ctx, `SELECT b.auto_reply FROM chat_business b
		JOIN conversation_state cs ON cs.user_id=b.user_id AND cs.conversation_id=$1
		JOIN users u ON u.id=b.user_id WHERE b.user_id=$2 AND b.auto_reply<>'' AND u.bot_community_id IS NULL
		AND (cs.last_auto_reply_at IS NULL OR cs.last_auto_reply_at<now()-interval '24 hours')`, c.ID, uid).Scan(&body)
	if err != nil {
		return
	}
	peer, err := s.store.UserByID(ctx, sender)
	if err != nil || peer.BannedAt != nil {
		return
	}
	rel, err := s.store.Relationship(ctx, uid, sender)
	if err != nil {
		return
	}
	allowed, err := s.mayMessage(ctx, uid, sender, peer.MessagePrivacy, rel)
	if err != nil || !allowed || !s.msgLimiter.allow("auto:"+strconv.FormatInt(uid, 10)) {
		return
	}
	msg, err := s.store.SendMessage(ctx, store.NewMessage{ConversationID: c.ID, SenderID: uid, Body: body, AutoReply: true})
	if err == nil {
		s.broadcast(ctx, c, uid, msg)
	}
}
