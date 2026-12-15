package store

import (
	"context"
	"encoding/json"
	"time"
)

// Private dates and gender only contribute to opted-in aggregate groups.
// Account cards never include a private date or private profile information.
const audiencePeople = `
, clock AS (SELECT (now() AT TIME ZONE 'UTC')::date AS today),
people AS (
 SELECT u.id,(u.created_at AT TIME ZONE 'UTC')::date AS joined, u.last_seen_at,
  (opt.user_id IS NOT NULL) AS participates,
  20*((trim(u.first_name)<>'')::int+(trim(u.last_name)<>'')::int+(u.avatar_media_id IS NOT NULL)::int+
      (trim(u.about)<>'')::int+(trim(u.city)<>'')::int) AS completeness,
  CASE WHEN p.fields->>'gender' IN ('Мужской','Женский') THEN p.fields->>'gender' END AS gender,
  nullif(left(trim(c.fields->>'country'),60),'') AS country,
  nullif(left(trim(c.fields->>'region'),60),'') AS region,
  nullif(left(trim(coalesce(nullif(c.fields->>'city',''),CASE WHEN u.profile_visibility='everyone' THEN u.city END)),60),'') AS city,
  coalesce(CASE WHEN pref.use_private AND opt.user_id IS NOT NULL THEN u.birthday END,
   CASE WHEN p.fields->>'birth_date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    AND pg_input_is_valid(p.fields->>'birth_date','date') THEN (p.fields->>'birth_date')::date END) AS born
 FROM users u CROSS JOIN preference pref
 LEFT JOIN audience_choices opt ON opt.user_id=u.id
 LEFT JOIN user_profile_sections p ON p.user_id=u.id AND p.section='profile' AND
   ((pref.use_private AND opt.user_id IS NOT NULL) OR (NOT pref.use_private AND u.profile_visibility='everyone' AND p.visibility='everyone'))
 LEFT JOIN user_profile_sections c ON c.user_id=u.id AND c.section='contacts' AND u.profile_visibility='everyone' AND c.visibility='everyone'
 WHERE u.bot_community_id IS NULL AND u.system_identity IS NULL AND u.deleted_at IS NULL
), aged AS (
 SELECT people.*,today,CASE WHEN born<=today AND born>today-interval '121 years' THEN extract(year FROM age(today,born))::int END AS years
 FROM people CROSS JOIN clock
), humans AS (
 SELECT aged.*,CASE WHEN years IS NULL THEN NULL WHEN years<18 THEN 'До 18' WHEN years<25 THEN '18–24' WHEN years<35 THEN '25–34'
 WHEN years<45 THEN '35–44' WHEN years<55 THEN '45–54' WHEN years<65 THEN '55–64' ELSE '65+' END AS band FROM aged
)`

// One series per UTC date. A cohort is eligible only after the entire return day
// has elapsed and the signup day had a recorded session.
func (s *Store) Audience(ctx context.Context, days int) (json.RawMessage, error) {
	var raw json.RawMessage
	err := s.pool.QueryRow(ctx, `WITH preference AS (SELECT true AS use_private)`+audiencePeople+`,
 calendar AS (SELECT today-i AS d FROM clock, generate_series(0,$1::int-1) i),
 visits AS (
 SELECT DISTINCT e.user_id AS id,(bucket AT TIME ZONE 'UTC')::date AS d
 FROM product_events e JOIN humans p ON p.id=e.user_id
 WHERE event='session' AND bucket>=((today-greatest($1::int+30,2*$1::int-1))::timestamp AT TIME ZONE 'UTC')
 ), samples AS (
 SELECT a.* FROM audience_minutes a JOIN humans p ON p.id=a.user_id
 WHERE bucket>=((today-($1::int-1))::timestamp AT TIME ZONE 'UTC')
 ), accounts AS (
 SELECT (created_at AT TIME ZONE 'UTC')::date AS joined,(deleted_at AT TIME ZONE 'UTC')::date AS departed
 FROM users WHERE bot_community_id IS NULL AND system_identity IS NULL
 ), comparison AS (
 SELECT n,
 (SELECT count(DISTINCT id) FROM visits WHERE d BETWEEN today-(n+1)*$1::int+1 AND today-n*$1::int) AS active,
 (SELECT count(*) FROM accounts WHERE joined BETWEEN today-(n+1)*$1::int+1 AND today-n*$1::int) AS joined,
 (SELECT count(*) FROM accounts WHERE departed BETWEEN today-(n+1)*$1::int+1 AND today-n*$1::int) AS departed
 FROM clock CROSS JOIN (VALUES (0),(1)) periods(n)
 ), hourly AS (
 SELECT extract(isodow FROM bucket AT TIME ZONE 'UTC')::int AS weekday,extract(hour FROM bucket AT TIME ZONE 'UTC')::int AS hour,count(*) AS sessions
 FROM product_events e JOIN humans h ON h.id=e.user_id WHERE event='session' AND bucket>=((today-$1::int+1)::timestamp AT TIME ZONE 'UTC')
 GROUP BY 1,2
 ), mixes AS (
 SELECT band,gender,count(*) AS size FROM humans
 WHERE band IS NOT NULL AND gender IS NOT NULL GROUP BY band,gender HAVING count(*)>=5
 ), traffic AS (
 SELECT source, count(*) AS n FROM product_events e JOIN humans h ON h.id=e.user_id
 WHERE event='session' AND bucket>=((today-$1::int+1)::timestamp AT TIME ZONE 'UTC') GROUP BY source
 ), daily AS (
 SELECT d,coalesce(v.n,0) AS active,coalesce(j.n,0) AS joined FROM calendar
 LEFT JOIN (SELECT d,count(*) n FROM visits GROUP BY d) v USING(d)
 LEFT JOIN (SELECT joined d,count(*) n FROM accounts GROUP BY joined) j USING(d)
 ), retention AS (
 SELECT n, count(b.id) AS cohort, count(r.id) AS returned
 FROM (VALUES (1),(7),(30)) t(n) CROSS JOIN clock
 LEFT JOIN (SELECT v.id,v.d FROM visits v JOIN humans h ON h.id=v.id AND h.joined=v.d) b
 ON b.d+n BETWEEN today-$1::int AND today-1
 LEFT JOIN visits r ON r.id=b.id AND r.d=b.d+n GROUP BY n
 ), traits AS (
 SELECT k,coalesce(v,'Не указано') v,count(*) n
 FROM humans p CROSS JOIN LATERAL (VALUES
 ('age',band),('gender',gender),('country',country),('region',region),('city',city)) a(k,v)
 GROUP BY 1,2 HAVING k NOT IN ('age','gender') OR count(*)>=5
 UNION ALL
 SELECT 'traffic',source,n FROM traffic
 UNION ALL
 SELECT kind,category,sum(amount)::bigint FROM audience_counts CROSS JOIN clock
 WHERE day BETWEEN today-$1::int+1 AND today GROUP BY kind,category
 UNION ALL
 SELECT k,v,count(DISTINCT user_id) n FROM samples
 CROSS JOIN LATERAL (VALUES ('model',model),('os',os),('version',version),('platform',platform)) a(k,v)
 WHERE v<>'' GROUP BY 1,2
 UNION ALL
 SELECT 'sections',section,count(*) FROM samples GROUP BY section
 ), ranked AS (SELECT *,row_number() OVER(PARTITION BY k ORDER BY n DESC,v) AS rank FROM traits)
 SELECT jsonb_build_object(
 'total',count(*),'age_count',count(years),'mean_age',CASE WHEN count(years)>=5 THEN round(avg(years),1) END,
 'places',(SELECT coalesce(jsonb_agg(q ORDER BY amount DESC,city,country),'[]') FROM
 (SELECT country,city,count(*) AS amount FROM humans WHERE city IS NOT NULL GROUP BY country,city ORDER BY amount DESC,city,country LIMIT 100) q),
 'participating',count(*) FILTER(WHERE participates),'completeness',coalesce(round(avg(completeness),1),0),
 'comparison',(SELECT jsonb_agg(comparison ORDER BY n) FROM comparison),
 'hours',(SELECT coalesce(jsonb_agg(hourly ORDER BY weekday,hour),'[]') FROM hourly),
 'mix',(SELECT coalesce(jsonb_agg(mixes ORDER BY band,gender),'[]') FROM mixes),
 'weeks',(SELECT coalesce(jsonb_agg(w ORDER BY monday DESC),'[]') FROM (SELECT monday,active,joined,departed FROM audience_weeks ORDER BY monday DESC LIMIT 12) w),
 'week',count(*) FILTER(WHERE last_seen_at>=now()-interval '7 days'),
 'month',count(*) FILTER(WHERE last_seen_at>=now()-interval '30 days'),
 'series',(SELECT jsonb_agg(daily ORDER BY d) FROM daily),
 'retention',(SELECT jsonb_agg(retention ORDER BY n) FROM retention),
 'groups',(SELECT coalesce(jsonb_agg(jsonb_build_object('kind',k,'label',v,'count',n) ORDER BY k,rank),'[]') FROM ranked WHERE rank<=15),
 'reporters',(SELECT count(DISTINCT user_id) FROM samples),
 'mean_minutes',(SELECT round(count(*)::numeric/nullif(count(DISTINCT (user_id,(bucket AT TIME ZONE 'UTC')::date)),0),1) FROM samples)
 ) FROM humans`, days).Scan(&raw)
	return raw, err
}

func (s *Store) AudienceCard(ctx context.Context, id, viewer int64, audit bool) (json.RawMessage, error) {
	var raw json.RawMessage
	err := s.pool.QueryRow(ctx, `WITH preference AS (SELECT false AS use_private)`+audiencePeople+`,
 days AS (
 SELECT today-i AS d FROM clock,generate_series(0,29) i
 ), activity AS (
 SELECT d,count(e.user_id) AS hours FROM days LEFT JOIN product_events e
 ON e.user_id=$1 AND e.event='session' AND e.bucket >= (d::timestamp AT TIME ZONE 'UTC')
 AND e.bucket < ((d+1)::timestamp AT TIME ZONE 'UTC') GROUP BY d
 ), devices AS (
 SELECT platform,model,os,version,max(bucket) AS last FROM audience_minutes
 WHERE user_id=$1 AND bucket>=now()-interval '30 days' GROUP BY 1,2,3,4 ORDER BY last DESC LIMIT 12
 ), actions AS (
 SELECT a.id,a.actor_id,a.action,a.status,a.created_at FROM audit_log a
 WHERE $3::boolean AND a.id>coalesce((SELECT audit_log_cleared_before FROM users WHERE id=$2),0)
 AND a.target ~ ('^/api/v1/(admin|staff|mod)/users/'||$1::bigint::text||'(/|$)')
 ORDER BY a.id DESC LIMIT 50
 )
 SELECT jsonb_build_object('age',years,'account_days',greatest(0,today-joined),
 'gender',gender,'city',city,'country',country,'region',region,
 'activity',(SELECT jsonb_agg(activity ORDER BY d) FROM activity),
 'devices',(SELECT coalesce(jsonb_agg(devices ORDER BY last DESC),'[]') FROM devices),
 'actions',CASE WHEN $3 THEN (SELECT coalesce(jsonb_agg(actions ORDER BY id DESC),'[]') FROM actions) END)
 FROM humans WHERE id=$1`, id, viewer, audit).Scan(&raw)
	return raw, err
}

// Creator reports never expose individual rows, private profile fields, account
// birth dates or device telemetry. Only show public groups of ten or more.
func (s *Store) CreatorAudience(ctx context.Context, owner int64, kind string, start, end time.Time) (json.RawMessage, error) {
	var data json.RawMessage
	err := s.pool.QueryRow(ctx, `
 WITH engaged AS (
  SELECT l.user_id FROM posts p JOIN post_likes l ON l.post_id=p.id
   WHERE $2='post' AND p.author_id=$1 AND p.community_id IS NULL AND p.deleted_at IS NULL AND p.hidden_at IS NULL AND l.created_at>=$3 AND l.created_at<$4
  UNION
  SELECT c.author_id FROM posts p JOIN comments c ON c.post_id=p.id
   WHERE $2='post' AND p.author_id=$1 AND p.community_id IS NULL AND p.deleted_at IS NULL AND p.hidden_at IS NULL AND c.deleted_at IS NULL AND c.hidden_at IS NULL AND c.created_at>=$3 AND c.created_at<$4
  UNION
  SELECT v.viewer_id FROM stories st JOIN story_views v ON v.story_id=st.id
   WHERE $2='story' AND st.author_id=$1 AND v.viewed_at>=$3 AND v.viewed_at<$4
 ), visible AS (
  SELECT CASE WHEN f.fields->>'gender' IN ('Мужской','Женский') THEN f.fields->>'gender' END AS gender,
  CASE WHEN f.fields->>'birth_date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND pg_input_is_valid(f.fields->>'birth_date','date')
    THEN extract(year FROM age((now() AT TIME ZONE 'UTC')::date,(f.fields->>'birth_date')::date))::int END AS years
  FROM engaged e JOIN users u ON u.id=e.user_id
  JOIN audience_choices ac ON ac.user_id=u.id JOIN user_profile_sections f ON f.user_id=u.id AND f.section='profile' AND f.visibility='everyone'
  WHERE u.profile_visibility='everyone' AND u.id<>$1 AND u.bot_community_id IS NULL AND u.system_identity IS NULL AND u.deleted_at IS NULL
   AND NOT EXISTS (SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=u.id) OR (blocked_id=$1 AND blocker_id=u.id))
 ), groups AS (
  SELECT kind,label,count(*) AS count FROM visible CROSS JOIN LATERAL (VALUES
  ('gender',gender),('age',CASE WHEN years BETWEEN 0 AND 17 THEN 'До 18' WHEN years BETWEEN 18 AND 24 THEN '18–24'
  WHEN years BETWEEN 25 AND 34 THEN '25–34' WHEN years BETWEEN 35 AND 44 THEN '35–44' WHEN years BETWEEN 45 AND 54 THEN '45–54'
  WHEN years BETWEEN 55 AND 64 THEN '55–64' WHEN years BETWEEN 65 AND 120 THEN '65+' END)) g(kind,label)
  WHERE label IS NOT NULL GROUP BY kind,label HAVING count(*)>=10
 ) SELECT jsonb_build_object('groups',coalesce(jsonb_agg(groups ORDER BY kind,label),'[]')) FROM groups`, owner, kind, start, end).Scan(&data)
	return data, err
}
