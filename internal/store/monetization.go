package store

import (
	"context"
	"encoding/json"
)

// Payments are grouped by order creation, not settlement date. Refunds are
// deducted as known now, so historical order cohorts can be restated.
func (s *Store) Monetization(ctx context.Context, days int, whale int64) (json.RawMessage, error) {
	var result json.RawMessage
	err := s.pool.QueryRow(ctx, `
 WITH people AS (SELECT id, created_at FROM users WHERE bot_community_id IS NULL),
 paid AS (SELECT p.* FROM payments p JOIN people u ON u.id=p.user_id
   WHERE currency='RUB' AND status IN ('succeeded','refunded','partially_refunded')),
 recent AS (SELECT * FROM paid WHERE created_at >= now()-make_interval(days=>$1)),
 active AS (SELECT e.user_id FROM product_events e JOIN people u ON u.id=e.user_id
   WHERE bucket >= now()-make_interval(days=>$1) UNION SELECT user_id FROM recent),
 totals AS (SELECT u.id,u.created_at,count(p.id) AS purchases,
   coalesce(sum(p.amount_kopecks-p.refunded_kopecks),0) AS revenue,
   count(p.id) FILTER(WHERE p.created_at>=now()-make_interval(days=>$1)) AS recent_purchases
   FROM people u LEFT JOIN paid p ON p.user_id=u.id GROUP BY u.id,u.created_at),
 cohort AS (SELECT * FROM totals WHERE created_at>=now()-make_interval(days=>$1)),
 segmented AS (SELECT CASE WHEN revenue >= $2 THEN 'whales'
   WHEN recent_purchases>0 THEN 'paying'
   WHEN created_at>=now()-interval '7 days' THEN 'new'
   WHEN id IN (SELECT user_id FROM active) AND NOT EXISTS
     (SELECT 1 FROM product_events e WHERE e.user_id=totals.id
      AND e.bucket>=now()-make_interval(days=>$1*2) AND e.bucket<now()-make_interval(days=>$1))
     AND EXISTS (SELECT 1 FROM product_events e WHERE e.user_id=totals.id AND e.bucket<now()-make_interval(days=>$1*2)) THEN 'returning'
   WHEN id IN (SELECT user_id FROM active) THEN 'active_free' ELSE 'inactive' END AS segment FROM totals)
 SELECT jsonb_build_object(
 'days',$1,'generated_at',now(),'users',(SELECT count(*) FROM people),
 'active',(SELECT count(*) FROM active),'payers',(SELECT count(DISTINCT user_id) FROM recent),
 'orders',(SELECT count(*) FROM recent),'gross',(SELECT coalesce(sum(amount_kopecks),0) FROM recent),
 'refunds',(SELECT coalesce(sum(refunded_kopecks),0) FROM recent),
 'net',(SELECT coalesce(sum(amount_kopecks-refunded_kopecks),0) FROM recent),
 'lifetime_net',(SELECT coalesce(sum(revenue),0) FROM totals),
 'repeat_payers',(SELECT count(*) FROM (SELECT user_id FROM recent GROUP BY user_id HAVING count(*)>1) r),
 'attempts',(SELECT count(*) FROM payments p JOIN people u ON u.id=p.user_id WHERE currency='RUB' AND p.created_at>=now()-make_interval(days=>$1)),
 'errors',(SELECT count(*) FROM payments p JOIN people u ON u.id=p.user_id WHERE currency='RUB' AND status='error' AND p.created_at>=now()-make_interval(days=>$1)),
 'canceled',(SELECT count(*) FROM payments p JOIN people u ON u.id=p.user_id WHERE currency='RUB' AND status='canceled' AND p.created_at>=now()-make_interval(days=>$1)),
 'registered',(SELECT count(*) FROM cohort),
 'first_paid',(SELECT count(*) FROM cohort WHERE purchases>0),
 'repeat_paid',(SELECT count(*) FROM cohort WHERE purchases>1),
 'segments',(SELECT coalesce(jsonb_object_agg(segment,n),'{}') FROM (SELECT segment,count(*) n FROM segmented GROUP BY segment) x),
 'events',(SELECT coalesce(jsonb_object_agg(event,n),'{}') FROM (SELECT event,count(DISTINCT e.user_id) n FROM product_events e JOIN people u ON u.id=e.user_id WHERE bucket>=now()-make_interval(days=>$1) GROUP BY event) x),
 'tracking_since',(SELECT min(bucket) FROM product_events),
 'daily',(SELECT coalesce(jsonb_agg(x ORDER BY day),'[]') FROM (
   SELECT to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD') AS day, count(*) AS orders,
   sum(amount_kopecks-refunded_kopecks) net FROM recent GROUP BY 1) x),
 'cohorts',(SELECT coalesce(jsonb_agg(x ORDER BY month DESC),'[]') FROM (
   SELECT to_char(u.created_at AT TIME ZONE 'UTC','YYYY-MM') AS month,count(*) AS users,
   count(*) FILTER(WHERE u.created_at<=now()-interval '30 days') mature,
   count(*) FILTER(WHERE u.created_at<=now()-interval '30 days' AND EXISTS(SELECT 1 FROM paid p WHERE p.user_id=u.id AND p.created_at>=u.created_at AND p.created_at<u.created_at+interval '30 days')) payers30,
   coalesce(sum((SELECT sum(p.amount_kopecks-p.refunded_kopecks) FROM paid p WHERE p.user_id=u.id AND p.created_at>=u.created_at AND p.created_at<u.created_at+interval '30 days')) FILTER(WHERE u.created_at<=now()-interval '30 days'),0) net30
   FROM people u WHERE u.created_at>=date_trunc('month',now())-interval '11 months' GROUP BY 1) x)
 )`, days, whale).Scan(&result)
	return result, err
}
