package com.socialnet.mobile

import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import androidx.activity.compose.BackHandler
import java.time.LocalDate
import java.util.UUID

private val deskRoles = mapOf("user" to "Пользователь", "moderator" to "Модератор", "admin" to "Администратор")
private val userFilters = mapOf("all" to "Все", "staff" to "Сотрудники", "banned" to "Заблокированы", "unverified" to "Без подтверждения")
private val marks = mapOf("" to "Без отметки", "team" to "Команда", "service" to "Сервис")
private val Desk.notificationsAllowed get() = can("users.manage") && actor.role == "admin"

internal fun DeskPrincipal.canBan(id: Long, role: String): Boolean = id > 0 && id != this.id && can("users.ban") &&
    (role == "user" || role == "moderator" && this.role == "admin")

@Composable
internal fun StaffUsers(desk: Desk, userId: Long?) {
    var selected by remember { mutableLongStateOf(userId ?: 0L) }
    var broadcast by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    var text by remember { mutableStateOf("") }
    var cityText by remember { mutableStateOf("") }
    var city by remember { mutableStateOf("") }
    var filter by remember { mutableStateOf("all") }
    var recipients by remember { mutableStateOf(emptySet<Long>()) }
    val params = "?filter=$filter&q=" + Uri.encode(query) + if (city.isBlank()) "" else "&city=" + Uri.encode(city)
    fun back() { selected = 0; broadcast = false }
    BackHandler(selected > 0 || broadcast) { back() }
    when {
        selected > 0 -> {
            TextButton({ back() }) { Text("К списку пользователей") }
            DeskLoad(desk, "/admin/users/$selected") { row -> StaffUserCard(desk, row) }
        }
        broadcast -> {
            TextButton({ back() }) { Text("К списку пользователей") }
            DeskColumn {
                if (desk.batchId.isNotBlank()) DeskLoad(desk, "/admin/notifications/" + desk.batchId) { receipt ->
                    DeskCard {
                        Text("Последняя рассылка", style = MaterialTheme.typography.titleMedium)
                        DeskFields(receipt, "status" to "Статус", "total" to "Всего", "processed" to "Обработано",
                            "email_queued" to "Копий почтой", "skipped" to "Пропущено")
                    }
                }
                if (recipients.isNotEmpty()) key(desk.revision) {
                    StaffNotification(desk, "Выбранные пользователи №" + recipients.sorted().joinToString(), ids = recipients)
                } else DeskLoad(desk, "/admin/notification-recipients$params") { count ->
                    val total = count.optInt("total")
                    val all = filter == "all" && query.isEmpty() && city.isEmpty()
                    val scope = if (all) null else deskBody("filter" to filter, "q" to query,
                        "cities" to JSONArray(listOf(city).filter { it.isNotBlank() }))
                    val group = if (all) "Все доступные пользователи" else listOfNotNull(userFilters[filter], query, city)
                        .filter { it.isNotBlank() }.joinToString(" · ")
                    if (total > 0) StaffNotification(desk, "$group · получателей сейчас $total", scope = scope)
                    else Text("Нет доступных получателей")
                }
            }
        }
        else -> {
            var showFilters by remember { mutableStateOf(false) }
            DeskInput("Имя, адрес почты или номер", text, 100) { text = it }
            Row {
                TextButton({ showFilters = !showFilters }) { Text(if (showFilters) "Свернуть" else "Фильтры") }
                TextButton({ query = text.trim(); city = cityText.trim(); recipients = emptySet() }) { Text("Найти") }
                if (desk.notificationsAllowed) TextButton({ broadcast = true },
                    enabled = query == text.trim() && city == cityText.trim()) {
                    Text(if (recipients.isEmpty()) "Рассылка" else "Выбрано " + recipients.size)
                }
            }
            if (showFilters) {
                DeskInput("Город", cityText, 100) { cityText = it }
                DeskChoices(userFilters, filter) { filter = it; recipients = emptySet() }
            } else if (filter != "all" || city.isNotBlank()) Text(userFilters.getValue(filter) + " · " + city)
            DeskPage(desk, "/admin/users$params&limit=30") { row ->
                val id = row.optLong("id")
                StaffIdentity(row)
                Row {
                    TextButton({ selected = id }, enabled = id > 0) { Text("Карточка №$id") }
                    if (desk.notificationsAllowed && id > 0 && !row.optBoolean("deleted") && row.isNull("banned_at")) {
                        TextButton({ recipients = if (id in recipients) recipients - id else recipients + id }) {
                            Text(if (id in recipients) "Исключить" else "Выбрать")
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun StaffIdentity(row: JSONObject) {
    Text(row.field("first_name") + " " + row.field("last_name"), style = MaterialTheme.typography.titleMedium)
    Text("@" + row.field("username") + " · " + deskRoles[row.field("role")].orEmpty())
    if (row.optBoolean("deleted")) Text("Аккаунт удалён", color = MaterialTheme.colorScheme.error)
    if (!row.isNull("banned_at")) Text("Блокировка · " + row.field("ban_reason"), color = MaterialTheme.colorScheme.error)
    DeskFields(row, "public_city" to "Город", "last_seen_at" to "В сети")
}

@Composable
private fun StaffUserCard(desk: Desk, row: JSONObject) = DeskColumn {
    val id = row.optLong("id")
    val self = id == desk.actor.id
    val active = row.isNull("banned_at") && !row.optBoolean("deleted")
    val path = "/admin/users/$id"
    val target = "@" + row.field("username") + " №$id"
    StaffIdentity(row)
    if (id <= 0 || row.optBoolean("deleted")) return@DeskColumn
    val sections = buildMap {
        put("card", "Данные")
        if (desk.can("analytics.read") && !row.optBoolean("is_bot")) put("stats", "Активность")
        if (desk.can("users.manage") || desk.actor.canBan(id, row.field("role"))) put("account", "Управление")
        if (active && desk.notificationsAllowed) put("notify", "Уведомление")
        if (desk.can("access.manage") && !self) put("roles", "Доступ")
        if (desk.can("finance.manage") && !self) put("balance", "Баланс")
    }
    var page by remember { mutableStateOf("card") }
    DeskChoices(sections, page) { page = it }
    when (page) {
        "card" -> {
            DeskFields(row, "email" to "Почта", "email_verified" to "Подтверждена", "birthday" to "День рождения",
                "created_at" to "Регистрация", "two_factor_enabled" to "Два этапа входа", "active_sessions" to "Сеансы",
                "last_login_at" to "Вход", "posts" to "Публикации", "comments" to "Комментарии", "friends" to "Друзья",
                "open_reports_against" to "Открытые жалобы", "reports_filed" to "Подано жалоб", "balance" to "Монет", "debt" to "Долг")
            row.optJSONObject("subscription")?.let {
                DeskFields(it, "active" to "Подписка", "expires_at" to "Срок действия", "auto_renew" to "Автопродление")
            }
            row.objectItems("recent_security_events").forEach { event ->
                DeskCard {
                    DeskFields(event, "type" to "Событие", "created_at" to "Дата")
                    if (desk.can("security.read")) DeskFields(event, "ip" to "Адрес", "user_agent" to "Устройство")
                }
            }
        }
        "stats" -> DeskLoad(desk, "$path/audience") { data ->
            DeskFields(data, "account_days" to "Дней в сети", "age" to "Возраст", "gender" to "Пол", "city" to "Город",
                "region" to "Регион", "country" to "Страна")
            data.objectItems("devices").forEach { device ->
                DeskCard { DeskFields(device, "platform" to "Платформа", "os" to "ОС", "model" to "Модель", "version" to "Версия") }
            }
            data.objectItems("activity").forEach { day -> Text(day.field("d") + " · " + day.field("hours") + " ч") }
            if (desk.can("audit.read")) data.objectItems("actions").forEach { action ->
                DeskCard { DeskFields(action, "action" to "Действие", "actor_id" to "Сотрудник", "created_at" to "Когда") }
            }
        }
        "account" -> {
            if (desk.actor.canBan(id, row.field("role"))) {
                if (!active) TextButton({ desk.ask("Снять блокировку $target?", "users.ban", "/mod/users/$id/unban") }) {
                    Text("Разблокировать")
                } else {
                    var reason by remember { mutableStateOf("") }
                    DeskInput("Причина блокировки", reason, 1000, 3) { reason = it }
                    TextButton({ desk.ask("Заблокировать $target и закрыть сеансы?\n" + reason.trim(), "users.ban",
                        "/mod/users/$id/ban", deskBody("reason" to reason.trim())) }, enabled = reason.isNotBlank()) {
                        Text("Заблокировать", color = MaterialTheme.colorScheme.error)
                    }
                }
            }
            if (desk.can("users.manage")) {
                if (active && !row.optBoolean("is_bot")) {
                    var revoke by remember { mutableStateOf(false) }
                    DeskToggle("Завершить сеансы при сбросе", revoke) { revoke = it }
                    TextButton({ desk.ask("Отправить владельцу $target ссылку для смены пароля" +
                        (if (revoke) " и закрыть сеансы?" else "?"), "users.manage", "$path/password-reset",
                        deskBody("revoke_sessions" to revoke)) }) { Text("Ссылка для сброса пароля") }
                    if (!self) TextButton({ desk.ask("Потребовать смену пароля у $target?", "users.manage", "$path/password-reset",
                        deskBody("require_change" to true)) }) { Text("Обязательная смена пароля") }
                }
                if (!self) TextButton({ desk.ask("Завершить все сеансы $target и отозвать токены приложений?", "users.manage",
                    "$path/revoke-sessions") }) { Text("Завершить все сеансы") }
                if (active && !self) DeskLoad(desk, "/account-labels?ids=$id") { labels ->
                    val current = labels.objectItems().firstOrNull()?.field("kind").orEmpty()
                    Text("Публичная отметка")
                    DeskChoices(marks, current) { kind ->
                        if (kind != current) desk.ask("Изменить отметку $target на «" + marks[kind] + "»?", "users.manage",
                            "$path/account-label", deskBody("kind" to kind), "PUT")
                    }
                }
                StaffProfileEditor(desk, row)
            }
        }
        "roles" -> {
            DeskChoices(deskRoles, row.field("role")) { role ->
                if (role != row.field("role")) desk.ask("Изменить роль $target на «" + deskRoles[role] + "»?", "access.manage",
                    "$path/role", deskBody("role" to role), "PUT")
            }
            PermissionEditor(desk, id)
        }
        "notify" -> StaffNotification(desk, target, userId = id)
        "balance" -> {
            DeskFields(row, "balance" to "Монет", "debt" to "Долг")
            var direction by remember { mutableStateOf("add") }
            var amount by remember { mutableStateOf("") }
            var memo by remember { mutableStateOf("") }
            val labels = mapOf("add" to "Начислить", "remove" to "Списать")
            DeskChoices(labels, direction) { direction = it }
            DeskInput("Целое число монет до 1 000 000", amount, 7) { amount = it.filter(Char::isDigit) }
            DeskInput("Основание", memo, 160, 3) { memo = it }
            val key = remember(direction, amount, memo) { UUID.randomUUID().toString() }
            val n = amount.toIntOrNull() ?: 0
            Button({ desk.ask(labels.getValue(direction) + " $n монет · $target?\n" + memo.trim(), "finance.manage",
                "$path/balance", deskBody("amount" to n, "direction" to direction, "memo" to memo.trim(), "idempotency_key" to key))
            }, enabled = memo.isNotBlank() && n in 1..1_000_000) { Text(labels.getValue(direction)) }
        }
    }
}

@Composable
private fun StaffProfileEditor(desk: Desk, row: JSONObject) {
    var opened by remember { mutableStateOf(false) }
    TextButton({ opened = !opened }) { Text(if (opened) "Свернуть" else "Редактировать профиль") }
    if (!opened) return
    val id = row.optLong("id")
    var first by remember { mutableStateOf(row.field("first_name")) }
    var last by remember { mutableStateOf(row.field("last_name")) }
    var mail by remember { mutableStateOf(row.field("email")) }
    var birth by remember { mutableStateOf(row.field("birthday")) }
    DeskInput("Имя", first, 64) { first = it }
    DeskInput("Фамилия", last, 64) { last = it }
    DeskInput("Почта", mail, 254) { mail = it }
    DeskInput("Дата рождения ГГГГ-ММ-ДД", birth, 10) { birth = it }
    val valid = birth.isBlank() || runCatching { LocalDate.parse(birth) <= LocalDate.now() }.getOrDefault(false)
    Button({ desk.ask("Изменить данные профиля №$id?\n$first $last\n$mail\n$birth", "users.manage", "/admin/users/$id/profile",
        deskBody("first_name" to first.trim(), "last_name" to last.trim(), "email" to mail.trim(),
            "birthday" to (if (birth.isBlank()) JSONObject.NULL else birth), "created_at" to row.field("created_at")), "PUT")
    }, enabled = first.isNotBlank() && '@' in mail && valid) { Text("Сохранить профиль") }
}

@Composable
private fun StaffNotification(desk: Desk, target: String, userId: Long? = null, ids: Set<Long> = emptySet(), scope: JSONObject? = null) {
    var email by remember { mutableStateOf(false) }
    var kind by remember { mutableStateOf("service") }
    var message by remember { mutableStateOf("") }
    val key = remember(email, kind, message, target) { UUID.randomUUID().toString() }
    Text(target, style = MaterialTheme.typography.titleMedium)
    DeskChoices(mapOf("service" to "Сервис", "team" to "Команда"), kind) { kind = it }
    DeskToggle("Копия на почту", email) { email = it }
    DeskInput("Текст уведомления", message, 4000, 6) { message = it }
    Button({
        val payload = deskBody("kind" to kind, "send_email" to email, "request_id" to key, "body" to message.trim())
        val path = if (userId != null) "/admin/users/$userId/notifications" else {
            when {
                ids.isNotEmpty() -> payload.put("user_ids", JSONArray(ids.sorted()))
                scope != null -> payload.put("scope", scope)
                else -> payload.put("all", true)
            }
            "/admin/notifications"
        }
        desk.ask("Отправить уведомление" + (if (email) " с копией на почту" else "") + "?\n$target\n" + message.trim(),
            "users.manage", path, payload)
    }, enabled = message.isNotBlank() && desk.notificationsAllowed) { Text("Отправить") }
}

@Composable
internal fun StaffAccess(desk: Desk, userId: Long?) {
    var text by remember { mutableStateOf(userId?.toString().orEmpty()) }
    var id by remember { mutableLongStateOf(userId ?: 0L) }
    DeskColumn {
        DeskInput("Номер сотрудника", text, 19) { text = it.filter(Char::isDigit); id = 0 }
        TextButton({ id = text.toLongOrNull() ?: 0 }, enabled = (text.toLongOrNull() ?: 0) > 0) { Text("Открыть права") }
        if (id == desk.actor.id) Text("Собственные права меняет другой уполномоченный сотрудник.")
        else if (id > 0) PermissionEditor(desk, id)
    }
}

@Composable
private fun PermissionEditor(desk: Desk, id: Long) {
    val path = "/staff/users/$id/permissions"
    DeskLoad(desk, "/staff/permissions") { catalog ->
        DeskLoad(desk, path) { row ->
            val initial = row.strings("permissions").toSet()
            var selected by remember { mutableStateOf(initial) }
            var reason by remember { mutableStateOf("") }
            val templates = catalog.optJSONObject("templates") ?: JSONObject()
            val labels = catalog.objectItems().associate { it.field("key") to it.field("label") }
            Text("Шаблоны полномочий", style = MaterialTheme.typography.titleMedium)
            DeskChoices(mapOf("moderator" to "Модерация", "support" to "Поддержка", "translator" to "Переводы"), "") {
                if (templates.has(it)) selected = templates.strings(it).toSet()
            }
            catalog.objectItems().groupBy { it.field("group") }.forEach { (group, entries) ->
                Text(group, style = MaterialTheme.typography.titleMedium)
                entries.forEach { item ->
                    val name = item.field("key")
                    DeskToggle(item.field("label"), name in selected) { selected = if (it) selected + name else selected - name }
                }
            }
            DeskInput("Основание от 10 символов", reason, 1000, 4) { reason = it }
            Button({
                val added = (selected - initial).joinToString { labels[it] ?: it }
                val removed = (initial - selected).joinToString { labels[it] ?: it }
                desk.ask("Обновить права №$id?\nВыдать · $added\nОтозвать · $removed\n" + reason.trim(), "access.manage",
                    path, deskBody("revision" to row.optLong("revision"), "permissions" to JSONArray(selected.sorted()),
                        "reason" to reason.trim()), "PUT")
            }, enabled = initial != selected && reason.trim().length >= 10 && id != desk.actor.id && row.optLong("user_id") == id) {
                Text("Сохранить права")
            }
        }
    }
}
