package store

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

type CreatorProduct struct {
	ID          int64      `json:"id"`
	AuthorID    int64      `json:"author_id"`
	Username    string     `json:"username"`
	Kind        string     `json:"kind"`
	Title       string     `json:"title"`
	Description string     `json:"description"`
	Price       int64      `json:"price"`
	Archived    bool       `json:"archived"`
	ExpiresAt   *time.Time `json:"expires_at,omitempty"`
	Body        string     `json:"body,omitempty"`
	Sales       *int64     `json:"sales,omitempty"`
}

// A profile's visibility applies both to discovery and to checkout. Paid
// materials never travel through the public post, media or search APIs.
const creatorVisible = `
	u.banned_at IS NULL AND u.deleted_at IS NULL
	AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=u.id)
		OR (b.blocker_id=u.id AND b.blocked_id=$1))`

const creatorProfileOpen = `(u.id=$1 OR u.profile_visibility='everyone' OR
	(u.profile_visibility='friends'
	AND EXISTS (SELECT 1 FROM follows WHERE follower_id=$1 AND followee_id=u.id)
	AND EXISTS (SELECT 1 FROM follows WHERE follower_id=u.id AND followee_id=$1)))`

func (s *Store) CreatorProducts(ctx context.Context, me, author int64, library bool, before int64, limit int) ([]CreatorProduct, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT p.id,p.author_id,u.username,p.kind,p.title,p.description,p.price,p.archived,b.expires_at,
			CASE WHEN p.author_id=$1 OR (b.transaction_id IS NOT NULL AND (b.expires_at IS NULL OR b.expires_at>now()))
				THEN p.body ELSE '' END,
			CASE WHEN p.author_id=$1 THEN (SELECT count(*) FROM creator_purchases WHERE product_id=p.id) END
		FROM creator_products p JOIN users u ON u.id=p.author_id
		LEFT JOIN LATERAL (SELECT transaction_id,expires_at FROM creator_purchases
			WHERE buyer_id=$1 AND product_id=p.id ORDER BY transaction_id DESC LIMIT 1) b ON true
		WHERE p.id<$4 AND `+creatorVisible+`
		AND CASE WHEN $3 THEN b.transaction_id IS NOT NULL
			ELSE `+creatorProfileOpen+` AND
			CASE WHEN $2::bigint=0 THEN NOT p.archived AND u.searchable
				ELSE p.author_id=$2 AND (NOT p.archived OR $1=$2) END END
		ORDER BY p.id DESC LIMIT $5`, me, author, library, before, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[CreatorProduct])
}

func (s *Store) PublishCreatorProduct(ctx context.Context, author int64, p CreatorProduct) (int64, error) {
	var id int64
	err := s.pool.QueryRow(ctx, `INSERT INTO creator_products(author_id,kind,title,description,price,body)
		VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, author, p.Kind, p.Title, p.Description, p.Price, p.Body).Scan(&id)
	return id, err
}

func (s *Store) ArchiveCreatorProduct(ctx context.Context, author, id int64) error {
	tag, err := s.pool.Exec(ctx, `UPDATE creator_products SET archived=true WHERE id=$2 AND author_id=$1`, author, id)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

func (s *Store) AppendCreatorProduct(ctx context.Context, author, id int64, text string) error {
	tag, err := s.pool.Exec(ctx, `UPDATE creator_products SET body=$3 || E'\n\n' || body
		WHERE id=$2 AND author_id=$1 AND kind='subscription' AND char_length(body)+2+char_length($3)<=64000`, author, id, text)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

// The product row serializes checkout with archiving and concurrent purchases.
// A different key cannot bill again while the first entitlement is active.
func (s *Store) BuyCreatorProduct(ctx context.Context, me, id, price int64, key string) (*TxRecord, error) {
	var receipt *TxRecord
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		var author int64
		var kind, title string
		var current int64
		var archived bool
		err := tx.QueryRow(ctx, `SELECT p.author_id,p.kind,p.title,p.price,p.archived
			FROM creator_products p JOIN users u ON u.id=p.author_id
			WHERE p.id=$2 AND p.author_id<>$1 AND `+creatorVisible+` AND `+creatorProfileOpen+`
			FOR UPDATE OF p`, me, id).Scan(&author, &kind, &title, &current, &archived)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if current != price {
			return ErrOfferChanged
		}
		receipt, err = findByIdemKey(ctx, tx, me, key)
		if err != nil {
			return err
		}
		if receipt != nil {
			var same bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM creator_purchases
				WHERE transaction_id=$1 AND product_id=$2 AND buyer_id=$3)`, receipt.ID, id, me).Scan(&same); err != nil {
				return err
			}
			if !same {
				return ErrIdempotencyReuse
			}
			return nil
		}
		var active bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM creator_purchases
			WHERE product_id=$1 AND buyer_id=$2 AND (expires_at IS NULL OR expires_at>now()))`, id, me).Scan(&active); err != nil {
			return err
		}
		if active || archived {
			return ErrOfferChanged
		}
		memo := "Цифровой товар · " + title
		if kind == "subscription" {
			memo = "Подписка на автора · 30 дней · " + title
		}
		receipt, err = transferTx(ctx, tx, Transfer{Kind: "purchase", From: UserAccount(me), To: UserAccount(author),
			Amount: current, Memo: memo, Initiator: me, IdemKey: key})
		if err != nil {
			return err
		}
		if receipt.Replayed {
			return ErrIdempotencyReuse
		}
		_, err = tx.Exec(ctx, `INSERT INTO creator_purchases(transaction_id,product_id,buyer_id,expires_at)
			VALUES ($1,$2,$3,CASE WHEN $4::boolean THEN now()+interval '30 days' END)`,
			receipt.ID, id, me, kind == "subscription")
		return err
	})
	if _, dup := isUnique(err); dup {
		return nil, ErrIdempotencyReuse
	}
	return receipt, err
}
