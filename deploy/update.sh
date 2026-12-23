#!/usr/bin/env bash
# Обновление на сервере: свежий код, копия базы до миграций, сборка,
# перезапуск без простоя базы, проверка здоровья по HTTPS.
#
#   sudo -iu socialnet /opt/socialnet/deploy/update.sh
#
# Первый запуск делает то же самое (копии ещё нечего снимать).
set -euo pipefail

cd "$(dirname "$0")/.."
compose=(docker compose -f docker-compose.yml -f docker-compose.prod.yml)

say() { printf '\n\033[1;32m== %s\033[0m\n' "$*"; }
die() { printf '\033[1;31mОшибка: %s\033[0m\n' "$*" >&2; exit 1; }

[[ -f .env ]] || die ".env не найден: запустите сначала deploy/setup-server.sh"
if [[ "$(stat -c %a .env)" != "600" ]]; then
	chmod 600 .env
fi
domain="$(grep -E '^DOMAIN=' .env | cut -d= -f2- || true)"
[[ -n "$domain" ]] || die "в .env не задан DOMAIN"
smtp="$(grep -E '^SMTP_HOST=' .env | cut -d= -f2- || true)"
[[ -n "$smtp" ]] || die "в .env не задан SMTP_HOST: без почты не работают подтверждение и сброс пароля"

say "Проверка места и конфигурации"
python3 deploy/preflight.py
"${compose[@]}" config --quiet
[[ -z "$(git status --porcelain --untracked-files=no)" ]] || die "В рабочей копии есть изменения."
# A stopped database may still contain data. Start only the database and
# wait for readiness before running a backup of an existing installation.
services=$("${compose[@]}" ps --all --services)
volume=$("${compose[@]}" config --format json | python3 -c 'import sys,json; print(json.load(sys.stdin)["volumes"]["pgdata"]["name"])')
volumes=$(docker volume ls --format '{{.Name}}')
if grep -qx db <<<"$services" || grep -Fqx -- "$volume" <<<"$volumes"; then
    "${compose[@]}" up -d --no-deps --no-recreate --wait --wait-timeout 90 db
    say "Копия базы перед обновлением"
    "${compose[@]}" run --rm -T --no-deps -e DB_AUTO_MIGRATE=false backup backup || die "копия не удалась — обновление остановлено"
    python3 deploy/preflight.py
fi

say "Код"
before="$(git rev-parse HEAD)"
git fetch -q origin
git log --oneline "HEAD..origin/master" || true
git pull -q --ff-only
after="$(git rev-parse HEAD)"

"${compose[@]}" config --quiet
python3 deploy/preflight.py
say "Сборка"
"${compose[@]}" build --pull

say "Запуск"
"${compose[@]}" up -d --wait --wait-timeout 300 --remove-orphans

say "Проверка https://$domain/health"
ok=""
for _ in $(seq 1 30); do
	if curl -fsS --max-time 5 "https://$domain/health" >/dev/null 2>&1; then
		ok=1
		break
	fi
	sleep 2
done
if [[ -z "$ok" ]]; then
	"${compose[@]}" ps
	"${compose[@]}" logs --tail 30 caddy api
	cat <<TXT >&2

Сайт не отвечает по HTTPS. Частые причины: DNS ещё не указывает на сервер,
закрыт порт 80/443, Let's Encrypt временно ограничил выдачу.
Для возврата используйте зафиксированную версию $before и предыдущие образы
(миграции базы назад не откатываются; копия снята перед обновлением)
TXT
	exit 1
fi

# Keep the previous image available until a verified release has aged out.
if [[ "$before" == "$after" ]]; then
	echo "Код не менялся ($after), контейнеры пересобраны."
else
	echo "Обновлено: ${before:0:7} → ${after:0:7}"
fi
echo "Готово: https://$domain"
