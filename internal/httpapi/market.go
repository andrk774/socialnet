package httpapi

import (
	"errors"
	"fmt"
	"net/http"
	"socialnet/internal/store"
	"strings"

	"github.com/jackc/pgx/v5"
)

func (s *Server) marketList(w http.ResponseWriter, r *http.Request) {
	s.discoveryJSON(w, r, `SELECT jsonb_build_object('payment_mode','coins','items',COALESCE(jsonb_agg(x),'[]')) FROM (
 SELECT p.*,u.username,u.first_name FROM market_products p JOIN users u ON u.id=p.seller_id
 WHERE u.deleted_at IS NULL AND u.banned_at IS NULL AND ((p.active AND p.stock>0) OR p.seller_id=$1)
 AND ($2='' OR strpos(lower(p.title||' '||p.description),lower($2))>0) AND ($3='' OR p.category=$3)
 AND ($4=false OR p.seller_id=$1) AND ($5='' OR p.id::text=$5) ORDER BY p.id DESC LIMIT 100) x`, userIDFrom(r.Context()), r.URL.Query().Get("q"), r.URL.Query().Get("category"), r.URL.Query().Get("mine") == "true", r.URL.Query().Get("product"))
}
func (s *Server) marketSave(w http.ResponseWriter, r *http.Request) {
	var v struct {
		Service     bool   `json:"is_service"`
		Title       string `json:"title"`
		Description string `json:"description"`
		Category    string `json:"category"`
		Price       int64  `json:"price"`
		Stock       int    `json:"stock"`
		Active      bool   `json:"active"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	if !validText(v.Title, 1, 120) || !validText(v.Description, 0, 3000) || !validText(v.Category, 1, 60) || v.Price < 1 || v.Price > 1000000 || v.Stock < 0 || v.Stock > 100000 {
		writeError(w, 422, "validation", "Проверьте название, цену и остаток")
		return
	}
	if r.Method == "POST" {
		var id int64
		err := s.store.Pool().QueryRow(r.Context(), `INSERT INTO market_products(seller_id,title,description,category,price,stock,active,is_service) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, userIDFrom(r.Context()), v.Title, v.Description, v.Category, v.Price, v.Stock, v.Active, v.Service).Scan(&id)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		writeJSON(w, 201, map[string]any{"id": id})
		return
	}
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	tag, err := s.store.Pool().Exec(r.Context(), `UPDATE market_products SET title=$3,description=$4,category=$5,price=$6,stock=$7,active=$8 WHERE id=$1 AND seller_id=$2`, id, userIDFrom(r.Context()), v.Title, v.Description, v.Category, v.Price, v.Stock, v.Active)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 404, "not_found", "Товар недоступен")
		return
	}
	w.WriteHeader(204)
}
func (s *Server) marketCart(w http.ResponseWriter, r *http.Request) {
	uid := userIDFrom(r.Context())
	ctx := r.Context()
	if r.Method == "PUT" {
		var v struct {
			Product  int64 `json:"product_id"`
			Quantity *int  `json:"quantity"`
		}
		if !decodeJSON(w, r, &v) {
			return
		}
		if v.Product <= 0 || v.Quantity == nil || *v.Quantity < 0 || *v.Quantity > 99 {
			writeError(w, 422, "quantity", "Количество: от 0 до 99")
			return
		}
		if *v.Quantity == 0 {
			_, err := s.store.Pool().Exec(ctx, `DELETE FROM market_cart WHERE user_id=$1 AND product_id=$2`, uid, v.Product)
			if err != nil {
				s.internalError(w, r, err)
				return
			}
			w.WriteHeader(204)
			return
		}
		tag, err := s.store.Pool().Exec(ctx, `INSERT INTO market_cart(user_id,product_id,quantity) SELECT $1,p.id,$3 FROM market_products p JOIN users u ON u.id=p.seller_id
  WHERE p.id=$2 AND p.seller_id<>$1 AND p.active AND p.stock>=$3 AND u.deleted_at IS NULL AND u.banned_at IS NULL
  AND NOT EXISTS(SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=p.seller_id) OR (blocked_id=$1 AND blocker_id=p.seller_id))
  ON CONFLICT(user_id,product_id) DO UPDATE SET quantity=EXCLUDED.quantity`, uid, v.Product, *v.Quantity)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if tag.RowsAffected() == 0 {
			writeError(w, 409, "stock", "Товар недоступен или недостаточно остатка")
			return
		}
		w.WriteHeader(204)
		return
	}
	s.discoveryJSON(w, r, `SELECT jsonb_build_object('payment_mode','coins','items',COALESCE(jsonb_agg(x ORDER BY x.id),'[]')) FROM (SELECT p.id,p.title,p.price,p.stock,p.active,p.is_service,c.quantity,p.seller_id FROM market_cart c JOIN market_products p ON p.id=c.product_id WHERE c.user_id=$1) x`, uid)
}
func (s *Server) marketOrders(w http.ResponseWriter, r *http.Request) {
	s.discoveryJSON(w, r, `SELECT jsonb_build_object('items',COALESCE(jsonb_agg(x),'[]')) FROM (SELECT o.*,p.is_service,b.username AS buyer,s.username AS seller FROM market_orders o JOIN market_products p ON p.id=o.product_id JOIN users b ON b.id=o.buyer_id JOIN users s ON s.id=o.seller_id WHERE o.buyer_id=$1 OR o.seller_id=$1 ORDER BY o.id DESC LIMIT 100) x`, userIDFrom(r.Context()))
}

type checkoutLine struct {
	id, seller, price           int64
	title                       string
	qty, stock                  int
	active, sellerOK, unblocked bool
}

type expectedCheckoutItem struct {
	ID       int64  `json:"id"`
	Seller   int64  `json:"seller_id"`
	Title    string `json:"title"`
	Price    int64  `json:"price"`
	Quantity int    `json:"quantity"`
}

// Both the cart response and the locked checkout query use product ID order.
// Older clients only supplied the total. A supplied empty list never matches a purchase.
func sameMarketCart(expected []expectedCheckoutItem, locked []checkoutLine) bool {
	if expected == nil {
		return true
	}
	if len(expected) != len(locked) {
		return false
	}
	for i, actual := range locked {
		line := expected[i]
		if line.ID != actual.id || line.Seller != actual.seller || line.Title != actual.title ||
			line.Price != actual.price || line.Quantity != actual.qty {
			return false
		}
	}
	return true
}

func (s *Server) marketCheckout(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireVerified(w, r); !ok {
		return
	}
	var v struct {
		Key   string                 `json:"request_key"`
		Total int64                  `json:"expected_total"`
		Items []expectedCheckoutItem `json:"expected_items"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	if len(v.Key) < 8 || len(v.Key) > 64 || v.Total <= 0 {
		writeError(w, 422, "validation", "Проверьте итог заказа")
		return
	}
	ctx := r.Context()
	uid := userIDFrom(ctx)
	tx, err := s.store.Pool().Begin(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// A buyer lock serializes replayed checkouts; products are locked in stable order.
	var lock int64
	if err = tx.QueryRow(ctx, `SELECT id FROM users WHERE id=$1 FOR UPDATE`, uid).Scan(&lock); err != nil {
		s.internalError(w, r, err)
		return
	}
	var previousTotal *int64
	err = tx.QueryRow(ctx, `SELECT sum(unit_price * quantity)::bigint FROM market_orders
		WHERE buyer_id=$1 AND request_key=$2`, uid, v.Key).Scan(&previousTotal)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if previousTotal != nil {
		if *previousTotal != v.Total {
			writeError(w, 409, "idempotency_reuse", "Этот ключ уже использован для заказа с другой суммой.")
			return
		}
		writeJSON(w, 200, map[string]any{"replayed": true})
		return
	}
	rows, err := tx.Query(ctx, `SELECT p.id,p.seller_id,p.title,p.price,c.quantity,p.stock,p.active,u.banned_at IS NULL AND u.deleted_at IS NULL,
 NOT EXISTS(SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=p.seller_id) OR (blocked_id=$1 AND blocker_id=p.seller_id))
 FROM market_cart c JOIN market_products p ON p.id=c.product_id JOIN users u ON u.id=p.seller_id WHERE c.user_id=$1 ORDER BY p.id FOR UPDATE OF p,c`, uid)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	items := []checkoutLine{}
	var total int64
	for rows.Next() {
		var x checkoutLine
		if err = rows.Scan(&x.id, &x.seller, &x.title, &x.price, &x.qty, &x.stock, &x.active, &x.sellerOK, &x.unblocked); err != nil {
			break
		}
		// Validate persisted values too, before multiplication or stock changes.
		if x.price < 1 || x.price > 1_000_000 || x.qty < 1 || x.qty > 99 || len(items) >= 50 {
			rows.Close()
			writeError(w, 409, "cart_changed", "Корзина изменилась. Обновите её и подтвердите итог заново")
			return
		}
		items = append(items, x)
		total += x.price * int64(x.qty)
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if len(items) == 0 || len(items) > 50 || total != v.Total || !sameMarketCart(v.Items, items) {
		writeError(w, 409, "cart_changed", "Корзина изменилась. Обновите её и подтвердите итог заново")
		return
	}
	for _, x := range items {
		if !x.active || !x.sellerOK || !x.unblocked || x.seller == uid || x.stock < x.qty {
			writeError(w, 409, "stock", "Один из товаров недоступен. Обновите корзину")
			return
		}
	}
	if err = store.MarketPaymentTx(ctx, tx, uid, total, "reserve", v.Key); err != nil {
		s.moneyError(w, r, err)
		return
	}
	for _, x := range items {
		if _, err = tx.Exec(ctx, `UPDATE market_products SET stock=stock-$2 WHERE id=$1`, x.id, x.qty); err != nil {
			s.internalError(w, r, err)
			return
		}
		if _, err = tx.Exec(ctx, `INSERT INTO market_orders(buyer_id,seller_id,product_id,title,quantity,unit_price,request_key) VALUES($1,$2,$3,$4,$5,$6,$7)`, uid, x.seller, x.id, x.title, x.qty, x.price, v.Key); err != nil {
			s.internalError(w, r, err)
			return
		}
	}
	for _, x := range items {
		if _, err = tx.Exec(ctx, `DELETE FROM market_cart WHERE user_id=$1 AND product_id=$2`, uid, x.id); err != nil {
			s.internalError(w, r, err)
			return
		}
	}
	if err = tx.Commit(ctx); err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 201, map[string]any{"orders": len(items), "payment_mode": "coins"})
}
func (s *Server) marketStatus(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var v struct {
		Status   string `json:"status"`
		Tracking string `json:"tracking"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	if !validText(v.Tracking, 0, 200) {
		writeError(w, 422, "validation", "Номер отправления слишком длинный")
		return
	}
	uid := userIDFrom(r.Context())
	ctx := r.Context()
	tx, err := s.store.Pool().Begin(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var buyer, seller, product, total int64
	var qty int
	var status string
	err = tx.QueryRow(ctx, `SELECT buyer_id,seller_id,product_id,quantity,unit_price*quantity,status FROM market_orders WHERE id=$1 AND (buyer_id=$2 OR seller_id=$2) FOR UPDATE`, id, uid).Scan(&buyer, &seller, &product, &qty, &total, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "order", "Заказ не найден")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if status == v.Status {
		w.WriteHeader(204)
		return
	}
	allowed := (uid == seller && ((status == "new" && v.Status == "accepted") || (status == "accepted" && v.Status == "shipped"))) || ((status == "new" || status == "accepted") && v.Status == "cancelled") || (uid == buyer && status == "shipped" && v.Status == "completed")
	if !allowed {
		writeError(w, 409, "transition", "Это действие недоступно на текущем этапе заказа")
		return
	}
	if v.Status == "shipped" && strings.TrimSpace(v.Tracking) == "" {
		writeError(w, 422, "tracking", "Укажите номер отправления или способ передачи")
		return
	}
	if v.Status == "cancelled" {
		if _, err = tx.Exec(ctx, `UPDATE market_products SET stock=stock+$2 WHERE id=$1`, product, qty); err != nil {
			s.internalError(w, r, err)
			return
		}
	}
	if v.Status == "cancelled" {
		if err = store.MarketPaymentTx(ctx, tx, buyer, total, "refund", fmt.Sprint(id)); err != nil {
			s.moneyError(w, r, err)
			return
		}
	}
	if v.Status == "completed" {
		if err = store.MarketPaymentTx(ctx, tx, seller, total, "release", fmt.Sprint(id)); err != nil {
			s.moneyError(w, r, err)
			return
		}
	}
	// Serialize daily reward limits independently from wallet locks.
	if v.Status == "completed" {
		if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(688,$1::int)`, buyer); err != nil {
			s.internalError(w, r, err)
			return
		}
		if _, err = tx.Exec(ctx, `INSERT INTO loyalty_ledger(user_id,points,reason,source) SELECT $1,LEAST($3::bigint/100,GREATEST(0,100-COALESCE((SELECT sum(points) FROM loyalty_ledger WHERE user_id=$1 AND points>0 AND created_at>=date_trunc('day',now())),0))),'Бонус за покупку','order:'||$2::bigint::text ON CONFLICT DO NOTHING`, buyer, id, total); err != nil {
			s.internalError(w, r, err)
			return
		}
	}
	if _, err = tx.Exec(ctx, `UPDATE market_orders SET status=$2,tracking=CASE WHEN $2='shipped' THEN $3 ELSE tracking END,updated_at=now() WHERE id=$1`, id, v.Status, strings.TrimSpace(v.Tracking)); err != nil {
		s.internalError(w, r, err)
		return
	}
	if err = tx.Commit(ctx); err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(204)
}
func (s *Server) loyalty(w http.ResponseWriter, r *http.Request) {
	s.discoveryJSON(w, r, `SELECT jsonb_build_object('points',COALESCE((SELECT sum(points) FROM loyalty_ledger WHERE user_id=$1),0),'cashback_enabled',true,'cashback_percent',1,'boost_cost',50,
 'history',COALESCE((SELECT jsonb_agg(x) FROM (SELECT points,reason,created_at FROM loyalty_ledger WHERE user_id=$1 ORDER BY id DESC LIMIT 100)x),'[]'))`, userIDFrom(r.Context()))
}
func (s *Server) loyaltyRedeem(w http.ResponseWriter, r *http.Request) {
	var v struct {
		Key string `json:"request_key"`
	}
	if !decodeJSON(w, r, &v) {
		return
	}
	if len(v.Key) < 8 || len(v.Key) > 64 {
		writeError(w, 422, "key", "Некорректный запрос")
		return
	}
	ctx := r.Context()
	uid := userIDFrom(ctx)
	tx, err := s.store.Pool().Begin(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var lock int64
	if err = tx.QueryRow(ctx, `SELECT id FROM users WHERE id=$1 FOR UPDATE`, uid).Scan(&lock); err != nil {
		s.internalError(w, r, err)
		return
	}
	var points int64
	var replay bool
	if err = tx.QueryRow(ctx, `SELECT COALESCE(sum(points),0),COALESCE(bool_or(source=$2),false) FROM loyalty_ledger WHERE user_id=$1`, uid, "redeem:"+v.Key).Scan(&points, &replay); err != nil {
		s.internalError(w, r, err)
		return
	}
	if replay {
		w.WriteHeader(204)
		return
	}
	if points < 50 {
		writeError(w, 409, "points", "Недостаточно баллов")
		return
	}
	tag, err := tx.Exec(ctx, `UPDATE dating_profiles SET boosted_until=now()+interval '30 minutes' WHERE user_id=$1 AND visible AND (boosted_until IS NULL OR boosted_until<=now())`, uid)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, 409, "profile", "Нужна опубликованная анкета без активного продвижения")
		return
	}
	if _, err = tx.Exec(ctx, `INSERT INTO loyalty_ledger(user_id,points,reason,source) VALUES($1,-50,'Продвижение анкеты на 30 минут',$2)`, uid, "redeem:"+v.Key); err != nil {
		s.internalError(w, r, err)
		return
	}
	if err = tx.Commit(ctx); err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(204)
}
