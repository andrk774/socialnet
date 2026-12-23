-- SocialNet. Operational counters only. Run with psql -X -v ON_ERROR_STOP=1.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '5s';
SET LOCAL lock_timeout = '1s';
SET LOCAL TIME ZONE 'UTC';

-- The collector stops adding new fingerprints at 10,000, including resolved ones.
SELECT now() AS observed_at, count(*) AS total_groups,
       count(*) FILTER (WHERE resolved_at IS NULL) AS open_groups,
       count(*) FILTER (WHERE resolved_at IS NULL AND last_seen >= now() - interval '24h')
         AS open_seen_within_24h
FROM error_groups;

-- Counts are lifetime totals for groups currently open. Avoid any user or frame data.
SELECT product, source, count(*) AS open_groups, sum(occurrences) AS lifetime_hits,
       max(last_seen) AS last_seen
FROM error_groups
WHERE resolved_at IS NULL
GROUP BY product, source
ORDER BY last_seen DESC;

-- Any saved row overrides environment settings. A stored value does not prove relay availability.
SELECT CASE WHEN t.id IS NULL THEN 'environment' ELSE 'database' END AS turn_source,
       t.enabled AS turn_enabled_in_db,
       t.turn_url <> '' AS turn_url_present_in_db,
       t.updated_at
FROM (VALUES (true)) AS expected(id)
LEFT JOIN turn_settings t USING (id);

-- Owner role and staff permissions are deliberately distinct.
SELECT count(*) AS managed_users,
       count(*) FILTER (WHERE mango_is_owner(m.user_id)) AS active_owners,
       count(*) FILTER (WHERE 'system.read' = ANY(a.permissions)) AS managed_with_system_read
FROM mango_role_managed m
LEFT JOIN staff_access a ON a.user_id::text = m.user_id;
SELECT count(*) AS total_grants, count(*) FILTER (WHERE valid_until > now()) AS active_grants,
       max(valid_until) AS latest_expiration
FROM mango_owner_grants;
COMMIT;
