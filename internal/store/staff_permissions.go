package store

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

// Explicit service-local capabilities. Neither an identity-provider claim nor a
// newly added capability grants access implicitly. Private content is opt-in.
type StaffPermission struct {
	Key   string `json:"key"`
	Label string `json:"label"`
	Group string `json:"group"`
}

var StaffPermissionCatalog = []StaffPermission{
	{"reports.read", "Просмотр жалоб", "Модерация"}, {"reports.resolve", "Решения по жалобам", "Модерация"},
	{"content.restrict", "Ограничение публикаций", "Модерация"}, {"content.delete", "Удаление материалов", "Модерация"},
	{"users.ban", "Блокировка пользователей", "Модерация"}, {"notices.manage", "Предупреждения", "Модерация"},
	{"moderation.batch", "Массовые действия", "Модерация"}, {"verification.manage", "Проверка заявок", "Модерация"},
	{"users.read", "Карточки пользователей", "Пользователи"}, {"users.manage", "Изменение аккаунтов и сессий", "Пользователи"},
	{"access.manage", "Назначение полномочий", "Доступ"}, {"audit.read", "Журнал аудита", "Доступ"},
	{"security.read", "События безопасности", "Доступ"}, {"security.manage", "Управление событиями безопасности", "Доступ"},
	{"private.logins.read", "Входы, устройства и IP за 30 дней", "Приватные данные"},
	{"private.videos.read", "Видео по разрешению пользователя", "Приватные данные"},
	{"private.music.read", "Музыка по разрешению пользователя", "Приватные данные"},
	{"private.search.read", "История общего поиска (для администраторов с доступом к карточкам)", "Приватные данные"},
	{"private.messages.read", "Служебный просмотр переписки", "Приватные данные"},
	{"private.photos.read", "Служебный просмотр закрытых фотографий", "Приватные данные"},
	{"support.read", "Просмотр обращений", "Поддержка"}, {"support.reply", "Ответы и статусы", "Поддержка"},
	{"support.internal", "Служебные комментарии", "Поддержка"}, {"support.assign", "Назначение ответственных", "Поддержка"},
	{"localization.edit", "Редактирование переводов", "Локализация"}, {"localization.publish", "Публикация переводов", "Локализация"},
	{"ads.read", "Просмотр рекламы", "Реклама"}, {"ads.manage", "Управление рекламой", "Реклама"},
	{"finance.manage", "Финансы и монетизация", "Финансы"}, {"analytics.read", "Аналитика", "Система"},
	{"system.read", "Просмотр настроек", "Система"}, {"system.manage", "Изменение настроек", "Система"},
	{"releases.manage", "APK и выпуск изменений", "Система"},
}

// These are named migration/bootstrap templates, not a role-to-permission
// fallback. Every check reads the stored local grant; roles alone give nothing.
func StaffTemplate(name string) []string {
	switch name {
	case "moderator":
		return []string{"reports.read", "reports.resolve", "content.restrict", "users.ban", "notices.manage", "security.read", "security.manage", "ads.read", "ads.manage", "audit.read"}
	case "support":
		return []string{"support.read", "support.reply", "support.internal", "support.assign"}
	case "translator":
		return []string{"localization.edit"}
	case "admin":
		return []string{"reports.read", "reports.resolve", "content.restrict", "content.delete", "users.ban", "notices.manage", "verification.manage", "users.read", "users.manage", "access.manage", "audit.read", "security.read", "security.manage", "support.read", "support.reply", "support.internal", "support.assign", "ads.read", "ads.manage", "finance.manage", "analytics.read", "system.read", "system.manage", "releases.manage", "localization.edit", "localization.publish", "moderation.batch"}
	default:
		return []string{}
	}
}

func ValidStaffPermissions(keys []string) bool {
	if len(keys) > len(StaffPermissionCatalog) {
		return false
	}
	seen := map[string]bool{}
	for _, key := range keys {
		if seen[key] || !slices.ContainsFunc(StaffPermissionCatalog, func(p StaffPermission) bool { return p.Key == key }) {
			return false
		}
		seen[key] = true
	}
	return true
}

func (s *Store) StaffPermissions(ctx context.Context, id int64) ([]string, error) {
	var keys []string
	err := s.pool.QueryRow(ctx, `SELECT permissions FROM staff_access WHERE user_id=$1`, id).Scan(&keys)
	if errors.Is(err, pgx.ErrNoRows) {
		return []string{}, nil
	}
	return keys, err
}

// BootstrapStaff is for isolated test fixtures only. The operator CLI uses
// GrantStaffByOperator; interactive changes use the audited HTTP transaction.
func (s *Store) BootstrapStaff(ctx context.Context, id int64, template string) error {
	keys := StaffTemplate(template)
	_, err := s.pool.Exec(ctx, `INSERT INTO staff_access(user_id,permissions) SELECT id,$2 FROM users WHERE id=$1 AND system_identity IS NULL ON CONFLICT(user_id) DO UPDATE SET permissions=excluded.permissions,revision=staff_access.revision+1,updated_at=now()`, id, keys)
	return err
}

// GrantStaffByOperator bootstraps local access without an identity-provider
// role mapping. It is additive, explicit, and committed with its audit record.
func (s *Store) GrantStaffByOperator(ctx context.Context, email string, keys []string, reason string, admin bool) error {
	if !ValidStaffPermissions(keys) || utf8.RuneCountInString(strings.TrimSpace(reason)) < 10 || utf8.RuneCountInString(reason) > 1000 {
		return errors.New("known permissions and a reason of 10–1000 characters are required")
	}
	return s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(83019245)`); err != nil {
			return err
		}
		var id int64
		if err := tx.QueryRow(ctx, `SELECT id FROM users WHERE email=$1 AND banned_at IS NULL AND system_identity IS NULL`, strings.ToLower(email)).Scan(&id); err != nil {
			return err
		}
		var previous []string
		err := tx.QueryRow(ctx, `SELECT permissions FROM staff_access WHERE user_id=$1 FOR UPDATE`, id).Scan(&previous)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		next := slices.Clone(previous)
		for _, key := range keys {
			if !slices.Contains(next, key) {
				next = append(next, key)
			}
		}
		if _, err = tx.Exec(ctx, `INSERT INTO staff_access(user_id,permissions) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET permissions=excluded.permissions,revision=staff_access.revision+1,updated_by=NULL,updated_at=now()`, id, next); err != nil {
			return err
		}
		if admin {
			if _, err = tx.Exec(ctx, `UPDATE users SET role='admin' WHERE id=$1`, id); err != nil {
				return err
			}
		}
		details, _ := json.Marshal(map[string]any{"user_id": id, "previous": previous, "permissions": next, "reason": reason})
		return s.AppendAuditTx(ctx, tx, AuditEntry{ActorID: 0, ActorRole: "operator-cli", Action: "staff.permissions.bootstrap", Target: "staff_access", Details: details, Status: 200})
	})
}
