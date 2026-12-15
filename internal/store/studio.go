package store

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/jackc/pgx/v5"
	"strings"
)

// This is distribution only. Visibility and block checks are always applied first.
const trialDistribution = ` AND (p.trial_until IS NULL OR p.trial_until<=now() OR p.author_id=$1
 OR NOT EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.followee_id=p.author_id)) `

const partnerVisible = ` pp.accepted AND u.banned_at IS NULL AND u.profile_visibility='everyone'
 AND p.audience='everyone' AND a.profile_visibility='everyone' AND p.community_id IS NULL
 AND NOT EXISTS(SELECT 1 FROM blocks x WHERE (x.blocker_id=u.id AND x.blocked_id IN ($1,p.author_id))
 OR (x.blocked_id=u.id AND x.blocker_id IN ($1,p.author_id))) `

const studioExtras = `jsonb_strip_nulls(jsonb_build_object(
 'trial',CASE WHEN p.trial_until>now() THEN p.trial_until END,
 'partners',(SELECT jsonb_agg(u.username::text ORDER BY u.id) FROM post_partners pp JOIN users u ON u.id=pp.user_id WHERE pp.post_id=p.id AND ` + partnerVisible + `),
 'product',(SELECT jsonb_build_object('id',m.id,'title',m.title,'price',m.price,'stock',m.stock) FROM post_product link
 JOIN market_products m ON m.id=link.product_id WHERE link.post_id=p.id AND m.seller_id=p.author_id AND m.active AND m.stock>0 AND a.deleted_at IS NULL)))`

const partnerFeed = ` EXISTS(SELECT 1 FROM post_partners pp JOIN users u ON u.id=pp.user_id WHERE pp.post_id=p.id AND ` + partnerVisible + ` AND (pp.user_id=$1 OR EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.followee_id=pp.user_id))) `

type StudioAction struct {
	Action        string  `json:"action"`
	Post          int64   `json:"post_id"`
	Community     int64   `json:"community_id"`
	Product       int64   `json:"product_id"`
	Username      string  `json:"username"`
	Video         string  `json:"video_id"`
	Percent       int     `json:"percent"`
	PlayedSeconds []int16 `json:"played_seconds"`
	Words         string  `json:"words"`
	Links         bool    `json:"links"`
	Days          int     `json:"auto_days"`
	Price         int     `json:"price"`
	City          string  `json:"city"`
	Body          string  `json:"body"`
	Key           string  `json:"key"`
}

func (s *Store) Studio(ctx context.Context, me, cid int64, area string) (json.RawMessage, error) {
	// Limit the initial work before calculating interactions and retention.
	const stats = `WITH recent AS (
 SELECT p.* FROM posts p WHERE p.deleted_at IS NULL AND p.hidden_at IS NULL AND
 (($2::bigint=0 AND p.author_id=$1 AND p.community_id IS NULL)
 OR (p.community_id=$2 AND EXISTS(SELECT 1 FROM community_members cm WHERE cm.user_id=$1 AND cm.community_id=$2 AND cm.role IN ('admin','owner'))))
 ORDER BY p.id DESC LIMIT 100
 ), report AS (
 SELECT p.id,left(p.text,120) AS title,p.likes_count AS likes,p.comments_count AS comments,
 (SELECT count(*) FROM post_shares WHERE post_id=p.id) AS shares,
 (SELECT count(*) FROM post_views WHERE post_id=p.id AND user_id<>p.author_id) AS reach,
 p.trial_until>now() AS trial,
 (SELECT jsonb_agg(jsonb_build_object('name',u.username,'accepted',pp.accepted)) FROM post_partners pp JOIN users u ON pp.user_id=u.id WHERE pp.post_id=p.id) AS partners,
 (SELECT product_id FROM post_product WHERE post_id=p.id) AS product_id,
 (SELECT jsonb_agg(to_jsonb(metrics)) FROM (
 SELECT v.title,
 count(*) FILTER(WHERE cardinality(cp.played_seconds)>0) AS measured,
 ARRAY(SELECT coalesce(hit.viewers,0) FROM generate_series(1,v.duration_sec) AS slots(sec)
       LEFT JOIN (SELECT sample.sec,count(*) AS viewers
                  FROM clip_progress samples CROSS JOIN LATERAL unnest(samples.played_seconds) AS sample(sec)
                  WHERE samples.post_id=p.id AND samples.video_id=v.id AND samples.first_seen>now()-interval '30 days'
                  GROUP BY sample.sec) hit USING(sec)
       ORDER BY slots.sec) AS seconds,
 count(cp.user_id) AS plays,count(*) FILTER(WHERE cp.pct>=25) AS quarter,
 count(*) FILTER(WHERE cp.pct>=50) AS half,count(*) FILTER(WHERE cp.pct>=75) AS three,
 count(*) FILTER(WHERE cp.pct>=95) AS finish,
 count(*) FILTER(WHERE coalesce(f.created_at,m.joined_at) BETWEEN cp.first_seen AND cp.first_seen+interval '24 hours') AS converted
 FROM post_videos pv JOIN videos v ON v.id=pv.video_id
 LEFT JOIN clip_progress cp ON cp.post_id=pv.post_id AND cp.video_id=pv.video_id AND cp.first_seen>now()-interval '30 days'
 LEFT JOIN follows f ON p.community_id IS NULL AND f.follower_id=cp.user_id AND f.followee_id=p.author_id
 LEFT JOIN community_members m ON m.community_id=p.community_id AND m.user_id=cp.user_id
 WHERE pv.post_id=p.id AND v.status='ready' AND v.duration_sec BETWEEN 1 AND 180 GROUP BY v.id,v.title) metrics) AS clips
 FROM recent p
 )
 SELECT jsonb_build_object(
 'posts',coalesce((SELECT jsonb_agg(to_jsonb(report) ORDER BY id DESC) FROM report),'[]'),
 'invites',(SELECT jsonb_agg(to_jsonb(i)) FROM (
 SELECT p.id,left(p.text,120) AS title,a.username FROM post_partners pp
 JOIN posts p ON p.id=pp.post_id JOIN users a ON a.id=p.author_id LEFT JOIN communities c ON c.id=p.community_id
 WHERE pp.user_id=$1 AND NOT pp.accepted AND ` + postVisible + ` ORDER BY p.id DESC LIMIT 50) i),
 'shops',(SELECT jsonb_agg(to_jsonb(pr)) FROM (SELECT id,title FROM market_products WHERE seller_id=$1 AND active ORDER BY id DESC LIMIT 100) pr),
 'groups',(SELECT jsonb_agg(to_jsonb(g)) FROM (SELECT c.id,c.name,c.slug FROM community_members cm JOIN communities c ON cm.community_id=c.id
 WHERE cm.user_id=$1 AND cm.role IN ('admin','owner') AND c.hidden_at IS NULL ORDER BY c.name LIMIT 100) g),
 'nearby',(SELECT jsonb_agg(to_jsonb(n)) FROM (
 SELECT e.id,e.title,e.place,e.starts_at,c.slug,c.name FROM events e LEFT JOIN communities c ON e.community_id=c.id
 WHERE $3::text<>'' AND e.starts_at>now() AND ` + eventVisible + ` AND (strpos(lower(e.place),lower($3))>0
 OR EXISTS(SELECT 1 FROM community_studio cs WHERE cs.community_id=c.id AND lower(cs.city)=lower($3)))
 ORDER BY e.starts_at LIMIT 30) n),
 'local_groups',(SELECT jsonb_agg(to_jsonb(g)) FROM (SELECT c.name,c.slug FROM community_studio cs JOIN communities c ON c.id=cs.community_id
 WHERE $3<>'' AND lower(cs.city)=lower($3) AND c.visibility='open' AND c.hidden_at IS NULL ORDER BY c.name LIMIT 20) g)
 )`
	var out json.RawMessage
	err := s.pool.QueryRow(ctx, stats, me, cid, area).Scan(&out)
	return out, err
}

func (s *Store) StudioCommunity(ctx context.Context, me, cid int64) (json.RawMessage, error) {
	const query = `WITH viewer AS (SELECT c.id, cm.role, coalesce(cm.role IN ('owner','admin'),false) AS manage,
 cs.words,cs.links,cs.auto_days,cs.price,cs.city,cs.blocked_count,cs.joined_count,cp.until_at
 FROM communities c LEFT JOIN community_members cm ON cm.community_id=c.id AND cm.user_id=$1
 LEFT JOIN community_studio cs ON cs.community_id=c.id
 LEFT JOIN community_pass cp ON cp.community_id=c.id AND cp.user_id=$1 AND cp.until_at>now()
 WHERE c.id=$2 AND c.hidden_at IS NULL AND (c.visibility='open' OR cm.role IS NOT NULL)
 AND NOT EXISTS(SELECT 1 FROM community_bans b WHERE b.community_id=c.id AND b.user_id=$1))
 SELECT jsonb_build_object('manage',manage,'member',role IS NOT NULL,'price',coalesce(price,0),'until',until_at,
 'rules',CASE WHEN manage THEN jsonb_build_object('words',words,'links',links,'auto_days',auto_days,'city',city,
 'blocked',blocked_count,'approved',joined_count,'members',(SELECT count(*) FROM community_members WHERE community_id=$2),
 'pending',(SELECT count(*) FROM community_join_requests WHERE community_id=$2),
 'paid',(SELECT count(*) FROM community_pass WHERE community_id=$2 AND until_at>now())) END,
 'notes',CASE WHEN manage OR (role IS NOT NULL AND until_at IS NOT NULL) THEN
 (SELECT jsonb_agg(to_jsonb(n)) FROM (SELECT id,body,created_at FROM supporter_notes WHERE community_id=$2 ORDER BY id DESC LIMIT 30) n) END)
 FROM viewer`
	var out json.RawMessage
	err := s.pool.QueryRow(ctx, query, me, cid).Scan(&out)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrNotFound
	}
	return out, err
}

func (s *Store) ClipProgress(ctx context.Context, me int64, x StudioAction) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO clip_progress(post_id,user_id,video_id,pct,played_seconds)
 SELECT p.id,$1,pv.video_id,$4,ARRAY(SELECT n FROM unnest($5::smallint[]) n WHERE n<=v.duration_sec)
 FROM posts p JOIN users a ON a.id=p.author_id LEFT JOIN communities c ON c.id=p.community_id
 JOIN post_videos pv ON pv.post_id=p.id JOIN videos v ON v.id=pv.video_id
 WHERE p.id=$2 AND pv.video_id=$3::uuid AND p.author_id<>$1 AND v.status='ready'
 AND v.duration_sec BETWEEN 1 AND 180 AND video_visible_to($1,v.id) AND `+postVisible+`
 ON CONFLICT(post_id,video_id,user_id) DO UPDATE SET pct=greatest(clip_progress.pct,excluded.pct),
 played_seconds=ARRAY(SELECT DISTINCT n FROM unnest(clip_progress.played_seconds || excluded.played_seconds) n ORDER BY n)`, me, x.Post, x.Video, x.Percent, x.PlayedSeconds)
	return err
}

// Partners appear only after acceptance. The post lock serializes edits and the invite cap.
func (s *Store) StudioPost(ctx context.Context, me int64, x StudioAction) error {
	return s.inTx(ctx, func(tx pgx.Tx) error {
		var author int64
		err := tx.QueryRow(ctx, `SELECT p.author_id FROM posts p JOIN users a ON a.id=p.author_id LEFT JOIN communities c ON c.id=p.community_id
 WHERE p.id=$2 AND p.community_id IS NULL AND `+postVisible+` FOR UPDATE OF p`, me, x.Post).Scan(&author)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if author != me && x.Action != "accept" && x.Action != "leave" {
			return ErrNotFound
		}
		var stmt string
		args := []any{x.Post, me}
		switch x.Action {
		case "invite":
			stmt = `INSERT INTO post_partners(post_id,user_id) SELECT p.id,u.id FROM posts p JOIN users a ON a.id=p.author_id
 JOIN users u ON u.username=$3 WHERE p.id=$1 AND p.author_id=$2 AND u.id<>$2 AND u.banned_at IS NULL AND u.system_identity IS NULL
 AND p.audience='everyone' AND u.profile_visibility='everyone' AND a.profile_visibility='everyone'
 AND (SELECT count(*) FROM post_partners WHERE post_id=$1)<3
 AND EXISTS(SELECT 1 FROM follows WHERE follower_id=$2 AND followee_id=u.id)
 AND EXISTS(SELECT 1 FROM follows WHERE follower_id=u.id AND followee_id=$2)
 ON CONFLICT DO NOTHING`
			args = append(args, strings.TrimPrefix(x.Username, "@"))
		case "accept":
			stmt = `UPDATE post_partners pp SET accepted=true FROM users u,posts p,users a
 WHERE pp.post_id=$1 AND pp.user_id=$2 AND p.id=$1 AND u.id=$2 AND p.author_id=a.id AND p.audience='everyone'
 AND u.profile_visibility='everyone' AND a.profile_visibility='everyone' AND NOT pp.accepted
 AND EXISTS(SELECT 1 FROM follows WHERE follower_id=$2 AND followee_id=a.id)
 AND EXISTS(SELECT 1 FROM follows WHERE follower_id=a.id AND followee_id=$2)`
		case "leave":
			stmt = `DELETE FROM post_partners WHERE post_id=$1 AND user_id=$2`
		case "remove":
			stmt = `DELETE FROM post_partners WHERE post_id=$1 AND user_id=(SELECT id FROM users WHERE username=$2)`
			args[1] = x.Username
		case "publish":
			stmt = `UPDATE posts SET trial_until=NULL WHERE id=$1 AND author_id=$2 AND trial_until IS NOT NULL`
		case "product":
			if x.Product == 0 {
				stmt = `DELETE FROM post_product WHERE post_id=$1`
				args = args[:1]
			} else {
				stmt = `INSERT INTO post_product(post_id,product_id) SELECT $1,id FROM market_products WHERE seller_id=$2 AND id=$3 AND active
 ON CONFLICT(post_id) DO UPDATE SET product_id=excluded.product_id`
				args = append(args, x.Product)
			}
		default:
			return ErrNotFound
		}
		tag, err := tx.Exec(ctx, stmt, args...)
		if err == nil && tag.RowsAffected() == 0 {
			return ErrNotFound
		}
		return err
	})
}

func (s *Store) ConfigureStudio(ctx context.Context, me int64, x StudioAction) error {
	var stmt string
	args := []any{x.Community, me}
	const manage = ` FROM community_members cm JOIN communities c ON c.id=cm.community_id
 WHERE cm.community_id=$1 AND cm.user_id=$2 AND cm.role IN ('owner','admin') AND c.hidden_at IS NULL `
	if x.Action == "note" {
		stmt = `INSERT INTO supporter_notes(community_id,author_id,body) SELECT $1,$2,$3::text` + manage
		args = append(args, x.Body)
	} else {
		stmt = `INSERT INTO community_studio(community_id,words,links,auto_days,price,city) SELECT $1,$3,$4,$5,$6,$7` + manage + `
 ON CONFLICT(community_id) DO UPDATE SET words=excluded.words,links=excluded.links,auto_days=excluded.auto_days,price=excluded.price,city=excluded.city`
		args = append(args, x.Words, x.Links, x.Days, x.Price, x.City)
	}
	tag, err := s.pool.Exec(ctx, stmt, args...)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

var ErrOfferChanged = errors.New("subscription offer changed")

func (s *Store) BuyPass(ctx context.Context, me int64, x StudioAction) error {
	return s.inTx(ctx, func(tx pgx.Tx) error {
		var price int
		err := tx.QueryRow(ctx, `SELECT cs.price FROM community_studio cs JOIN communities c ON c.id=cs.community_id
 JOIN community_members cm ON cm.community_id=c.id AND cm.user_id=$1
 WHERE c.id=$2 AND c.hidden_at IS NULL AND cm.role NOT IN ('owner','admin')
 AND NOT EXISTS(SELECT 1 FROM community_bans WHERE user_id=$1 AND community_id=$2) FOR UPDATE OF cs,cm`, me, x.Community).Scan(&price)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		var active bool
		if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM community_pass WHERE user_id=$1 AND community_id=$2 AND until_at>now())`, me, x.Community).Scan(&active); err != nil || active {
			return err
		}
		if price == 0 || price != x.Price {
			return ErrOfferChanged
		}
		rec, err := transferTx(ctx, tx, Transfer{Kind: "purchase", From: UserAccount(me), To: CommunityAccount(x.Community), Initiator: me, Amount: int64(price), Memo: "Подписка на сообщество · 30 дней", IdemKey: "pass:" + x.Key})
		if err != nil {
			return err
		}
		if rec.Replayed {
			return ErrOfferChanged
		}
		_, err = tx.Exec(ctx, `INSERT INTO community_pass(community_id,user_id,until_at) VALUES ($1,$2,now()+interval '30 days') ON CONFLICT(community_id,user_id) DO UPDATE SET until_at=excluded.until_at`, x.Community, me)
		return err
	})
}

func (s *Store) AutoJoin(ctx context.Context, user, cid int64) (bool, error) {
	var ok bool
	err := s.pool.QueryRow(ctx, `WITH inserted AS (
 INSERT INTO community_members(community_id,user_id)
 SELECT c.id,u.id FROM communities c JOIN community_studio cs ON cs.community_id=c.id JOIN users u ON u.id=$1
 WHERE c.id=$2 AND c.visibility='closed' AND c.hidden_at IS NULL AND cs.auto_days>0
 AND u.banned_at IS NULL AND u.email_verified_at IS NOT NULL AND u.created_at<=now()-make_interval(days=>cs.auto_days)
 AND NOT EXISTS(SELECT 1 FROM community_bans b WHERE b.community_id=c.id AND b.user_id=u.id)
 ON CONFLICT DO NOTHING RETURNING community_id
 ), cleared AS (DELETE FROM community_join_requests WHERE user_id=$1 AND community_id IN (SELECT community_id FROM inserted)),
 counted AS (UPDATE community_studio SET joined_count=joined_count+1 WHERE community_id IN(SELECT community_id FROM inserted))
 SELECT EXISTS(SELECT 1 FROM inserted)`, user, cid).Scan(&ok)
	return ok, err
}

func (s *Store) BlockedReply(ctx context.Context, me, post, cid int64, body string) (bool, error) {
	var denied bool
	err := s.pool.QueryRow(ctx, `WITH hit AS (
 UPDATE community_studio cs SET blocked_count=blocked_count+1
 WHERE community_id=$1 AND NOT EXISTS(SELECT 1 FROM community_members WHERE community_id=$1 AND user_id=$2 AND role IN ('owner','admin','moderator','editor'))
 AND ((cs.links AND $3::text ~* '(https?://|www[.])') OR EXISTS(
 SELECT 1 FROM unnest(string_to_array(cs.words,chr(10))) w WHERE btrim(w)<>'' AND strpos(lower($3),lower(btrim(w)))>0)
 OR (cs.words<>'' AND EXISTS(SELECT 1 FROM comments WHERE post_id=$4 AND author_id=$2 AND text=$3 AND created_at>now()-interval '1 minute')))
 RETURNING 1)
 SELECT EXISTS(SELECT 1 FROM hit)`, cid, me, body, post).Scan(&denied)
	return denied, err
}
