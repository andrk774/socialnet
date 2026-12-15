package store

import (
	"context"
	"fmt"
	"net/url"
	"slices"

	"github.com/jackc/pgx/v5"
)

// Titles and descriptions are text, paths are local to the configured app.
// Never include private post contents or direct third-party ticket URLs.
type DigestCard struct {
	Section, Title, Detail, Path string
}

const digestPosts = `
 SELECT 'Обсуждают в SocialNet',
   coalesce(nullif(left(btrim(p.text),100),''),'Публикация #'||p.id),
   'Реакций '||p.likes_count||' · Комментариев '||p.comments_count,
   '/p/'||p.id
 FROM posts p JOIN users a ON a.id=p.author_id LEFT JOIN communities c ON c.id=p.community_id
 LEFT JOIN feed_preferences fp ON fp.user_id=$1
 WHERE p.created_at>=$2 AND p.author_id<>$1 AND a.deleted_at IS NULL
   AND p.audience='everyone' AND a.profile_visibility='everyone'
   AND (c.id IS NULL OR c.visibility='open')
   AND NOT EXISTS (SELECT 1 FROM blocks b
       WHERE (b.blocker_id=$1 AND b.blocked_id IN (p.author_id,c.owner_id))
          OR (b.blocked_id=$1 AND b.blocker_id IN (p.author_id,c.owner_id)))
   AND ` + postVisible + trialDistribution + recommendationExclusions + `
 ORDER BY p.likes_count+p.comments_count DESC,p.id DESC LIMIT 3`

const digestMusic = `
 FROM music_artist_subscriptions m JOIN tracks t ON lower(btrim(t.artist))=m.artist
 JOIN users u ON u.id=t.uploader_id
 LEFT JOIN track_releases meta ON meta.track_id=t.id
 LEFT JOIN music_track_preferences pref ON pref.track_id=t.id AND pref.user_id=m.user_id
 LEFT JOIN track_concerts ev ON ev.track_id=t.id
 WHERE m.user_id=$1 AND t.removed_at IS NULL
 AND u.banned_at IS NULL AND u.deleted_at IS NULL
 AND NOT coalesce(meta.adult,false) AND NOT coalesce(meta.explicit,false)
 AND NOT coalesce(pref.hidden,false)
 AND NOT EXISTS (SELECT 1 FROM blocks b
    WHERE (b.blocker_id=$1 AND b.blocked_id=t.uploader_id)
       OR (b.blocked_id=$1 AND b.blocker_id=t.uploader_id))`

func (s *Store) DigestCards(ctx context.Context, c DigestCandidate) ([]DigestCard, error) {
	var cards []DigestCard
	query := func(sql string, args ...any) error {
		rows, err := s.pool.Query(ctx, sql, args...)
		if err != nil {
			return err
		}
		items, err := pgx.CollectRows(rows, pgx.RowToStructByPos[DigestCard])
		if err != nil {
			return err
		}
		cards = append(cards, items...)
		return nil
	}
	has := func(category string) bool { return slices.Contains(c.Categories, category) }
	if has("posts") {
		if err := query(digestPosts, c.UserID, c.Since); err != nil {
			return nil, err
		}
	}
	if has("reactions") {
		var likes, comments int
		err := s.pool.QueryRow(ctx, `SELECT count(*) FILTER (WHERE type='like'),
   count(*) FILTER (WHERE type IN ('comment','reply')) FROM notifications
   WHERE user_id=$1 AND created_at>=$2`, c.UserID, c.Since).Scan(&likes, &comments)
		if err != nil {
			return nil, err
		}
		if likes+comments > 0 {
			cards = append(cards, DigestCard{"Реакции", "На ваши публикации ответили", fmt.Sprintf("Отметок «Нравится» %d · Комментариев и ответов %d", likes, comments), "/notifications"})
		}
	}
	if has("people") {
		people, err := s.FriendSuggestions(ctx, c.UserID)
		if err != nil {
			return nil, err
		}
		for _, u := range people[:min(2, len(people))] {
			cards = append(cards, DigestCard{"Возможно, вы знакомы", u.FirstName + " " + u.LastName, fmt.Sprintf("Общих друзей %d", u.MutualCount), "/u/" + url.PathEscape(u.Username)})
		}
	}
	if has("communities") {
		groups, err := s.DiscoverCommunities(ctx, c.UserID)
		if err != nil {
			return nil, err
		}
		for _, g := range groups[:min(2, len(groups))] {
			cards = append(cards, DigestCard{"Открытое сообщество", g.Name, fmt.Sprintf("Участников %d", g.MembersCount), "/c/" + url.PathEscape(g.Slug)})
		}
	}
	if has("releases") {
		err := query(`SELECT 'Новое в каталоге',t.title,t.artist,'/music?track='||t.id`+digestMusic+
			` AND t.created_at>=$2 ORDER BY t.created_at DESC,t.id LIMIT 2`, c.UserID, c.Since)
		if err != nil {
			return nil, err
		}
	}
	if has("concerts") {
		err := query(`SELECT 'Концерты на неделе',t.artist,to_char(ev.concert_date,'DD.MM.YYYY')||' · '||ev.place||' · '||ev.venue,'/music?track='||t.id`+digestMusic+
			` AND ev.concert_date>=current_date AND ev.concert_date<current_date+7
    ORDER BY ev.concert_date,t.id LIMIT 2`, c.UserID)
		if err != nil {
			return nil, err
		}
	}
	return cards, nil
}
