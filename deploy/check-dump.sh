#!/usr/bin/env bash
# Restore a trusted, unencrypted custom-format SocialNet dump in an isolated
# PostgreSQL container. No ports, host mounts, or production connection string.
set -euo pipefail
dump=${1:?Usage: check-dump.sh DATABASE.dump [upgrade.sql]}
upgrade=${2:-}
[[ -s $dump ]] || { echo 'Пустая или отсутствующая копия' >&2; exit 1; }
[[ -z $upgrade || -s $upgrade ]] || exit 1
image=${POSTGRES_IMAGE:-postgres:17-alpine}
cid=$(docker run -d --rm --network none --pull never --memory=768m --pids-limit 100 \
  --tmpfs /var/lib/postgresql/data:rw,nosuid,noexec,size=448m \
  -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=socialnet "$image")
trap 'docker stop -t 5 "$cid" >/dev/null 2>&1 || true' EXIT
sql() { docker exec -i "$cid" psql -XqAt -U postgres -d socialnet -v ON_ERROR_STOP=1 "$@"; }
for _ in {1..60}; do
  if docker exec "$cid" pg_isready -h 127.0.0.1 -U postgres -d socialnet >/dev/null; then break; fi
  sleep 1
done
docker exec "$cid" pg_isready -h 127.0.0.1 -U postgres -d socialnet >/dev/null
sql -c 'CREATE ROLE socialnet_runtime NOLOGIN'
docker exec -i "$cid" pg_restore -U postgres -d socialnet --exit-on-error --no-owner --no-privileges < "$dump"
counts='SELECT (SELECT count(*) FROM users),(SELECT count(*) FROM posts),(SELECT count(*) FROM messages);'
before=$(sql -c "$counts")
[[ $before =~ ^[0-9]+\|[0-9]+\|[0-9]+$ ]]
echo "Восстановление прошло. Версия схемы $(sql -c 'SELECT max(version) FROM schema_migrations')"
if [[ -n $upgrade ]]; then
  sql < "$upgrade" >/dev/null
  [[ "$before" = "$(sql -c "$counts")" ]]
  echo "Пробная миграция прошла. Версия схемы $(sql -c 'SELECT max(version) FROM schema_migrations')"
fi
