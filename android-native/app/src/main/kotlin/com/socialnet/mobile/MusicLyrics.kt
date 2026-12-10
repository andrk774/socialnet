package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

/** Lyrics have their own API; playlist/track responses do not contain the text. */
@Composable internal fun MusicLyrics(api: SocialnetApi, track: JSONObject) {
    val id = track.optString("id")
    var result by remember(id) { mutableStateOf<JSONObject?>(null) }
    var error by remember(id) { mutableStateOf("") }
    var loading by remember(id) { mutableStateOf(true) }
    var revision by remember(id) { mutableIntStateOf(0) }
    var editing by remember(id) { mutableStateOf(false) }
    var draft by remember(id) { mutableStateOf("") }
    var saving by remember(id) { mutableStateOf(false) }
    var saved by remember(id) { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val uriHandler = LocalUriHandler.current
    val path = "/tracks/${android.net.Uri.encode(id)}/lyrics"
    fun checked(value: JSONObject): JSONObject {
        check(value.opt("text") is String && value.opt("can_edit") is Boolean) { "Сервер вернул некорректный ответ с текстом песни" }
        return value
    }
    LaunchedEffect(id, revision) {
        result = null; loading = true; error = ""
        try { result = checked(api.request(path, allowOffline = false)) }
        catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = "Не удалось загрузить текст. ${mobileOperationError(e)}" }
        finally { loading = false }
    }
    Column(Modifier.fillMaxWidth().padding(vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(track.optString("title"), style = MaterialTheme.typography.titleLarge)
        Text(track.optString("artist").trim('\uFEFF'), style = MaterialTheme.typography.bodyMedium)
        if (loading) {
            LinearProgressIndicator(Modifier.fillMaxWidth())
            Text("Загружаем текст…")
        }
        if (error.isNotBlank()) {
            Text(error, color = MaterialTheme.colorScheme.error)
            if (!editing) TextButton(onClick = { revision++ }, enabled = !loading) { Text("Повторить загрузку текста") }
        }
        result?.let { lyrics ->
            if (editing) {
                OutlinedTextField(value = draft, onValueChange = { if (it.length <= 20000) draft = it },
                    label = { Text("Текст песни") }, enabled = !saving,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 220.dp, max = 360.dp))
                Text("Добавьте текст, который вы вправе публиковать. Переносы строк сохраняются.", style = MaterialTheme.typography.bodySmall)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(enabled = !saving, onClick = {
                        saving = true; error = ""
                        scope.launch {
                            try {
                                result = checked(api.update(path, JSONObject().put("text", draft)))
                                editing = false; saved = true
                            } catch (e: CancellationException) { throw e }
                            catch (e: Exception) { error = "Не удалось сохранить текст. ${mobileOperationError(e)}" }
                            finally { saving = false }
                        }
                    }) { Text(if (saving) "Сохраняем…" else "Сохранить текст") }
                    TextButton(enabled = !saving, onClick = { editing = false; error = "" }) { Text("Отмена") }
                }
            } else {
                val text = lyrics.getString("text")
                if (text.isBlank()) Text(when(lyrics.optString("lookup_status")) {
                    "instrumental" -> "Инструментальная композиция — без текста."
                    "not_found" -> "Текст песни не найден."
                    "missing_metadata" -> "Для поиска нужны название песни и исполнитель."
                    "unavailable" -> "Поиск текста временно недоступен. Попробуйте позже."
                    else -> "Текст этой песни пока не добавлен."
                })
                else SelectionContainer { Text(text, fontSize = 20.sp, lineHeight = 30.sp) }
                if (lyrics.optString("source") == "LRCLIB") TextButton(onClick = { uriHandler.openUri("https://lrclib.net") }) { Text("Источник: LRCLIB") }
                if (lyrics.optString("lookup_status") == "unavailable") TextButton(onClick = { revision++ }) { Text("Повторить поиск") }
                if (lyrics.getBoolean("can_edit")) TextButton(onClick = {
                    draft = text; editing = true; saved = false; error = ""
                }) { Text(if (text.isBlank()) "Добавить текст" else "Редактировать текст") }
                if (saved) Text("Текст сохранён.")
            }
        }
    }
}
