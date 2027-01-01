package com.socialnet.mobile

import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import java.math.BigDecimal

@Composable
internal fun DeskInsights(desk: Desk, tab: DeskTab) {
    when (tab) {
        DeskTab.Stats -> DeskLoad(desk, "/admin/stats") { stats ->
            DeskColumn {
                DeskCard {
                    Text("Люди", style = MaterialTheme.typography.titleLarge)
                    DeskFields(stats, "users" to "Всего", "users_new_24h" to "Новых за сутки", "users_new_7d" to "Новых за неделю",
                        "active_24h" to "Активны за сутки", "banned" to "Заблокировано")
                }
                DeskCard {
                    Text("За сутки", style = MaterialTheme.typography.titleLarge)
                    DeskFields(stats, "posts_24h" to "Публикаций", "comments_24h" to "Комментариев", "messages_24h" to "Сообщений")
                }
                DeskCard {
                    Text("Нужна проверка", style = MaterialTheme.typography.titleLarge)
                    DeskFields(stats, "open_reports" to "Жалобы", "open_alerts" to "Тревоги", "new_vulnerability_reports" to "Уязвимости")
                }
                DeskFields(stats, "scheduled_posts_pending" to "Отложено постов", "documents" to "Документы")
                Text("Оплаты за 30 дней · " + BigDecimal.valueOf(stats.optLong("paid_kopecks_30d"), 2) + " ₽")
            }
        }
        DeskTab.Media, DeskTab.Audio -> {
            val video = tab == DeskTab.Media
            DeskPage(desk, "/admin/media-analytics?kind=" + if (video) "video" else "audio") { row ->
                Text(row.field("title"), style = MaterialTheme.typography.titleMedium)
                if (video) DeskFields(row, "count" to "Зрители", "extra" to "Просмотр, сек.")
                else DeskFields(row, "artist" to "Исполнитель", "count" to "Прослушивания", "people" to "Слушатели", "extra" to "Сохранения")
            }
        }
        DeskTab.Audience -> AudienceInsights(desk)
        DeskTab.Alerts -> {
            var all by remember { mutableStateOf(false) }
            DeskToggle("Включая разобранные", all) { all = it }
            if (desk.can("security.manage")) TextButton({ desk.ask("Очистить список всех тревог?", "security.manage",
                "/mod/alerts/clear") }) { Text("Очистить тревоги") }
            DeskPage(desk, "/mod/alerts?limit=50" + if (all) "&status=all" else "") { row ->
                val id = row.optLong("id")
                Text(row.field("subject"), style = MaterialTheme.typography.titleMedium)
                DeskFields(row, "rule" to "Правило", "severity" to "Уровень", "created_at" to "Когда", "acknowledged_by" to "Сотрудник")
                if (desk.can("security.manage") && row.isNull("acknowledged_by") && id > 0)
                    TextButton({ desk.ask("Отметить сигнал №$id разобранным?", "security.manage", "/mod/alerts/$id/ack") }) {
                        Text("Разобрано")
                    }
            }
        }
        DeskTab.Events -> {
            var text by remember { mutableStateOf("") }
            var id by remember { mutableLongStateOf(0L) }
            DeskInput("Номер пользователя", text, 19) { text = it.filter(Char::isDigit) }
            Row {
                TextButton({ id = text.toLong() }, enabled = (text.toLongOrNull() ?: 0) > 0) { Text("Открыть") }
                TextButton({ id = 0; text = "" }) { Text("Все пользователи") }
            }
            val path = if (id > 0) "/mod/users/$id/security-events" else "/admin/security-events"
            val subject = if (id > 0) "пользователя №$id" else "всех пользователей"
            if (desk.can("security.manage")) TextButton({
                desk.ask("Скрыть события $subject? Записи останутся в базе.", "security.manage", "$path/clear")
            }) { Text("Очистить журнал $subject") }
            DeskPage(desk, "$path?limit=50") { event ->
                DeskFields(event, "type" to "Событие", "user_id" to "Пользователь", "created_at" to "Когда",
                    "ip" to "Адрес", "user_agent" to "Устройство")
            }
        }
        DeskTab.Vulnerabilities -> DeskPage(desk, "/admin/vulnerability-reports?limit=30") { row ->
            val id = row.optLong("id")
            Text(row.field("title"), style = MaterialTheme.typography.titleMedium)
            DeskFields(row, "status" to "Статус", "created_at" to "Дата сообщения")
            var expanded by remember { mutableStateOf(false) }
            TextButton({ expanded = !expanded }) { Text(if (expanded) "Свернуть" else "Описание") }
            if (expanded) Text(row.field("description"))
            if (desk.can("security.manage") && id > 0) {
                val labels = mapOf("new" to "Новая", "triaged" to "В работе", "fixed" to "Исправлена", "rejected" to "Отклонена")
                DeskChoices(labels, row.field("status")) {
                    if (it != row.field("status")) desk.ask("Сменить статус заявки №$id на «" + labels[it] + "»?", "security.manage",
                        "/admin/vulnerability-reports/$id", deskBody("status" to it), "PATCH")
                }
            }
        }
        DeskTab.Audit -> {
            var mode by remember { mutableStateOf("current") }
            DeskChoices(mapOf("current" to "Действия", "archive" to "Архив", "moderation" to "Модерация", "check" to "Проверка"), mode) {
                mode = it
            }
            if (mode == "check") DeskLoad(desk, "/admin/audit/verify") { data ->
                DeskCard { DeskFields(data, "ok" to "Целостность", "checked" to "Проверено", "broken_at" to "Ошибка на записи") }
            } else {
                val path = when (mode) {
                    "archive" -> "/admin/audit?archive=1&limit=50"
                    "moderation" -> "/mod/log?limit=50"
                    else -> "/admin/audit?limit=50"
                }
                if (mode == "current") TextButton({ desk.ask("Очистить текущий журнал? Записи останутся доступны в архиве.",
                    "audit.read", "/admin/audit/clear") }) { Text("Очистить журнал") }
                DeskPage(desk, path) { row ->
                    Text(row.field("action"), style = MaterialTheme.typography.titleMedium)
                    DeskFields(row, "actor_id" to "Сотрудник", "moderator_id" to "Модератор", "actor_role" to "Роль",
                        "target" to "Объект", "target_type" to "Тип", "target_id" to "Номер", "status" to "Код ответа",
                        "created_at" to "Когда", "note" to "Комментарий")
                }
            }
        }
        DeskTab.Errors -> DeskPage(desk, "/error-groups") { row ->
            val fingerprint = row.field("fingerprint")
            Text(row.field("exception_type"), style = MaterialTheme.typography.titleMedium)
            DeskFields(row, "product" to "Продукт", "source" to "Источник", "component" to "Компонент", "occurrences" to "Событий",
                "first_seen" to "Впервые", "last_seen" to "Последний раз", "resolved_at" to "Решено")
            var show by remember { mutableStateOf(false) }
            if (row.strings("frames").isNotEmpty()) TextButton({ show = !show }) { Text(if (show) "Скрыть" else "Места в коде") }
            if (show) Text(row.strings("frames").joinToString("\n"), style = MaterialTheme.typography.bodySmall)
            if (desk.can("system.manage") && row.isNull("resolved_at") && fingerprint.matches(Regex("[a-f0-9]{16,128}")))
                TextButton({ desk.ask("Отметить ошибку «" + row.field("exception_type") + "» решённой?", "system.manage",
                    "/error-groups/$fingerprint/resolve") }) { Text("Отметить решённой") }
        }
        DeskTab.Finance -> PaymentsReport(desk)
        else -> DeskSystem(desk, tab)
    }
}

@Composable
private fun AudienceInsights(desk: Desk) {
    var days by remember { mutableStateOf(30) }
    DeskChoices(mapOf(7 to "Неделя", 30 to "30 дней", 90 to "90 дней"), days) { days = it }
    DeskLoad(desk, "/admin/audience?days=$days") { data ->
        val categories = mapOf("registration" to "Регистрации", "traffic" to "Источники", "departure" to "Причины ухода",
            "age" to "Возраст", "gender" to "Пол", "country" to "Страны", "region" to "Регионы", "city" to "Города",
            "sections" to "Разделы, мин", "platform" to "Платформы", "model" to "Устройства", "version" to "Версии", "os" to "ОС")
        var category by remember { mutableStateOf("registration") }
        DeskColumn {
            DeskCard {
                DeskFields(data, "total" to "Пользователи", "week" to "Активны за неделю", "month" to "Активны за месяц",
                    "mean_age" to "Средний возраст", "mean_minutes" to "В среднем, мин", "participating" to "Участвуют в аналитике")
            }
            Text("Структура аудитории", style = MaterialTheme.typography.titleLarge)
            DeskChoices(categories, category) { category = it }
            val rows = data.objectItems("groups").filter { it.field("kind") == category }
            val max = rows.maxOfOrNull { it.optInt("count") }?.coerceAtLeast(1) ?: 1
            if (rows.isEmpty()) Text("Нет данных")
            rows.forEach { row ->
                Text(row.field("label") + " · " + row.optInt("count"))
                LinearProgressIndicator(progress = { row.optInt("count").toFloat() / max }, modifier = Modifier.fillMaxWidth())
            }
            Text("Возвраты", style = MaterialTheme.typography.titleMedium)
            data.objectItems("retention").forEach { row ->
                Text("День " + row.field("n") + " · " + row.field("returned") + " из " + row.field("cohort"))
            }
            Text("По дням · активные / новые", style = MaterialTheme.typography.titleMedium)
            data.objectItems("series").asReversed().forEach { row ->
                Text(row.field("d") + " · " + row.field("active") + " / " + row.field("joined"))
            }
        }
    }
}

@Composable
private fun PaymentsReport(desk: Desk) {
    val labels = mapOf("" to "Все", "created" to "Создан", "pending" to "В ожидании", "succeeded" to "Оплачен",
        "canceled" to "Отмена", "error" to "Ошибка", "partially_refunded" to "Частичный возврат", "refunded" to "Возвращён")
    var status by remember { mutableStateOf("") }
    var days by remember { mutableIntStateOf(30) }
    var page by remember { mutableIntStateOf(1) }
    var text by remember { mutableStateOf("") }
    var search by remember { mutableStateOf("") }
    DeskChoices(mapOf(1 to "Сутки", 7 to "7 дней", 30 to "30 дней", 365 to "Год"), days) { days = it; page = 1 }
    DeskChoices(labels, status) { status = it; page = 1 }
    DeskInput("Пользователь или платёж", text, 120) { text = it }
    TextButton({ search = text.trim(); page = 1 }) { Text("Найти") }
    DeskLoad(desk, "/admin/finance?days=$days&page=$page&status=$status&q=" + Uri.encode(search)) { data ->
        val series = data.objectItems("series")
        val gross = series.sumOf { it.optLong("gross") }
        val refunds = series.sumOf { it.optLong("refunds") }
        DeskColumn {
            Text("Поступления " + BigDecimal.valueOf(gross, 2) + " ₽ · возвраты " + BigDecimal.valueOf(refunds, 2) + " ₽")
            Text("Заказов " + data.optInt("total"))
            data.objectItems("orders").forEach { row ->
                val id = row.field("id")
                DeskCard {
                    Text(id, style = MaterialTheme.typography.titleSmall)
                    Text("@" + row.field("username") + " · " + labels[row.field("status")].orEmpty())
                    Text(BigDecimal.valueOf(row.optLong("amount_kopecks"), 2).toString() + " ₽")
                    DeskFields(row, "coins" to "Монеты", "created_at" to "Когда", "receipt" to "Чек", "refund_state" to "Возврат")
                    if (row.field("provider_id").isNotBlank() && id.matches(Regex("[a-zA-Z0-9_-]{1,100}"))) {
                        TextButton({ desk.ask("Синхронизировать статус заказа $id с платёжной системой?", "finance.manage",
                            "/admin/finance/$id/sync") }) { Text("Проверить статус") }
                    }
                }
            }
            Row {
                if (page > 1) TextButton({ page-- }) { Text("Назад") }
                if (page * 25 < data.optInt("total")) TextButton({ page++ }) { Text("Далее") }
            }
            data.objectItems("events").forEach { row ->
                DeskCard { DeskFields(row, "payment_id" to "Заказ", "kind" to "Событие", "status" to "Статус", "observed_at" to "Дата") }
            }
        }
    }
}
