package com.socialnet.mobile

import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import android.content.ContentResolver
import android.provider.OpenableColumns
import android.util.Base64
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.net.URI
import java.util.UUID

internal val businessUUID = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
private val submissionLabels = mapOf("queued" to "В очереди", "retry" to "Повторим передачу",
    "blocked" to "Повторите передачу вручную", "done" to "Задача и файлы созданы")
private const val maxCombinedBytes = 4 * 1024 * 1024

internal fun publicSupportLink(value: String): Boolean {
    if (value.isEmpty()) return true
    if (value.toByteArray().size > 500 || value.any { it.isWhitespace() || it in "?#\\" }) return false
    return runCatching {
        val url = URI(value)
        url.scheme == "https" && url.userInfo == null && !url.host.isNullOrBlank() && url.port in -1..65535
    }.getOrDefault(false)
}

internal fun supportFileName(name: String) = name.isNotBlank() && name.length <= 160 && name.toByteArray().size <= 180 &&
    name !in setOf(".", "..") && name.none { it.isISOControl() || it in "/\\" }

private class FormFile(val name: String, val bytes: Int, val encoded: String)

private fun readFormFiles(resolver: ContentResolver, uris: List<Uri>, previous: List<FormFile>): List<FormFile> {
    require(uris.isNotEmpty() && uris.size + previous.size <= 5)
    val names = previous.map { it.name }.toMutableSet()
    var available = maxCombinedBytes - previous.sumOf { it.bytes }
    return previous + uris.map { uri ->
        require(uri.scheme == ContentResolver.SCHEME_CONTENT && available > 0)
        val name = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) cursor.getString(cursor.getColumnIndexOrThrow(OpenableColumns.DISPLAY_NAME)) else null
        }?.trim().orEmpty()
        require(supportFileName(name) && names.add(name))
        val bytes = requireNotNull(resolver.openInputStream(uri)).use { boundedSelection(it, available) }
        available -= bytes.size
        FormFile(name, bytes.size, Base64.encodeToString(bytes, Base64.NO_WRAP))
    }
}

@Composable
internal fun BusinessForms(desk: Desk, route: Uri) {
    val article = route.getQueryParameter("article").orEmpty().takeIf { it.matches(Regex("SN-[0-9]{3}")) }.orEmpty()
    val community = route.getQueryParameter("community")?.toLongOrNull()?.takeIf { it > 0 }
    val campaign = route.getQueryParameter("ad")?.toLongOrNull()?.takeIf { it > 0 }
    val suggested = when {
        article.isNotBlank() -> "Вопрос по статье $article"
        community != null -> "Вопрос в поддержку · сообщество №$community"
        campaign != null -> "Заявка по тестовой кампании №$campaign"
        else -> ""
    }
    var selected by remember { mutableStateOf(route.getQueryParameter("submission")?.lowercase()?.takeIf { businessUUID.matches(it) }) }
    var compose by remember { mutableStateOf(suggested.isNotBlank()) }
    val id = selected
    fun back() {
        selected = null
        compose = false
        desk.error = ""
    }
    BackHandler(id != null || compose) { back() }
    if (id != null || compose) TextButton({ back() }) { Text("К списку заявок") }
    if (id != null) {
        SubmissionDetails(desk, id)
        return
    }
    DeskLoad(desk, "/forms", if (compose) 0L else 10_000L) { inbox ->
        val enabled = inbox.optBoolean("enabled")
        if (!enabled) Text("Приём новых заявок временно отключён. История остаётся доступной.")
        if (compose && enabled) {
            SubmissionEditor(desk, suggested, article) { back() }
        } else {
            if (enabled) Button({ compose = true; desk.result = "" }) { Text("Новая заявка") }
            val rows = inbox.objectItems()
            Text(if (inbox.optBoolean("operator")) "Входящие и мои заявки" else "Мои заявки",
                style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(vertical = 8.dp))
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(bottom = 24.dp)) {
                if (rows.isEmpty()) item { Text("Здесь появятся заявки и результат передачи материалов.") }
                items(rows, key = { it.field("id") }) { row ->
                    val code = row.field("id")
                    val status = row.field("status")
                    DeskCard {
                        Text(row.field("title"), style = MaterialTheme.typography.titleLarge)
                        Text(feedDate(row.field("created_at")) + " · " + submissionLabels[status].orEmpty())
                        if (!row.isNull("answered_at")) Text("Есть ответ", color = MaterialTheme.colorScheme.primary)
                        if (row.field("last_error").isNotBlank()) Text(row.field("last_error"), color = MaterialTheme.colorScheme.error)
                        if (businessUUID.matches(code)) {
                            TextButton({ selected = code; desk.result = "" }) { Text("Открыть заявку") }
                            if (status in setOf("retry", "blocked")) {
                                TextButton({ desk.ask("Повторить передачу заявки «" + row.field("title") +
                                    "» и её файлов в Messenger и CloudBox?", "", "/forms/submissions/$code/retry")
                                }) { Text("Повторить передачу") }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SubmissionDetails(desk: Desk, id: String) {
    val path = "/forms/submissions/$id"
    val context = LocalContext.current
    DeskLoad(desk, path) { row ->
        DeskColumn {
            Text(row.field("title"), style = MaterialTheme.typography.titleLarge)
            Text(submissionLabels[row.field("status")].orEmpty(), color = MaterialTheme.colorScheme.primary)
            Text(row.field("text"))
            row.optJSONObject("context")?.let { details ->
                DeskFields(details, "build" to "Версия", "article" to "Статья", "link" to "Ссылка от автора")
            }
            row.optJSONObject("result")?.let { result ->
                mapOf("messenger_url" to "Открыть Messenger", "folder_url" to "Материалы в CloudBox").forEach { (key, label) ->
                    val address = result.field(key)
                    if (address.startsWith("https://")) TextButton({ openCheckedLink(context, address) }) { Text(label) }
                }
            }
            when {
                row.optBoolean("from_vk") -> Text("Заявка из VK. Ответить из SocialNet нельзя.")
                row.field("answer").isNotBlank() -> DeskCard {
                    Text("Ответ сотрудника", style = MaterialTheme.typography.titleMedium)
                    Text(row.field("answer"))
                    Text(feedDate(row.field("answered_at")))
                }
                row.optBoolean("operator") -> {
                    var answer by remember { mutableStateOf("") }
                    DeskInput("Ответ заявителю", answer, 4000, 6) { answer = it }
                    Button({ desk.ask("Передать ответ автору обращения?\n" + answer.trim(), "",
                        "$path/answer", deskBody("answer" to answer.trim()), "PUT")
                    }, enabled = answer.isNotBlank()) { Text("Ответить") }
                }
                else -> Text("Ответ сотрудника появится здесь.")
            }
        }
    }
}

@Composable
private fun SubmissionEditor(desk: Desk, initial: String, article: String, done: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var title by remember { mutableStateOf(initial) }
    var text by remember { mutableStateOf("") }
    var link by remember { mutableStateOf("") }
    var consent by remember { mutableStateOf(false) }
    var attachArticle by remember { mutableStateOf(article.isNotBlank()) }
    var files by remember { mutableStateOf(emptyList<FormFile>()) }
    var reading by remember { mutableStateOf(false) }
    var fileError by remember { mutableStateOf("") }
    val build = ("SocialNet Android " + BuildConfig.VERSION_NAME).replace(Regex("[^A-Za-z0-9 ._-]"), "_").take(60)
    val request = remember(title, text, link, attachArticle, files) { UUID.randomUUID().toString() }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        if (uris.isNotEmpty()) scope.launch {
            reading = true
            consent = false
            fileError = ""
            val existing = files
            try {
                files = withContext(Dispatchers.IO) { readFormFiles(context.contentResolver, uris, existing) }
            } catch (e: CancellationException) {
                throw e
            } catch (_: IllegalArgumentException) {
                fileError = "До пяти непустых файлов с разными именами, суммарно до 4 МиБ."
            } catch (_: Exception) {
                fileError = "Не удалось прочитать файлы. Выберите их ещё раз."
            } finally {
                reading = false
            }
        }
    }
    val linkValid = publicSupportLink(link.trim())
    DeskColumn {
        Text("Новая заявка", style = MaterialTheme.typography.titleLarge)
        DeskInput("Тема заявки", title, 160) { title = it }
        DeskInput("Что нужно сделать", text, 4000, 6) { text = it }
        Text(build, style = MaterialTheme.typography.bodySmall)
        if (article.isNotBlank()) DeskToggle("Приложить номер статьи $article", attachArticle) { attachArticle = it }
        DeskInput("Публичная HTTPS-ссылка (необязательно)", link, 500) { link = it }
        if (!linkValid) Text("Укажите ссылку без логина, параметров и фрагмента.", color = MaterialTheme.colorScheme.error)
        Text("До пяти файлов, вместе до 4 МиБ. Не прикладывайте коды доступа и пароли.")
        files.forEach { file ->
            Row {
                Text(file.name + " · " + ((file.bytes + 1023) / 1024) + " КиБ", Modifier.weight(1f))
                TextButton({ files = files - file; consent = false; fileError = "" }, enabled = !reading) { Text("Убрать") }
            }
        }
        if (fileError.isNotBlank()) Text(fileError, color = MaterialTheme.colorScheme.error)
        if (reading) LinearProgressIndicator(Modifier.fillMaxWidth())
        OutlinedButton({
            runCatching { picker.launch(arrayOf("*/*")) }.onFailure { fileError = "Выбор файлов недоступен" }
        }, enabled = files.size < 5 && !reading) { Text("Прикрепить файлы") }
        DeskToggle("Передать текст в Messenger и копии файлов в CloudBox. Копии сохранятся у получателя.", consent) { consent = it }
        Button({
            val payload = deskBody("id" to request, "title" to title.trim(), "text" to text.trim(), "consent" to consent,
                "context" to deskBody("build" to build, "article" to if (attachArticle) article else "", "link" to link.trim()),
                "files" to JSONArray(files.map { deskBody("name" to it.name, "data" to it.encoded) }))
            desk.ask("Отправить заявку «$title» в Messenger и копии файлов в CloudBox?\n" +
                files.joinToString("\n") { it.name }, "", "/forms/submissions", payload) {
                desk.result = "Заявка сохранена"
                done()
            }
        }, enabled = consent && title.isNotBlank() && text.isNotBlank() && linkValid && !reading) { Text("Отправить заявку") }
    }
}
