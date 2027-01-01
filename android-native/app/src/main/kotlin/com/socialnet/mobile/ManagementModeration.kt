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

private val moderationTargets = mapOf("post" to "posts", "comment" to "comments", "community" to "communities",
    "track" to "tracks", "video" to "videos", "document" to "documents", "companion" to "companions",
    "article" to "articles", "route_point" to "route-points", "route" to "routes", "review" to "reviews")

internal fun moderationTarget(report: JSONObject): String? {
    val type = moderationTargets[report.field("target_type")] ?: return null
    val id = report.field("target_uuid").ifBlank { report.field("target_id") }
    if ((id.toLongOrNull() ?: 0L) <= 0L && !Regex("[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}").matches(id)) return null
    return "/mod/$type/$id"
}

@Composable
internal fun Moderation(desk: Desk, tab: DeskTab) {
    var reportId by remember { mutableLongStateOf(0L) }
    var targetId by remember { mutableLongStateOf(0L) }
    var status by remember { mutableStateOf(if (tab == DeskTab.Verify) "pending" else "open") }
    BackHandler(reportId > 0) { reportId = 0 }
    if (reportId > 0) {
        TextButton({ reportId = 0 }) { Text("К списку жалоб") }
        Text("Чат по жалобе №$reportId · Доступ только для чтения записывается в журнал.",
            style = MaterialTheme.typography.bodySmall)
        DeskPage(desk, "/mod/reports/$reportId/conversation?limit=50") { msg ->
            if (msg.optLong("id") == targetId) Text("Сообщение жалобы", color = MaterialTheme.colorScheme.primary)
            Text(msg.field("author") + " · " + feedDate(msg.field("created_at")))
            Text(when {
                msg.optBoolean("deleted") -> "Сообщение удалено"
                msg.optBoolean("encrypted") -> "Зашифрованное сообщение"
                else -> msg.field("body").ifBlank { "Без текста" }
            })
            DeskFields(msg, "attachment_count" to "Вложения", "edited_at" to "Изменено")
        }
        return
    }
    when (tab) {
        DeskTab.Verify -> {
            DeskChoices(mapOf("pending" to "Заявки", "approved" to "Подтверждены",
                "rejected" to "Отказано", "revoked" to "Отозваны"), status) { status = it }
            DeskPage(desk, "/admin/verifications?status=$status&limit=30") { row ->
                val id = row.optLong("user_id")
                Text(row.field("name") + " · @" + row.field("username"), style = MaterialTheme.typography.titleMedium)
                DeskFields(row, "submitted_at" to "Дата заявки", "category" to "Категория", "reviewed_at" to "Рассмотрено")
                Text(row.field("statement"))
                Text(row.field("evidence_url"))
                if (row.field("reason").isNotBlank()) Text(row.field("reason"))
                if (id > 0 && id != desk.actor.id && status in setOf("pending", "approved")) {
                    var reason by remember { mutableStateOf("") }
                    DeskInput("Основание от 10 символов", reason, 1000, 4) { reason = it }
                    val choices = if (status == "pending") mapOf("approved" to "Подтвердить", "rejected" to "Отклонить")
                        else mapOf("revoked" to "Отозвать")
                    choices.forEach { (value, label) ->
                        TextButton({
                            desk.ask("$label верификацию пользователя №$id?\n" + reason.trim(), "verification.manage",
                                "/admin/verifications/$id", deskBody("status" to value, "reason" to reason.trim()), "PUT")
                        }, enabled = reason.trim().length >= 10) { Text(label) }
                    }
                }
            }
        }
        DeskTab.Appeals -> DeskPage(desk, "/mod/appeals") { row ->
            val id = row.optLong("id")
            Text("Апелляция по жалобе №$id", style = MaterialTheme.typography.titleMedium)
            DeskFields(row, "target_type" to "Материал", "created_at" to "Дата", "status" to "Статус")
            Text(row.field("reason"))
            Text("Решение · " + row.field("explanation"))
            Text("Апелляция · " + row.field("appeal"))
            var reply by remember { mutableStateOf("") }
            DeskInput("Ответ заявителю", reply, 1000, 4) { reply = it }
            mapOf("upheld" to "Подтвердить решение", "reopened" to "Отправить на повторную проверку").forEach { (value, label) ->
                TextButton({
                    desk.ask("$label по жалобе №$id?\n" + reply.trim(), "reports.resolve",
                        "/mod/reports/$id/review-appeal", deskBody("action" to value, "reply" to reply.trim()))
                }, enabled = reply.isNotBlank() && id > 0) { Text(label) }
            }
        }
        else -> {
            DeskChoices(mapOf("open" to "Открытые", "resolved" to "Решённые", "dismissed" to "Отклонённые"), status) { status = it }
            DeskPage(desk, "/mod/reports?status=$status&limit=50") { row ->
                val id = row.optLong("id")
                val type = row.field("target_type")
                val target = row.optJSONObject("target")
                val path = moderationTarget(row)
                val review = row.optJSONObject("review")
                Text("Жалоба №$id · " + feedDate(row.field("created_at")), style = MaterialTheme.typography.titleMedium)
                if (review?.optBoolean("urgent") == true) Text("Срочно", color = MaterialTheme.colorScheme.error)
                if (row.optBoolean("automatic")) Text("Автоматическая проверка")
                Text(row.field("reason"))
                review?.field("advice")?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                if (target != null) {
                    DeskFields(target, "title" to "Материал", "author" to "Автор", "hidden" to "Скрыт")
                    if (target.field("snippet").isNotBlank()) Text(target.field("snippet"))
                }
                if (row.field("submitted_excerpt").isNotBlank()) Text("Со слов заявителя · " + row.field("submitted_excerpt"))
                val open = row.field("status") == "open"
                if (open && type == "message" && id > 0) TextButton({
                    targetId = row.optLong("target_id")
                    reportId = id
                }) { Text("Контекст сообщения · доступ записывается") }
                if (open && id > 0 && desk.can("reports.resolve")) {
                    var note by remember { mutableStateOf("") }
                    var reply by remember { mutableStateOf("") }
                    DeskInput("Личный ответ заявителю", reply, 1000, 4) { reply = it }
                    DeskInput("Комментарий или причина блокировки", note, 1000, 4) { note = it }
                    val options = buildMap {
                        put("dismiss", "Отклонить")
                        if (desk.can("content.restrict") && path != null && target?.optBoolean("hidden") == false)
                            put("hide", "Скрыть материал")
                        if (desk.can("users.ban") && target != null && target.optLong("author_id") != desk.actor.id)
                            put("ban", "Заблокировать автора")
                    }
                    options.forEach { (value, label) ->
                        TextButton({
                            desk.ask("$label по жалобе №$id?\n" + note.trim() + "\nОтвет заявителю · " + reply.trim(), "reports.resolve",
                                "/mod/reports/$id/resolve", deskBody("action" to value,
                                    "note" to (if (value == "dismiss") "" else note.trim()), "explanation" to reply.trim()))
                        }, enabled = value != "ban" || note.isNotBlank()) { Text(label) }
                    }
                }
                if (!open && path != null && target != null && desk.can("content.restrict")) {
                    val hidden = target.optBoolean("hidden")
                    val label = if (hidden) "Вернуть материал" else "Скрыть материал"
                    TextButton({ desk.ask("$label по жалобе №$id?", "content.restrict", path + if (hidden) "/unhide" else "/hide") }) {
                        Text(label)
                    }
                }
            }
        }
    }
}

private val ticketStates = mapOf("open" to "Открыто", "triaged" to "Принято", "in_progress" to "В работе",
    "waiting" to "Ожидает ответа", "resolved" to "Решено", "closed" to "Закрыто")
private val ticketPriorities = mapOf("low" to "Низкий", "normal" to "Обычный", "high" to "Высокий", "critical" to "Критический")

@Composable
internal fun StaffTickets(desk: Desk, ticketId: Long?) {
    var id by remember { mutableLongStateOf(ticketId ?: 0L) }
    var assignee by remember { mutableStateOf("") }
    var priority by remember { mutableStateOf("") }
    var advanced by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf("") }
    var kind by remember { mutableStateOf("") }
    var text by remember { mutableStateOf("") }
    var query by remember { mutableStateOf("") }
    BackHandler(id > 0) { id = 0 }
    if (id == 0L) {
        DeskInput("Поиск обращений", text, 150) { text = it }
        Row {
            TextButton({ query = text.trim() }) { Text("Найти") }
            TextButton({ advanced = !advanced }) { Text(if (advanced) "Свернуть" else "Доп. фильтры") }
        }
        DeskChoices(mapOf("" to "Все статусы") + ticketStates, status) { status = it }
        DeskChoices(mapOf("" to "Все темы", "support" to "Помощь", "bug" to "Ошибки", "appeal" to "Апелляции"), kind) { kind = it }
        if (advanced) {
            DeskChoices(mapOf("" to "Все приоритеты") + ticketPriorities, priority) { priority = it }
            DeskChoices(mapOf("" to "Все исполнители", "0" to "Без назначения", desk.actor.id.toString() to "Мои"), assignee) { assignee = it }
        }
        val assigned = if (assignee.isEmpty()) "" else "&assignee_id=$assignee"
        DeskPage(desk, "/admin/tickets?status=$status&kind=$kind&priority=$priority&q=" + Uri.encode(query) + assigned) { row ->
            Text(row.field("subject"), style = MaterialTheme.typography.titleMedium)
            Text(ticketStates[row.field("status")].orEmpty() + " · " + ticketPriorities[row.field("priority")].orEmpty() + " приоритет")
            DeskFields(row, "updated_at" to "Изменено", "assignee_id" to "Ответственный")
            TextButton({ id = row.optLong("id") }) { Text("Обращение №" + row.optLong("id")) }
        }
        return
    }
    TextButton({ id = 0 }) { Text("Все обращения") }
    var after by remember(id) { mutableLongStateOf(0L) }
    val path = "/admin/tickets/$id"
    DeskLoad(desk, "$path?after=$after") { data ->
        val ticket = data.optJSONObject("ticket") ?: return@DeskLoad
        val permissions = data.optJSONObject("permissions") ?: return@DeskLoad
        val replyAllowed = permissions.optBoolean("reply") && desk.can("support.reply")
        val internalAllowed = permissions.optBoolean("internal") && desk.can("support.internal")
        fun change(label: String, key: String, value: Any) {
            desk.ask("$label для обращения №$id?", if (key == "status") "support.reply" else "support.assign",
                path, deskBody(key to value, "revision" to ticket.optLong("revision")), "PATCH")
        }
        DeskColumn {
            Text(ticket.field("subject"), style = MaterialTheme.typography.titleLarge)
            DeskFields(ticket, "owner_id" to "Автор", "assignee_id" to "Ответственный")
            if (replyAllowed) DeskChoices(ticketStates, ticket.field("status")) {
                if (it != ticket.field("status")) change("Установить статус «" + ticketStates[it] + "»", "status", it)
            }
            if (permissions.optBoolean("assign") && desk.can("support.assign")) {
                DeskChoices(ticketPriorities, ticket.field("priority")) {
                    if (it != ticket.field("priority")) change("Установить приоритет «" + ticketPriorities[it] + "»", "priority", it)
                }
                var assign by remember { mutableStateOf(false) }
                TextButton({ assign = !assign }) { Text("Назначить ответственного") }
                if (assign) DeskLoad(desk, "/admin/tickets/assignees") { list ->
                    val staff = list.objectItems().associate { it.optLong("id") to ("@" + it.field("username")) }
                    DeskChoices(mapOf(0L to "Без назначения") + staff, ticket.optLong("assignee_id")) {
                        change(if (it > 0) "Назначить " + staff[it] else "Снять назначение", "assignee_id", it)
                    }
                }
            }
            data.objectItems().forEach { msg ->
                DeskCard {
                    Text(when {
                        msg.optBoolean("internal") -> "Для сотрудников"
                        msg.optBoolean("staff") -> "Поддержка"
                        else -> "Заявитель"
                    } + " · " + feedDate(msg.field("created_at")), color = MaterialTheme.colorScheme.primary)
                    Text(msg.field("body"))
                }
            }
            if (after > 0) TextButton({ after = 0 }) { Text("В начало переписки") }
            if (data.optLong("next_cursor") > after) TextButton({ after = data.optLong("next_cursor") }) { Text("Следующие сообщения") }
            if (ticket.field("status") in setOf("resolved", "closed")) {
                Text("Для ответа сначала откройте обращение заново.")
            } else if (replyAllowed) {
                var body by remember { mutableStateOf("") }
                var privateNote by remember { mutableStateOf(false) }
                if (internalAllowed) DeskToggle("Только для сотрудников", privateNote) { privateNote = it }
                val label = if (privateNote) "Внутренний комментарий" else "Ответ заявителю"
                DeskInput(label, body, 5000, 6) { body = it }
                Button({
                    desk.ask("$label по обращению №$id\n" + body.trim(), if (privateNote) "support.internal" else "support.reply",
                        path, deskBody("message" to body.trim(), "internal" to privateNote))
                }, enabled = body.isNotBlank()) { Text(if (privateNote) "Добавить комментарий" else "Отправить") }
            }
        }
    }
}
