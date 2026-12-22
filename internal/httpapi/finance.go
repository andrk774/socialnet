package httpapi

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/xml"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// financeEvent records only bounded states, never provider response bodies or receipt addresses.
// Deliver an in-app alert once per order and issue to active finance staff.
func (s *Server) financeEvent(ctx context.Context, id, kind, status string) {
	switch status {
	case "pending", "succeeded", "canceled", "error", "unavailable", "mismatch", "submitting":
	default:
		return
	}
	alert := status == "error" || status == "unavailable" || status == "mismatch" || status == "canceled" && kind != "payment"
	_, err := s.store.Pool().Exec(ctx, `WITH logged AS (
 INSERT INTO finance_events(payment_id,kind,status) VALUES($1,$2,$3)
 ON CONFLICT DO NOTHING RETURNING payment_id)
 INSERT INTO notifications(user_id,type,actor_id,body)
 SELECT u.id,'admin_service',sys.id,$4 FROM logged l CROSS JOIN staff_access a
 JOIN users u ON u.id=a.user_id CROSS JOIN users sys
 WHERE $5 AND sys.system_identity='service' AND u.deleted_at IS NULL AND u.banned_at IS NULL
 AND 'finance.manage'=ANY(a.permissions)
 AND NOT EXISTS(SELECT FROM notification_settings ns WHERE ns.user_id=u.id AND 'admin_service'=ANY(ns.muted_types))`,
		id, kind, status, "Финансы · Проверьте заказ "+id+" в разделе «Финансы». "+map[string]string{"receipt": "Ошибка чека.", "payment": "Ошибка платежа.", "refund": "Ошибка возврата."}[kind], alert)
	if err != nil {
		s.log.Warn("finance event", "err", err)
	}
}

type financeOrder struct {
	ID          string    `json:"id"`
	ProviderID  string    `json:"provider_id"`
	UserID      int64     `json:"user_id"`
	Username    string    `json:"username"`
	Amount      int64     `json:"amount_kopecks"`
	Refunded    int64     `json:"refunded_kopecks"`
	Coins       int64     `json:"coins"`
	Status      string    `json:"status"`
	Created     time.Time `json:"created_at"`
	Receipt     string    `json:"receipt"`
	RefundState string    `json:"refund_state"`
}
type financePoint struct {
	Period  string `json:"period"`
	Gross   int64  `json:"gross"`
	Refunds int64  `json:"refunds"`
	Count   int64  `json:"count"`
}
type financeObservation struct {
	PaymentID string    `json:"payment_id"`
	Kind      string    `json:"kind"`
	Status    string    `json:"status"`
	Observed  time.Time `json:"observed_at"`
}
type financeReport struct {
	Orders    []financeOrder       `json:"orders"`
	Total     int                  `json:"total"`
	Series    []financePoint       `json:"series"`
	Events    []financeObservation `json:"events"`
	CanRefund bool                 `json:"can_refund"`
}

var financeTZ = time.FixedZone("MSK", 3*60*60)

func financePeriods(now time.Time, days string) (time.Time, string, []financePoint) {
	now = now.In(financeTZ)
	start := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, financeTZ)
	step := func(t time.Time) time.Time { return t.AddDate(0, 0, 1) }
	format := "2006-01-02"
	switch days {
	case "1":
		start = start.Add(time.Duration(now.Hour()-23) * time.Hour)
		step = func(t time.Time) time.Time { return t.Add(time.Hour) }
		format = "2006-01-02 15:04"
	case "7":
		start = start.AddDate(0, 0, -6)
	case "", "30":
		start = start.AddDate(0, 0, -29)
	case "365":
		start = time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, financeTZ).AddDate(0, -11, 0)
		step = func(t time.Time) time.Time { return t.AddDate(0, 1, 0) }
		format = "2006-01"
	default:
		return time.Time{}, "", nil
	}
	var series []financePoint
	for t := start; !t.After(now); t = step(t) {
		series = append(series, financePoint{Period: t.Format(format)})
	}
	return start, map[string]string{"1": "YYYY-MM-DD HH24:00", "365": "YYYY-MM", "": "YYYY-MM-DD", "7": "YYYY-MM-DD", "30": "YYYY-MM-DD"}[days], series
}

func (s *Server) handleFinance(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	ctx := r.Context()
	q := r.URL.Query()
	start, format, series := financePeriods(time.Now(), q.Get("days"))
	page, _ := strconv.Atoi(q.Get("page"))
	if q.Get("page") == "" {
		page = 1
	}
	status := q.Get("status")
	term := strings.TrimPrefix(strings.TrimSpace(q.Get("q")), "@")
	export := q.Get("export") == "xlsx"
	if series == nil || page < 1 || page > 1000000 || utf8.RuneCountInString(term) > 100 || strings.ContainsRune(term, 0) {
		writeError(w, 422, "filters", "Проверьте период и параметры поиска.")
		return
	}
	switch status {
	case "", "succeeded", "partially_refunded", "refunded", "pending", "created", "canceled", "error":
	default:
		writeError(w, 422, "status", "Неизвестный статус.")
		return
	}
	c, err := s.checkoutConfig(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	report := financeReport{Orders: []financeOrder{}, Events: []financeObservation{}, Series: series, CanRefund: viewerFrom(ctx).Can("system.manage") && c.Source == "admin" && !c.IsTest && c.Active && c.Receipts}
	tx, err := s.store.Pool().Begin(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err = tx.Exec(ctx, "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY"); err != nil {
		s.internalError(w, r, err)
		return
	}
	const filter = ` FROM payments p JOIN users u ON u.id=p.user_id
 WHERE p.created_at >= $1 AND ($2='' OR p.status=$2)
 AND ($3='' OR strpos(lower(u.username::text),lower($3))>0 OR strpos(p.id::text,lower($3))>0
 OR p.user_id::text=$3 OR strpos(lower(p.provider_payment_id),lower($3))>0)`
	if err = tx.QueryRow(ctx, "SELECT count(*)"+filter, start, status, term).Scan(&report.Total); err != nil {
		s.internalError(w, r, err)
		return
	}
	limit, offset := 25, (page-1)*25
	if export {
		if report.Total > 5000 {
			writeError(w, 422, "report_size", "В отчёте больше 5000 заказов. Сузьте поиск.")
			return
		}
		limit, offset = 5000, 0
	}
	rows, err := tx.Query(ctx, `SELECT p.id::text,COALESCE(p.provider_payment_id,''),p.user_id,u.username::text,p.amount_kopecks,p.refunded_kopecks,p.coins,p.status,p.created_at,
 COALESCE((SELECT status FROM finance_events WHERE payment_id=p.id AND kind='receipt' ORDER BY observed_at DESC LIMIT 1),''),
 COALESCE((SELECT state FROM finance_refunds WHERE payment_id=p.id ORDER BY created_at DESC LIMIT 1),'')`+filter+` ORDER BY p.created_at DESC,p.id DESC LIMIT $4 OFFSET $5`, start, status, term, limit, offset)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	for rows.Next() {
		var o financeOrder
		if err = rows.Scan(&o.ID, &o.ProviderID, &o.UserID, &o.Username, &o.Amount, &o.Refunded, &o.Coins, &o.Status, &o.Created, &o.Receipt, &o.RefundState); err != nil {
			rows.Close()
			s.internalError(w, r, err)
			return
		}
		report.Orders = append(report.Orders, o)
	}
	if err = rows.Err(); err != nil {
		s.internalError(w, r, err)
		return
	}
	// Count cash flow on the day of actual credit or refund, including refunds for older orders.
	rows, err = tx.Query(ctx, `SELECT to_char(t AT TIME ZONE 'Europe/Moscow',$2),sum(gross)::bigint,sum(refunds)::bigint,sum(n)::bigint FROM (
 SELECT w.created_at AS t,p.amount_kopecks AS gross,0::bigint AS refunds,1 AS n
 FROM payments p JOIN wallet_transactions w ON w.id=p.transaction_id WHERE w.created_at >= $1
 UNION ALL SELECT created_at,0,amount_kopecks,0 FROM payment_refunds WHERE created_at >= $1) movements GROUP BY 1`, start, format)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	for rows.Next() {
		var point financePoint
		if err = rows.Scan(&point.Period, &point.Gross, &point.Refunds, &point.Count); err != nil {
			rows.Close()
			s.internalError(w, r, err)
			return
		}
		for i, v := range report.Series {
			if v.Period == point.Period {
				report.Series[i] = point
				break
			}
		}
	}
	if err = rows.Err(); err != nil {
		s.internalError(w, r, err)
		return
	}
	rows, err = tx.Query(ctx, `SELECT payment_id::text,kind,status,observed_at FROM finance_events WHERE observed_at>=$1 ORDER BY observed_at DESC LIMIT 100`, start)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	for rows.Next() {
		var f financeObservation
		if err = rows.Scan(&f.PaymentID, &f.Kind, &f.Status, &f.Observed); err != nil {
			rows.Close()
			s.internalError(w, r, err)
			return
		}
		report.Events = append(report.Events, f)
	}
	if err = rows.Err(); err != nil {
		s.internalError(w, r, err)
		return
	}
	if err = tx.Commit(ctx); err != nil {
		s.internalError(w, r, err)
		return
	}
	if !export {
		writeJSON(w, 200, report)
		return
	}
	data, err := financeWorkbook(report)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]string{"xlsx": base64.StdEncoding.EncodeToString(data)})
}

// Minimal OOXML. All user-controlled values are explicit inline strings, never formulas.
func financeWorkbook(r financeReport) ([]byte, error) {
	var raw bytes.Buffer
	z := zip.NewWriter(&raw)
	const schema = "http://schemas.openxmlformats.org/"
	const sheet = schema + "spreadsheetml/2006/main"
	const relation = schema + "officeDocument/2006/relationships"
	const pkg = schema + "package/2006/relationships"
	const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml."
	names := []string{"Поступления МСК", "Заказы", "Последние события"}
	tables := [][][]any{
		{{"Период", "Оплат", "Получено, ₽", "Возвраты, ₽", "Итого, ₽"}},
		{{"Заказ", "Платёж ЮKassa", "Пользователь", "Дата МСК", "Монеты", "К оплате, ₽", "Возвращено, ₽", "Статус", "Чек", "Возврат"}},
		{{"Заказ", "Событие", "Состояние", "Время МСК"}}}
	rub := func(v int64) float64 { return float64(v) / 100 }
	stamp := func(t time.Time) string { return t.In(financeTZ).Format("02.01.2006 15:04") }
	for _, p := range r.Series {
		tables[0] = append(tables[0], []any{p.Period, p.Count, rub(p.Gross), rub(p.Refunds), rub(p.Gross - p.Refunds)})
	}
	for _, o := range r.Orders {
		tables[1] = append(tables[1], []any{o.ID, o.ProviderID, o.Username, stamp(o.Created), o.Coins, rub(o.Amount), rub(o.Refunded), o.Status, o.Receipt, o.RefundState})
	}
	for _, e := range r.Events {
		tables[2] = append(tables[2], []any{e.PaymentID, e.Kind, e.Status, stamp(e.Observed)})
	}
	parts := map[string]string{"_rels/.rels": `<Relationships xmlns="` + pkg + `"><Relationship Id="rId1" Type="` + relation + `/officeDocument" Target="xl/workbook.xml"/></Relationships>`}
	types := `<Types xmlns="` + schema + `package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="` + mime + `sheet.main+xml"/>`
	rels := `<Relationships xmlns="` + pkg + `">`
	book := `<workbook xmlns="` + sheet + `" xmlns:r="` + relation + `"><sheets>`
	for i, title := range names {
		idx := strconv.Itoa(i + 1)
		part := "worksheets/sheet" + idx + ".xml"
		types += `<Override PartName="/xl/` + part + `" ContentType="` + mime + `worksheet+xml"/>`
		rels += `<Relationship Id="rId` + idx + `" Type="` + relation + `/worksheet" Target="` + part + `"/>`
		book += `<sheet name="` + title + `" sheetId="` + idx + `" r:id="rId` + idx + `"/>`
		var b bytes.Buffer
		b.WriteString(`<worksheet xmlns="` + sheet + `"><cols><col min="1" max="1" width="39" customWidth="1"/><col min="2" max="10" width="23" customWidth="1"/></cols><sheetData>`)
		for _, line := range tables[i] {
			b.WriteString("<row>")
			for _, value := range line {
				if str, ok := value.(string); ok {
					b.WriteString(`<c t="inlineStr"><is><t>`)
					_ = xml.EscapeText(&b, []byte(str))
					b.WriteString("</t></is></c>")
				} else {
					fmt.Fprintf(&b, "<c><v>%v</v></c>", value)
				}
			}
			b.WriteString("</row>")
		}
		parts["xl/"+part] = b.String() + "</sheetData></worksheet>"
	}
	parts["[Content_Types].xml"] = types + "</Types>"
	parts["xl/workbook.xml"] = book + "</sheets></workbook>"
	parts["xl/_rels/workbook.xml.rels"] = rels + "</Relationships>"
	for k, v := range parts {
		f, err := z.Create(k)
		if err != nil {
			return nil, err
		}
		if _, err = f.Write([]byte(v)); err != nil {
			return nil, err
		}
	}
	if err := z.Close(); err != nil {
		return nil, err
	}
	return raw.Bytes(), nil
}
