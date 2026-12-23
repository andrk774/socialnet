package httpapi

import (
	"context"
	"errors"
	"net/http"
	"net/mail"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"socialnet/internal/legal"
	"socialnet/internal/store"
	"socialnet/internal/yookassa"
)

type checkoutSettings struct {
	Version         int           `json:"version"`
	ShopID          string        `json:"shop_id"`
	KeySet          bool          `json:"key_set"`
	VAT             int           `json:"vat_code"`
	Tax             int           `json:"tax_system_code"`
	Confirmed       bool          `json:"webhook_confirmed"`
	IsTest          bool          `json:"is_test"`
	Active          bool          `json:"shop_active"`
	Receipts        bool          `json:"receipts_enabled"`
	ReceiptProvider string        `json:"receipt_provider"`
	VerifiedAt      *time.Time    `json:"verified_at"`
	Enabled         bool          `json:"enabled"`
	LastEvent       string        `json:"last_event"`
	LastEventAt     *time.Time    `json:"last_event_at"`
	LastReceipt     string        `json:"last_receipt"`
	LastReceiptAt   *time.Time    `json:"last_receipt_at"`
	Source          string        `json:"source"`
	WebhookURL      string        `json:"webhook_url"`
	Operator        operatorInput `json:"operator"`
	OperatorReady   bool          `json:"operator_ready"`
	INNMismatch     bool          `json:"inn_mismatch"`
	keyEnc          []byte
	shopINN         string
}

type operatorInput struct {
	Name     string `json:"name"`
	INN      string `json:"inn"`
	Address  string `json:"address"`
	Email    string `json:"email"`
	Revision int    `json:"revision"`
}

func (s *Server) checkoutConfig(ctx context.Context) (checkoutSettings, error) {
	var c checkoutSettings
	err := s.store.Pool().QueryRow(ctx, `SELECT version,shop_id,key_enc,vat_code,tax_system_code,webhook_confirmed,is_test,shop_active,shop_inn,receipts_enabled,receipt_provider,verified_at,enabled,last_event,last_event_at,last_receipt,last_receipt_at FROM checkout_settings WHERE id`).Scan(
		&c.Version, &c.ShopID, &c.keyEnc, &c.VAT, &c.Tax, &c.Confirmed, &c.IsTest, &c.Active, &c.shopINN, &c.Receipts, &c.ReceiptProvider, &c.VerifiedAt, &c.Enabled, &c.LastEvent, &c.LastEventAt, &c.LastReceipt, &c.LastReceiptAt)
	if errors.Is(err, pgx.ErrNoRows) {
		c.Source = "empty"
		c.VAT = max(1, s.cfg.YooKassaVATCode)
		if s.yookassa != nil {
			c.Source = "environment"
			c.ShopID = s.yookassa.ShopID
			c.KeySet = true
			c.Enabled = true
		}
		return c, nil
	}
	c.Source = "admin"
	c.KeySet = len(c.keyEnc) > 0
	return c, err
}

func (s *Server) checkoutSecret(c checkoutSettings) (string, error) {
	if c.Source == "environment" {
		return s.yookassa.SecretKey, nil
	}
	raw, err := s.box.Open(c.keyEnc)
	if err != nil {
		return "", err
	}
	key, ok := strings.CutPrefix(string(raw), "yookassa:"+c.ShopID+":")
	if !ok || key == "" {
		return "", errors.New("invalid checkout key binding")
	}
	return key, nil
}

func (s *Server) merchantClient(id, key string) *yookassa.Client {
	base := s.cfg.YooKassaAPIURL
	if base == "" {
		base = "https://api.yookassa.ru/v3"
	}
	return yookassa.New(base, id, key)
}

type merchant struct {
	client            *yookassa.Client
	vat, tax, version int
	managed           bool
}

// A pause stops new purchases only. Keep the credentials for callbacks and refunds.
func (s *Server) merchantFor(w http.ResponseWriter, r *http.Request, purchase bool) (merchant, bool) {
	c, err := s.checkoutConfig(r.Context())
	if err != nil {
		s.internalError(w, r, err)
		return merchant{}, false
	}
	if !c.KeySet || purchase && !c.Enabled {
		if r.URL.Path == "/api/v1/payments/yookassa" {
			writeError(w, 404, "not_found", "not found")
		} else {
			writeError(w, 503, "payments_disabled", "Покупки временно недоступны")
		}
		return merchant{}, false
	}
	m := merchant{client: s.yookassa, vat: c.VAT, tax: c.Tax, version: c.Version, managed: c.Source == "admin"}
	if m.managed {
		key, err := s.checkoutSecret(c)
		if err != nil {
			s.internalError(w, r, err)
			return merchant{}, false
		}
		m.client = s.merchantClient(c.ShopID, key)
	}
	return m, true
}

func (s *Server) handleCheckoutSettings(w http.ResponseWriter, r *http.Request) {
	c, err := s.checkoutConfig(r.Context())
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	e, ok := s.editionFor(w, r)
	if !ok {
		return
	}
	o := e.op
	if o.INN == "0000000000" {
		o.Name, o.INN, o.Address = "", "", ""
	}
	c.Operator = operatorInput{o.Name, o.INN, o.Address, o.Email, e.rev}
	c.OperatorReady = validOperator(o)
	c.INNMismatch = c.shopINN != "" && o.INN != "" && c.shopINN != o.INN
	c.WebhookURL = strings.TrimRight(s.cfg.AppURL, "/") + "/api/v1/payments/yookassa"
	writeJSON(w, 200, c)
}

var shopNumber = regexp.MustCompile(`^[1-9][0-9]{0,31}$`)

func (s *Server) handleSaveCheckout(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Version   int    `json:"version"`
		ShopID    string `json:"shop_id"`
		Key       string `json:"secret_key"`
		VAT       int    `json:"vat_code"`
		Tax       int    `json:"tax_system_code"`
		Confirmed bool   `json:"webhook_confirmed"`
		Enabled   bool   `json:"enabled"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	in.ShopID = strings.TrimSpace(in.ShopID)
	in.Key = strings.TrimSpace(in.Key)
	if !shopNumber.MatchString(in.ShopID) || len(in.Key) > 512 || strings.IndexFunc(in.Key, func(ch rune) bool { return ch < 33 || ch > 126 }) >= 0 {
		writeError(w, 422, "invalid_shop", "Проверьте Shop ID и секретный ключ.")
		return
	}
	if in.VAT < 1 || in.VAT > 12 || in.Tax < 0 || in.Tax > 6 {
		writeError(w, 422, "invalid_receipt", "Проверьте НДС и систему налогообложения.")
		return
	}
	ctx := r.Context()
	old, err := s.checkoutConfig(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if old.Version != in.Version {
		checkoutConflict(w)
		return
	}
	if in.ShopID != old.ShopID && old.Enabled {
		writeError(w, 409, "pause_required", "Сначала приостановите продажи.")
		return
	}
	if in.Key == "" {
		if old.ShopID != in.ShopID || !old.KeySet {
			writeError(w, 422, "key_required", "Для этого магазина нужен секретный ключ.")
			return
		}
		in.Key, err = s.checkoutSecret(old)
		if err != nil {
			writeError(w, 422, "key_required", "Введите секретный ключ заново.")
			return
		}
	}
	// Never send a key to a URL supplied by the browser. Verify before replacing the stored credentials.
	check, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	shop, err := s.merchantClient(in.ShopID, in.Key).Shop(check)
	if err != nil {
		var provider *yookassa.APIError
		if errors.As(err, &provider) && (provider.Status == 401 || provider.Status == 403) {
			writeError(w, 422, "invalid_shop", "ЮKassa отклонила данные. Проверьте Shop ID и ключ этого магазина.")
		} else {
			writeError(w, 502, "shop_unavailable", "ЮKassa не подтвердила магазин. Настройки не изменены. Повторите проверку позже.")
		}
		return
	}
	active := shop.Status == "enabled"
	if in.Enabled && (*shop.Test || !active || !shop.Fiscalization.Enabled || !in.Confirmed || !strings.HasPrefix(s.cfg.AppURL, "https://")) {
		writeError(w, 422, "shop_not_ready", "Для продаж нужны действующий боевой магазин, чеки, HTTPS и настроенные уведомления.")
		return
	}
	if in.Enabled && !old.Enabled && (old.VerifiedAt == nil || in.ShopID != old.ShopID || !old.Confirmed || !old.Active || !old.Receipts || old.IsTest) {
		writeError(w, 422, "verify_first", "Сначала проверьте и сохраните настройки боевого магазина.")
		return
	}
	keyEnc, err := s.box.Seal([]byte("yookassa:" + in.ShopID + ":" + in.Key))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	tx, err := s.lockCheckout(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var version int
	var hasOrders bool
	if err = tx.QueryRow(ctx, `SELECT COALESCE((SELECT version FROM checkout_settings WHERE id),0),EXISTS(SELECT FROM payments)`).Scan(&version, &hasOrders); err != nil {
		s.internalError(w, r, err)
		return
	}
	if version != old.Version {
		checkoutConflict(w)
		return
	}
	if hasOrders && old.ShopID != in.ShopID {
		writeError(w, 409, "shop_locked", "Есть заказы прежнего магазина. Для обработки возвратов сохраните его Shop ID.")
		return
	}
	if in.Enabled {
		op, _, err := s.operatorInTx(ctx, tx)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if !validOperator(op) || shop.INN != "" && shop.INN != op.INN {
			writeError(w, 422, "operator_required", "Опубликуйте реквизиты оператора и проверьте совпадение ИНН с магазином.")
			return
		}
	}
	_, err = tx.Exec(ctx, `INSERT INTO checkout_settings AS old
 (shop_id,key_enc,vat_code,tax_system_code,webhook_confirmed,is_test,shop_active,shop_inn,receipts_enabled,receipt_provider,verified_at,enabled)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now(),$11)
 ON CONFLICT(id) DO UPDATE SET version=old.version+1,shop_id=$1,key_enc=$2,vat_code=$3,tax_system_code=$4,
 webhook_confirmed=$5,is_test=$6,shop_active=$7,shop_inn=$8,receipts_enabled=$9,receipt_provider=$10,verified_at=now(),enabled=$11`,
		in.ShopID, keyEnc, in.VAT, in.Tax, in.Confirmed, *shop.Test, active, shop.INN, shop.Fiscalization.Enabled, shop.Fiscalization.Provider, in.Enabled)
	if err == nil {
		err = tx.Commit(ctx)
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	s.handleCheckoutSettings(w, r)
}

func (s *Server) handlePauseCheckout(w http.ResponseWriter, r *http.Request) {
	// This must remain available even if the provider is down or the key has expired.
	ctx := r.Context()
	tx, err := s.lockCheckout(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	cmd, err := tx.Exec(ctx, `UPDATE checkout_settings SET enabled=false,version=version+1 WHERE id`)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if err := tx.Commit(ctx); err != nil {
		s.internalError(w, r, err)
		return
	}
	if cmd.RowsAffected() == 0 {
		writeError(w, 409, "no_shop", "Сначала сохраните настройки магазина в панели.")
		return
	}
	s.handleCheckoutSettings(w, r)
}

func checkoutConflict(w http.ResponseWriter) {
	writeError(w, 409, "settings_changed", "Настройки уже изменены. Обновите страницу.")
}

func (s *Server) lockCheckout(ctx context.Context) (pgx.Tx, error) {
	tx, err := s.store.Pool().Begin(ctx)
	if err != nil {
		return nil, err
	}
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, store.CheckoutLock); err != nil {
		_ = tx.Rollback(ctx)
		return nil, err
	}
	return tx, nil
}

func (s *Server) operatorInTx(ctx context.Context, tx pgx.Tx) (legal.Operator, int, error) {
	o := s.legalOperator()
	var n int
	err := tx.QueryRow(ctx, `SELECT name,inn,address,email,revision FROM legal_operators ORDER BY revision DESC LIMIT 1`).Scan(&o.Name, &o.INN, &o.Address, &o.Email, &n)
	if errors.Is(err, pgx.ErrNoRows) {
		err = nil
	}
	return o, n, err
}

func validINN(v string) bool {
	if len(v) != 10 && len(v) != 12 || strings.Trim(v, "0") == "" {
		return false
	}
	for _, c := range v {
		if c < '0' || c > '9' {
			return false
		}
	}
	check := func(weights ...int) bool {
		sum := 0
		for i, w := range weights {
			sum += int(v[i]-'0') * w
		}
		return sum%11%10 == int(v[len(weights)]-'0')
	}
	if len(v) == 10 {
		return check(2, 4, 10, 3, 5, 9, 4, 6, 8)
	}
	return check(7, 2, 4, 10, 3, 5, 9, 4, 6, 8) && check(3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8)
}
func validOperator(o legal.Operator) bool {
	valid := func(v string, minLen, maxLen int) bool {
		n := utf8.RuneCountInString(strings.TrimSpace(v))
		return n >= minLen && n <= maxLen && strings.IndexFunc(v, unicode.IsControl) < 0
	}
	addr, err := mail.ParseAddress(o.Email)
	return validINN(o.INN) && valid(o.Name, 3, 240) && valid(o.Address, 6, 500) && valid(o.Email, 5, 254) && err == nil && addr.Address == o.Email
}

func (s *Server) handlePublishOperator(w http.ResponseWriter, r *http.Request) {
	var in struct {
		operatorInput
		Publish bool `json:"publish"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	o := legal.Operator{Name: strings.TrimSpace(in.Name), INN: strings.TrimSpace(in.INN), Address: strings.TrimSpace(in.Address), Email: strings.TrimSpace(in.Email), SiteURL: s.cfg.AppURL}
	if !in.Publish || !validOperator(o) {
		writeError(w, 422, "invalid_operator", "Проверьте название, контрольные цифры ИНН, адрес и почту. Подтвердите публикацию.")
		return
	}
	ctx := r.Context()
	tx, err := s.lockCheckout(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	old, n, err := s.operatorInTx(ctx, tx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if in.Revision != legal.Revision+n {
		checkoutConflict(w)
		return
	}
	if old == o {
		writeError(w, 409, "same_operator", "Эти реквизиты уже опубликованы.")
		return
	}
	var enabled bool
	if err = tx.QueryRow(ctx, `SELECT COALESCE((SELECT enabled FROM checkout_settings WHERE id),$1)`, s.yookassa != nil).Scan(&enabled); err != nil {
		s.internalError(w, r, err)
		return
	}
	if enabled {
		writeError(w, 409, "pause_required", "Приостановите продажи перед изменением оператора.")
		return
	}
	_, err = tx.Exec(ctx, `INSERT INTO legal_operators(revision,name,inn,address,email) VALUES($1,$2,$3,$4,$5)`, n+1, o.Name, o.INN, o.Address, o.Email)
	if err == nil {
		err = tx.Commit(ctx)
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
