package com.socialnet.mobile

import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import android.content.ClipData
import android.content.ClipboardManager
import android.os.PersistableBundle
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.SecureFlagPolicy
import java.util.UUID

private val workflowStates = mapOf("pending" to "Ожидает решения", "approved" to "Согласовано",
    "rejected" to "Отклонено", "cancelled" to "Отменено")
private val decisionLabels = mapOf("approve" to "Согласовать", "reject" to "Отклонить", "cancel" to "Отменить заявку")
private val triggers = mapOf("manual" to "Вручную", "interval" to "По расписанию", "webhook" to "Входящее событие")

internal fun allowedDecisions(run: JSONObject, user: Long, editor: Boolean): Set<String> {
    if (user <= 0 || run.field("status") != "pending" || !businessUUID.matches(run.field("id"))) return emptySet()
    val step = run.objectItems("steps").getOrNull(run.optInt("current_step", -1)) ?: return emptySet()
    return buildSet {
        if (step.optLong("approver_id") == user) {
            add("approve")
            add("reject")
        }
        if (editor || run.optLong("initiator_id") == user) add("cancel")
    }
}

private fun Map<Long, String>.member(id: Long) = this[id]?.let { "@$it" } ?: "Участник №$id"

@Composable
internal fun BusinessWorkflows(desk: Desk, initialCommunity: Long?) {
    var community by remember { mutableLongStateOf(initialCommunity ?: 0) }
    var query by remember { mutableStateOf("") }
    var editing by remember(community) { mutableStateOf<JSONObject?>(null) }
    var tab by remember(community) { mutableStateOf("flows") }
    var hook by remember(community) { mutableStateOf<WorkflowHook?>(null) }
    BackHandler(community > 0) {
        if (editing != null) editing = null
        else community = 0
    }
    hook?.let { WorkflowConnection(it) { hook = null } }
    if (community <= 0) {
        DeskInput("Найти сообщество", query, 100) { query = it }
        var pages by remember { mutableStateOf(listOf(0L)) }
        DeskLoad(desk, "/communities?limit=50&after=" + pages.last()) { data ->
            val rows = data.objectItems().filter { it.field("name").contains(query.trim(), true) }
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(vertical = 12.dp)) {
                if (rows.isEmpty()) item { Text("Сообществ нет. Для согласования нужно участие в сообществе.") }
                items(rows, key = { it.optLong("id") }) { group ->
                    DeskCard {
                        Text(group.field("name"), style = MaterialTheme.typography.titleMedium)
                        TextButton({
                            community = group.optLong("id")
                            desk.error = ""
                            desk.result = ""
                        }) { Text("Открыть сценарии") }
                    }
                }
                item {
                    val next = data.optLong("next_cursor")
                    Row {
                        if (pages.size > 1) TextButton({ pages = pages.dropLast(1) }) { Text("Предыдущие") }
                        if (next > 0 && next !in pages) TextButton({ pages = pages + next }) { Text("Следующие") }
                    }
                }
            }
        }
        return
    }
    val base = "/communities/$community"
    val draft = editing
    TextButton({
        if (draft != null) editing = null else community = 0
        desk.result = ""
        desk.error = ""
    }) { Text(if (draft != null) "К сценариям" else "Сменить сообщество №$community") }
    DeskLoad(desk, "$base/workflows", pollMs = if (draft == null) 15_000 else 0) { data ->
        val members = remember(data) { data.objectItems("members").associate { it.optLong("id") to it.field("username") } }
        val canEdit = data.optBoolean("can_edit")
        if (canEdit && draft != null) {
            WorkflowEditor(desk, base, draft, members, { editing = null }) { response ->
                editing = null
                val id = response.optLong("id")
                val token = response.field("trigger_token")
                if (id > 0 && token.isNotEmpty()) hook = WorkflowHook(id, token)
            }
            return@DeskLoad
        }
        DeskChoices(mapOf("flows" to "Сценарии", "runs" to "Заявки"), tab) {
            desk.result = ""
            tab = it
        }
        if (tab == "flows" && canEdit) Button({ editing = JSONObject() }) { Text("Создать сценарий") }
        val rows = data.objectItems(tab)
        key(tab) {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(bottom = 24.dp)) {
                if (rows.isEmpty()) item { Text(if (tab == "runs") "Пока нет заявок." else "Первый сценарий создаёт администратор сообщества.") }
                items(rows, key = { it.field("id") }) { row ->
                    DeskCard {
                        if (tab == "flows") {
                            val trigger = row.optJSONObject("trigger")
                            Text(row.field("name"), style = MaterialTheme.typography.titleLarge)
                            Text(when (trigger?.field("kind")) {
                                "interval" -> "По расписанию · интервал " + trigger.optInt("minutes") + " мин"
                                "webhook" -> "Автоматически по событию"
                                else -> "Ручной запуск"
                            }, color = MaterialTheme.colorScheme.primary)
                            if (trigger != null) DeskFields(trigger, "next_run_at" to "Следующий запуск", "last_error" to "Ошибка")
                            row.objectItems("steps").forEachIndexed { i, step ->
                                Text((i + 1).toString() + ". " + step.field("label") + " · " + members.member(step.optLong("approver_id")))
                            }
                            if (canEdit) TextButton({ editing = row }) { Text("Изменить") }
                            if (row.optBoolean("enabled")) WorkflowLaunch(desk, base, row) { tab = "runs" }
                            else Text("Выключен")
                        } else WorkflowReview(desk, base, row, members, canEdit)
                    }
                }
            }
        }
    }
}

@Composable
private fun WorkflowLaunch(desk: Desk, base: String, row: JSONObject, done: () -> Unit) {
    var expanded by remember { mutableStateOf(false) }
    var title by remember { mutableStateOf("") }
    var details by remember { mutableStateOf("") }
    val id = remember(title, details) { UUID.randomUUID().toString() }
    TextButton({ expanded = !expanded }) { Text(if (expanded) "Свернуть" else "Новая заявка") }
    if (expanded) {
        DeskInput("Тема заявки", title, 160) { title = it }
        DeskInput("Описание", details, 4000, 5) { details = it }
        Button({
            desk.ask("Запустить согласование «$title» по сценарию «" + row.field("name") + "»?", "", "$base/workflow-runs",
                deskBody("id" to id, "workflow_id" to row.optLong("id"), "title" to title.trim(),
                    "description" to details.trim())) { done() }
        }, enabled = title.isNotBlank()) { Text("Начать согласование") }
    }
}

@Composable
private fun WorkflowReview(desk: Desk, base: String, run: JSONObject, members: Map<Long, String>, canEdit: Boolean) {
    val id = run.field("id")
    val stepIndex = run.optInt("current_step", -1)
    val current = run.objectItems("steps").getOrNull(stepIndex)
    val choices = allowedDecisions(run, desk.actor.id, canEdit)
    val title = run.field("title")
    Text(title, style = MaterialTheme.typography.titleLarge)
    Text(members.member(run.optLong("initiator_id")) + " · " + workflowStates[run.field("status")].orEmpty(),
        color = MaterialTheme.colorScheme.primary)
    if (run.field("description").isNotEmpty()) Text(run.field("description"))
    if (run.field("status") == "pending" && current != null) {
        Text("Этап " + (stepIndex + 1) + " · " + current.field("label") + " · " + members.member(current.optLong("approver_id")))
    }
    run.objectItems("decisions").forEach { decision ->
        val state = when (decision.field("decision")) {
            "approve" -> "Согласовано"
            "reject" -> "Отклонено"
            else -> "Отменено"
        }
        Text(members.member(decision.optLong("actor_id")) + " · " + state + " · " + feedDate(decision.field("at")),
            style = MaterialTheme.typography.bodySmall)
        if (decision.field("comment").isNotBlank()) Text(decision.field("comment"))
    }
    if (choices.isNotEmpty()) {
        var comment by remember(id, stepIndex) { mutableStateOf("") }
        DeskInput("Комментарий", comment, 1000, 4) { comment = it }
        choices.forEach { action ->
            val label = decisionLabels.getValue(action)
            TextButton({
                desk.ask("$label «$title»?\n" + comment.trim(), "", "$base/workflow-runs/$id/decision",
                    deskBody("step" to stepIndex, "decision" to action, "comment" to comment.trim()))
            }) { Text(label) }
        }
    }
}

private data class ApprovalStep(val label: String, val user: Long)

@Composable
private fun WorkflowEditor(desk: Desk, base: String, draft: JSONObject, members: Map<Long, String>,
                           close: () -> Unit, saved: (JSONObject) -> Unit) {
    val id = draft.optLong("id")
    val initial = draft.optJSONObject("trigger") ?: JSONObject()
    val defaultMember = if (desk.actor.id in members) desk.actor.id else members.keys.firstOrNull() ?: 0L
    var enabled by remember { mutableStateOf(draft.optBoolean("enabled", true)) }
    var name by remember { mutableStateOf(draft.field("name")) }
    var kind by remember { mutableStateOf(initial.field("kind").ifBlank { "manual" }) }
    var minutes by remember { mutableStateOf(initial.field("minutes").ifBlank { "60" }) }
    var title by remember { mutableStateOf(initial.field("title").ifBlank { "Новая заявка" }) }
    var description by remember { mutableStateOf(initial.field("description")) }
    var replace by remember { mutableStateOf(false) }
    var steps by remember { mutableStateOf(draft.objectItems("steps").map {
        ApprovalStep(it.field("label"), it.optLong("approver_id"))
    }.ifEmpty { listOf(ApprovalStep("Согласование", defaultMember)) }) }
    fun modify(index: Int, step: ApprovalStep) {
        steps = steps.toMutableList().apply { this[index] = step }
    }
    fun move(from: Int, to: Int) {
        if (to in steps.indices) steps = steps.toMutableList().apply { add(to, removeAt(from)) }
    }
    val automatic = kind != "manual"
    val interval = minutes.toIntOrNull() ?: 0
    val valid = name.isNotBlank() && steps.size in 1..10 && steps.all { it.label.isNotBlank() && it.user in members } &&
        (!automatic || title.isNotBlank()) && (kind != "interval" || interval in 5..10_080)
    DeskColumn {
        Text(if (id > 0) "Редактирование сценария" else "Новый сценарий", style = MaterialTheme.typography.titleLarge)
        DeskInput("Название", name, 160) { name = it }
        DeskToggle("Сценарий включён", enabled) { enabled = it }
        DeskChoices(triggers, kind) { kind = it }
        if (kind == "interval") {
            DeskInput("Интервал от 5 до 10 080 минут", minutes, 5) { minutes = it.filter(Char::isDigit) }
            Text("Первый запуск через выбранный интервал. Пропущенные запуски объединятся в один.")
        }
        if (automatic) {
            DeskInput("Тема автоматической заявки", title, 160) { title = it }
            DeskInput("Описание", description, 4000, 4) { description = it }
            Text("Автозапуск от вашего имени прекратится при потере прав. До 20 запусков в час.")
        }
        if (kind == "webhook" && initial.field("kind") == "webhook") {
            DeskToggle("Заменить ключ и отключить старое подключение", replace) { replace = it }
        }
        steps.forEachIndexed { i, step ->
            DeskCard {
                Text("Этап " + (i + 1), style = MaterialTheme.typography.titleMedium)
                DeskInput("Название этапа", step.label, 160) { modify(i, step.copy(label = it)) }
                var choose by remember { mutableStateOf(false) }
                var search by remember { mutableStateOf("") }
                TextButton({ choose = !choose }) { Text("Согласующий · " + members.member(step.user)) }
                if (choose) {
                    DeskInput("Поиск по имени", search, 100) { search = it }
                    val matches = members.filterValues { it.contains(search.trim().removePrefix("@"), true) }
                    if (matches.size > 20) Text("Показаны первые 20. Уточните имя.")
                    if (matches.isEmpty()) Text("Нет участников")
                    matches.entries.take(20).forEach { (user, alias) ->
                        TextButton({ modify(i, step.copy(user = user)); choose = false }) { Text("@$alias") }
                    }
                }
                Row {
                    TextButton({ move(i, i - 1) }, enabled = i > 0) { Text("Выше") }
                    TextButton({ move(i, i + 1) }, enabled = i < steps.lastIndex) { Text("Ниже") }
                    TextButton({ steps = steps.filterIndexed { n, _ -> n != i } }, enabled = steps.size > 1) { Text("Убрать") }
                }
            }
        }
        OutlinedButton({ steps = steps + ApprovalStep("Согласование", defaultMember) }, enabled = steps.size < 10) {
            Text("Добавить этап")
        }
        Text("Изменения коснутся новых заявок. В начатых останется прежняя последовательность.")
        Button({
            val stages = JSONArray(steps.map { deskBody("label" to it.label.trim(), "approver_id" to it.user) })
            val trigger = deskBody("kind" to kind, "minutes" to interval, "title" to title.trim(),
                "description" to description.trim(), "rotate_token" to (kind == "webhook" && replace))
            val disconnect = initial.field("kind") == "webhook" && (kind != "webhook" || replace)
            val summary = "Сохранить сценарий «$name»?\n" + triggers[kind] + " · этапов " + steps.size +
                (if (enabled) " · включён" else " · выключен") +
                (if (disconnect) "\nСтарый ключ перестанет работать." else "")
            desk.ask(summary, "", "$base/workflows", deskBody("id" to id, "name" to name.trim(), "trigger" to trigger,
                "steps" to stages, "enabled" to enabled), onSuccess = saved)
        }, enabled = valid) { Text("Сохранить") }
        TextButton(close) { Text("Отмена") }
    }
}

// The server issues a one-time credential. Keep it in the active composition only.
private class WorkflowHook(val id: Long, val value: String)

@Composable
private fun WorkflowConnection(hook: WorkflowHook, dismiss: () -> Unit) {
    val context = LocalContext.current
    val address = BuildConfig.SERVER_URL.trimEnd('/') + "/api/v1/workflow-hooks/" + hook.id
    fun copy(value: String, sensitive: Boolean) {
        val clip = ClipData.newPlainText("SocialNet", value)
        if (sensitive) clip.description.extras = PersistableBundle().apply {
            putBoolean("android.content.extra.IS_SENSITIVE", true)
        }
        val ok = runCatching { requireNotNull(context.getSystemService(ClipboardManager::class.java)).setPrimaryClip(clip) }.isSuccess
        Toast.makeText(context, if (ok) "Скопировано" else "Не удалось скопировать", Toast.LENGTH_SHORT).show()
    }
    AlertDialog(onDismissRequest = {}, properties = DialogProperties(securePolicy = SecureFlagPolicy.SecureOn),
        title = { Text("Подключение события") },
        text = {
            DeskColumn {
                Text("Ключ позволяет запускать этот сценарий. Скопируйте его сейчас и храните в защищённом месте. После закрытия ключ недоступен.")
                Text(address, style = MaterialTheme.typography.bodySmall)
                TextButton({ copy(address, false) }) { Text("Скопировать адрес POST") }
                Text("Передайте ключ в заголовке Authorization по схеме Bearer, уникальный event_id — в теле JSON.")
                TextButton({ copy(hook.value, true) }) { Text("Скопировать ключ в буфер обмена") }
            }
        },
        confirmButton = { TextButton(dismiss) { Text("Закрыть") } })
}
