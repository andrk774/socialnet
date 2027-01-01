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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import java.time.LocalDate

@Composable
internal fun StaffTranslations(desk: Desk) {
    var language by remember { mutableStateOf("en") }
    var query by remember { mutableStateOf("") }
    DeskChoices(mapOf("en" to "Английский", "ru" to "Русский"), language) { language = it }
    DeskInput("Найти строку", query, 160) { query = it }
    val path = "/admin/localization/$language"
    DeskLoad(desk, path) { data ->
        val permissions = data.optJSONObject("permissions")
        val editable = permissions?.optBoolean("edit") == true && desk.can("localization.edit")
        val publish = permissions?.optBoolean("publish") == true && desk.can("localization.publish")
        val rows = data.objectItems().filter { row ->
            listOf("source", "value", "key").any { row.field(it).contains(query, true) }
        }
        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (rows.isEmpty()) item { Text("Строки не найдены") }
            items(rows, key = { it.field("key") }) { row ->
                val key = row.field("key")
                val url = "$path/" + Uri.encode(key)
                val revision = row.optLong("revision")
                val reviewed = revision > 0 && revision == row.optLong("reviewed_revision")
                val published = revision > 0 && revision == row.optLong("published_revision")
                var open by remember { mutableStateOf(false) }
                DeskCard {
                    Text(row.field("source"), style = MaterialTheme.typography.titleMedium)
                    Text(key + " · " + when {
                        published -> "Опубликовано"
                        reviewed -> "Проверено"
                        revision > 0 -> "Черновик"
                        else -> "Исходный текст"
                    }, style = MaterialTheme.typography.bodySmall)
                    TextButton({ open = !open }) { Text(if (open) "Свернуть" else "Открыть перевод") }
                    if (open) {
                        var text by remember { mutableStateOf(row.field("value")) }
                        val dirty = text != row.field("value")
                        if (editable) {
                            DeskInput("Перевод", text, 4000, 5) { text = it }
                            Button({ desk.ask("Сохранить черновик $language · $key?\n$text", "localization.edit",
                                url, deskBody("revision" to revision, "value" to text), "PUT")
                            }, enabled = text.isNotBlank() && (dirty || revision == 0L)) { Text("Сохранить черновик") }
                        } else Text(text)
                        if (publish && revision > 0 && !published && !dirty) {
                            val action = if (reviewed) "publish" else "review"
                            val label = if (reviewed) "Опубликовать" else "Подтвердить проверку"
                            TextButton({ desk.ask("$label · $language · $key?\n$text", "localization.publish",
                                "$url/$action", deskBody("revision" to revision)) }) { Text(label) }
                        }
                    }
                }
            }
        }
    }
}

private val noticeKinds = mapOf("fire" to "Пожарная опасность", "closure" to "Тропа закрыта",
    "flood" to "Паводок", "other" to "Внимание")

internal fun noticeArea(values: List<String>): List<Double>? {
    val box = values.mapNotNull { it.trim().replace(',', '.').toDoubleOrNull() }
    if (box.size != 4 || box.any { !it.isFinite() }) return null
    if (box[0] < -90 || box[2] > 90 || box[1] < -180 || box[3] > 180) return null
    if ((box[2] - box[0]) !in 0.0..5.0 || (box[3] - box[1]) !in 0.0..8.0) return null
    return box
}

@Composable
internal fun StaffNotices(desk: Desk) {
    var editor by remember(desk.revision) { mutableStateOf<JSONObject?>(null) }
    val draft = editor
    BackHandler(draft != null) { editor = null }
    if (draft == null) {
        Button({ editor = JSONObject() }) { Text("Новое предупреждение") }
        DeskPage(desk, "/notices?all=1") { row ->
            val id = row.optLong("id")
            val title = row.field("title")
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(row.field("body"))
            DeskFields(row, "starts_on" to "С", "ends_on" to "По", "source_url" to "Источник")
            Row {
                TextButton({ editor = row }) { Text("Изменить") }
                TextButton({ desk.ask("Удалить предупреждение «$title»?", "notices.manage", "/mod/notices/$id",
                    method = "DELETE") }) { Text("Удалить", color = MaterialTheme.colorScheme.error) }
            }
        }
    } else key(draft) {
        val id = draft.optLong("id")
        var kind by remember { mutableStateOf(draft.field("kind").ifBlank { "other" }) }
        var title by remember { mutableStateOf(draft.field("title")) }
        var body by remember { mutableStateOf(draft.field("body")) }
        var source by remember { mutableStateOf(draft.field("source_url")) }
        var start by remember { mutableStateOf(draft.field("starts_on").ifBlank { LocalDate.now().toString() }) }
        var end by remember { mutableStateOf(draft.field("ends_on")) }
        var bounds by remember { mutableStateOf(List(4) { draft.optJSONArray("bbox")?.optString(it).orEmpty() }) }
        val area = noticeArea(bounds)
        val datesValid = runCatching { val from = LocalDate.parse(start); end.isBlank() || LocalDate.parse(end) >= from }.getOrDefault(false)
        DeskColumn {
            DeskChoices(noticeKinds, kind) { kind = it }
            DeskInput("Заголовок", title, 200) { title = it }
            DeskInput("Подробности", body, 2000, 6) { body = it }
            DeskInput("Ссылка на источник", source, 500) { source = it }
            Text("Район до 5° по широте и до 8° по долготе")
            listOf("Широта от", "Долгота от", "Широта до", "Долгота до").forEachIndexed { i, label ->
                DeskInput(label, bounds[i], 25) { value -> bounds = bounds.toMutableList().apply { this[i] = value } }
            }
            DeskInput("Начало ГГГГ-ММ-ДД", start, 10) { start = it }
            DeskInput("Окончание или пусто до отмены", end, 10) { end = it }
            Button({
                if (area != null) desk.ask("Сохранить предупреждение «$title» для походов и маршрутов в указанном районе?",
                    "notices.manage", if (id > 0) "/mod/notices/$id" else "/mod/notices",
                    deskBody("title" to title.trim(), "kind" to kind, "body" to body.trim(), "source_url" to source.trim(),
                        "bbox" to JSONArray(area), "starts_on" to start, "ends_on" to (if (end.isBlank()) JSONObject.NULL else end)),
                    if (id > 0) "PATCH" else "POST")
            }, enabled = title.isNotBlank() && datesValid && area != null) { Text("Сохранить") }
            TextButton({ editor = null }) { Text("Отмена") }
        }
    }
}
