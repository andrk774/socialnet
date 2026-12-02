# SocialNet: отдельно и в Mango Ecosystem

![Форма входа SocialNet](screenshots/launch-socialnet.png)

Публичный экран входа, снятый 3 декабря 2026 без авторизации. Он не подтверждает работу функций после входа.

Проверено по файлам проекта 3 декабря 2026. Команды рассчитаны на PowerShell, если явно не указан Linux. Docker-команды запускаются из корня соответствующего проекта. Для контейнерной сборки нужны Git и Docker Engine/Compose v2; Windows — Docker Desktop с Linux containers. `docker compose config --quiet` проверяет конфигурацию, не выводя секреты.


## Без экосистемы

```powershell
git clone https://github.com/andrk774/socialnet.git
cd socialnet
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

Сгенерируйте независимо `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `JWT_SECRET`, `TOTP_ENC_KEY`, `BACKUP_ENC_KEY` (32 случайных байта в hex). Генератор приведён в README. Для локального HTTP задайте `APP_URL=http://localhost:8080`, `COOKIE_SECURE=false`, `SMTP_HOST=mailpit`, `SMTP_PORT=1025`. Не используйте HTTP-настройки для публичного сервера.

```powershell
docker compose config --quiet
docker compose up -d --build --wait --wait-timeout 300
docker compose ps
Invoke-RestMethod http://localhost:8080/health
```

Откройте `http://localhost:8080`, зарегистрируйтесь и подтвердите письмо в Mailpit `http://localhost:8025`. Чтобы выдать права администратору своего стенда:

```powershell
docker compose exec api /api make-admin you@example.com
```

Замените почту на созданный аккаунт, выйдите и войдите снова. Админка — `/admin`. API и worker используют БД/Redis, медиа хранятся отдельно. Для настоящих звонков между разными сетями настройте TURN; для ИИ — провайдера и лимиты. Без этих интеграций обычный локальный запуск возможен.

## В экосистеме

### Подготовка Mango ID и режим входа

Сначала выполните [общую инструкцию Mango Ecosystem](https://github.com/andrk774/mango-ecosystem/blob/main/docs/RUNNING_RU.md). База приложения остаётся отдельной; общую БД пользователей между сервисами подключать нельзя.

Важная граница версии: описанный ниже контракт Mango ID присутствует в текущих исходниках рабочей разработки, но не обязательно в опубликованном default branch этого приложения. В этой публикации обновляется документация, а не весь накопленный код. Перед включением выполните указанную проверку исходника. Если файл отсутствует, используйте самостоятельный режим и дождитесь выпуска интеграции; одни переменные окружения её не добавляют.

Первое подключение делайте в `hybrid`: сохраняется местный вход и появляется Mango ID. После проверки и привязки существующих аккаунтов можно выбрать `ecosystem` — местный вход отключается. Связь определяется `issuer + sub`, совпадение email не выдаёт доступ и не переносит данные. Права администратора каждого приложения проверяются отдельно; единое назначение владельца во всех сервисах не считается завершённым.

Проверка наличия реализации: `Test-Path internal/config/identity.go`. Для соответствующего выпуска создайте `compose.identity.yaml`:

```yaml
services:
  api:
    environment:
      AUTH_MODE: hybrid
      MANGO_ID_ENABLED: "true"
      MANGO_ID_ISSUER: ${MANGO_ID_ISSUER:?set issuer}
      MANGO_ID_CLIENT_ID: socialnet-web
      MANGO_ID_CLIENT_SECRET: ${MANGO_ID_CLIENT_SECRET:?set private secret}
```

В закрытом `.env` задайте issuer `https://id.YOUR_DOMAIN/realms/mango-ecosystem`, отдельный секрет клиента, `APP_URL=https://social.YOUR_DOMAIN`, `COOKIE_SECURE=true`, корректный `ALLOWED_ORIGINS`. В Keycloak зарегистрируйте confidential client `socialnet-web`, Authorization Code + S256 PKCE, callback `https://social.YOUR_DOMAIN/api/v1/auth/oidc/mango/callback`, backchannel `https://social.YOUR_DOMAIN/api/v1/auth/oidc/mango/backchannel`. Wildcard redirect не нужен.

```powershell
docker compose -f docker-compose.yml -f compose.identity.yaml config --quiet
docker compose -f docker-compose.yml -f compose.identity.yaml up -d --build
```

`.env` сам по себе не передаёт произвольные переменные контейнеру: overlay выше обязателен, если основной Compose их не перечисляет. Перед внешним доступом подключите HTTPS reverse proxy; БД и Redis наружу не открывайте. Локальный тестовый issuer требует отдельного доверия CA и точного IP в `MANGO_ID_TRUSTED_IPS`, `MANGO_ID_CA_FILE`; не подставляйте localhost внутри контейнера.

## Android и Kubernetes

Android-проект находится в `android-native` в текущей рабочей разработке; наличие/путь проверяйте в checkout (`Get-ChildItem android-native`). Используйте его Gradle wrapper и инструкцию мобильного проекта. Не публикуйте debug APK как готовый подписанный release. Сначала проверяйте тот же HTTPS API через браузер телефона.

Kubernetes — альтернативный способ размещения, не обязательная часть Mango ID. Для нового кластера следуйте `deploy/kubernetes/README.md`; для Docker Desktop — `deploy/kubernetes-local/README.md`. Не применяйте manifests к рабочему кластеру без проверки context. Не запускайте Compose и Kubernetes с одной рабочей БД ради проверки.

## Проверка результата

Успешный healthcheck означает доступность процесса, а не готовность всех функций. В чистом профиле браузера проверьте вход, выход, повторный вход и сохранение тестовых данных после перезапуска. Для Mango ID дополнительно проверьте возврат на исходный сервис, выход и повторный вход уже связанного пользователя. Не проверяйте это массовыми операциями над рабочими аккаунтами.

## Обновление, остановка и резервные копии

1. Запишите текущий commit (`git rev-parse HEAD`), тег образа и список действующих Compose-файлов. На рабочем сервере сохраняйте все overlays, а не только базовый файл.
2. Сохраните БД, пользовательские файлы и секреты в закрытую копию вне сервера. Проверяйте восстановление в отдельную пустую БД; архив без проверки восстановления недостаточен.
3. Обновляйте чистый checkout через `git pull --ff-only`. При локальных изменениях сначала сохраните их; `reset --hard` здесь не нужен.
4. Повторите команду сборки/запуска из выбранного режима, проверьте health и вход. Миграции могут потребовать отдельного плана отката БД; возврат старого образа не всегда достаточен.
5. Для обычной остановки замените `up -d --build` на `stop`, сохранив все `-f`, `--env-file` и project name. Затем `start`. **Не используйте `down -v`: это удаляет тома.**

## Если не работает

| Симптом | Проверка |
| --- | --- |
| Docker daemon недоступен | Запустите Docker Desktop с Linux containers; `docker version` должен показать Client и Server. |
| Порт занят | Проверьте `Get-NetTCPConnection -State Listen`; меняйте только внешний порт и соответствующий публичный URL. |
| Контейнер перезапускается | `docker compose … ps`, затем `logs --tail 100` нужного сервиса; не публикуйте журналы с токенами. |
| База отвергает пароль | Изменение `.env` не меняет пароль существующего пользователя PostgreSQL. Согласуйте пароль с БД, не удаляйте том. |
| `invalid_redirect_uri` | URI клиента должен точно совпасть с HTTPS-доменом и callback, включая путь. |
| Вход возвращает на форму | Проверьте часы сервера, HTTPS, Secure cookies, issuer, клиентский секрет и доверенные proxy. Не отключайте проверку TLS. |
| На телефоне не открывается localhost | На Galaxy localhost — сам телефон. Используйте доступный адрес сервера, HTTPS и проверьте маршруты VPN. |
| Письмо не пришло | Mailpit — локальный почтовый приёмник. Для внешней почты нужны SMTP, корректный отправитель, SPF/DKIM и проверка доставки. |

Секреты, `.env`, дампы, журналы, cookies и данные пользователей в GitHub не загружаются. В примерах ниже/выше значения-заглушки нужно заменить своими.
