package com.socialnet.mobile

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.OpenDocument
import androidx.activity.result.contract.ActivityResultContracts.PickMultipleVisualMedia
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.*
import org.json.JSONObject

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun PostComposer(
    api: SocialnetApi, source: String = "", onClose: () -> Unit, onPublished: (JSONObject) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val sync = remember(context) { MobileSync.get(context) }
    var store by remember(api) { mutableStateOf<PersonalDraftStore?>(null) }
    var draft by remember(api) { mutableStateOf(PersonalPostDraft()) }
    var busy by remember { mutableStateOf(false) }
    var catalog by remember { mutableStateOf("") }
    var discard by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    var token by remember { mutableIntStateOf(0) }
    var dirty by remember { mutableStateOf(false) }
    val enabled = !busy && store != null
    fun change(value: PersonalPostDraft) {
        draft = value
        dirty = true
        error = ""
        status = ""
    }
    LaunchedEffect(api, token) {
        error = ""
        try {
            val owner = sync.cached().optJSONObject("user")?.optLong("id") ?: 0L
            check(owner > 0 && sync.api === api)
            val local = PersonalDraftStore(context, owner)
            val saved = local.read()
            draft = saved
            if (!saved.empty) status = "Черновик восстановлен на этом устройстве"
            store = local
            if (source.isNotBlank() && saved.source != source) {
                if (saved.empty) change(saved.copy(source = source))
                else error = "Сначала завершите или удалите сохранённый черновик, затем повторите репост."
            }
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { error = "Не удалось открыть черновик этого аккаунта." }
    }
    LaunchedEffect(store, draft, busy, dirty) {
        val local = store ?: return@LaunchedEffect
        if (busy || !dirty) return@LaunchedEffect
        val snapshot = draft
        delay(300)
        try {
            local.write(snapshot)
            if (snapshot == draft) {
                status = if (draft.empty) "" else "Черновик сохранён на устройстве"
                dirty = false
            }
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { status = "Автосохранение недоступно" }
    }
    fun close(remove: Boolean = false) {
        if (busy) return
        val local = store
        if (local == null || (!remove && !dirty)) { onClose(); return }
        busy = true
        scope.launch {
            try {
                local.write(if (remove) PersonalPostDraft() else draft)
                onClose()
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) {
                busy = false
                error = "Черновик не сохранён. Освободите место и повторите."
            }
        }
    }
    val picker = rememberLauncherForActivityResult(PickMultipleVisualMedia(POST_PHOTO_COUNT)) { selected ->
        if (selected.isNotEmpty() && enabled) {
            val next = draft.addPhotos(selected.map(Uri::toString).filter { it != draft.file })
            selected.filter { it.toString() in next.photos }.forEach { retainPostUri(context, it) }
            change(next)
            if (selected.any { it.toString() == draft.file }) error = "Этот файл уже прикреплён как документ."
            else if (next.photos.size > 0 && (next.photos + selected.map(Uri::toString)).distinct().size > POST_PHOTO_COUNT) {
                error = "В одну запись помещается 10 фотографий. Проверьте выбор перед публикацией."
            }
        }
    }
    val pickDocument = rememberLauncherForActivityResult(OpenDocument()) { uri ->
        if (uri != null && enabled) {
            busy = true
            scope.launch {
                try {
                    retainPostUri(context, uri)
                    val (name, size) = postFileInfo(context, uri)
                    if (uri.toString() in draft.photos) error = "Это фото уже выбрано."
                    else if (size == 0L || size > 50L * 1024 * 1024) error = "Выберите непустой документ до 50 МБ."
                    else change(draft.copy(file = uri.toString(), fileName = name, uploaded = draft.uploaded - draft.file))
                } catch (e: CancellationException) { throw e }
                catch (_: Exception) { error = "Не удалось открыть документ." }
                finally { busy = false }
            }
        }
    }
    val length = draft.message.postLength()
    val ready = enabled && draft.pollValid() && draft.scheduledValid(System.currentTimeMillis()) &&
        canPublishPost(draft.message, draft.hasMedia || draft.question != null, busy)
    fun publish() {
        val local = store ?: return
        if (!ready || busy) return
        busy = true
        error = ""
        scope.launch {
            suspend fun verifyOwner() {
                check(sync.api === api && sync.cached().optJSONObject("user")?.optLong("id") == local.owner)
            }
            suspend fun uploaded(uri: String, id: String) {
                draft = draft.copy(uploaded = draft.uploaded + (uri to id))
                dirty = true
                // Cache IDs after each file. A failed post can reuse prior successful uploads.
                local.write(draft)
            }
            try {
                verifyOwner()
                local.write(draft)
                // Decode and upload one file at a time, including when ten large photos are selected.
                for ((i, uri) in draft.photos.withIndex()) {
                    if (uri in draft.uploaded) continue
                    status = "Фото ${i + 1} из ${draft.photos.size}"
                    val image = preparePostPhoto(context, Uri.parse(uri))
                    image.preview.recycle()
                    verifyOwner()
                    uploaded(uri, api.upload("/media", "post.jpg", "image/jpeg", image.bytes).getString("id"))
                }
                if (draft.file.isNotBlank() && draft.file !in draft.uploaded) {
                    verifyOwner()
                    status = "Загрузка документа…"
                    uploaded(draft.file, uploadPostDocument(api, context, Uri.parse(draft.file)))
                }
                status = if (draft.scheduled == 0L) "Публикация…" else "Сохраняем расписание…"
                verifyOwner()
                if (!draft.scheduledValid(System.currentTimeMillis())) {
                    busy = false
                    status = ""
                    error = "Время изменилось. Укажите новую дату публикации."
                    return@launch
                }
                val created = api.request("/posts", draft.payload())
                check(created.optLong("id") > 0)
                // Once the server has accepted a post, a local cleanup failure must not retry it.
                withContext(NonCancellable) {
                    try { local.write(PersonalPostDraft()) }
                    catch (_: Exception) {
                        android.widget.Toast.makeText(context, "Запись принята. Старый черновик не удалось удалить.",
                            android.widget.Toast.LENGTH_LONG).show()
                    }
                }
                onPublished(created)
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) {
                status = ""
                error = when {
                    e is ApiFailure && e.status == 428 -> "Подтвердите актуальные условия на сайте SocialNet."
                    e is ApiFailure && e.status == 503 -> "Сервис временно недоступен. Попробуйте позже."
                    e is ApiFailure && e.status == 415 -> "Формат документа не поддерживается."
                    e is java.io.FileNotFoundException || e is SecurityException -> "Нет доступа к файлу. Уберите его и выберите заново."
                    e is java.io.IOException -> "Проверьте профиль или отложенные записи перед повторной отправкой."
                    else -> mobileOperationError(e)
                }
                busy = false
            }
        }
    }
    AlertDialog(onDismissRequest = { close() }, title = { Text("Создать пост") },
        text = {
            Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (store == null && error.isBlank()) LinearProgressIndicator(Modifier.fillMaxWidth())
                if (store == null && error.isNotBlank()) TextButton(onClick = { token++ }) { Text("Повторить") }
                SocialTextField(draft.text, { change(draft.copy(text = it)) }, Modifier.fillMaxWidth(), enabled = enabled,
                    label = { Text("Текст поста") }, placeholder = { Text("Что у вас нового?") },
                    minLines = 3, maxLines = 6, isError = length > POST_CHARACTER_LIMIT,
                    supportingText = { Text("$length / $POST_CHARACTER_LIMIT") })
                if (draft.source.isNotBlank()) PostAttachmentLabel(draft.source, enabled) { change(draft.copy(source = "")) }
                if (draft.photos.isNotEmpty()) PostPhotoStrip(draft, enabled, ::change)
                if (draft.file.isNotEmpty()) PostAttachmentLabel(draft.fileName, enabled) {
                    change(draft.copy(file = "", fileName = "", uploaded = draft.uploaded - draft.file))
                }
                if (draft.photos.isNotEmpty() && draft.videos.isNotEmpty())
                    Text("В карусели сначала идут фото, затем видео.", style = MaterialTheme.typography.bodySmall)
                draft.videos.forEachIndexed { index, video ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(onClick = {
                            change(draft.copy(videos = draft.videos.toMutableList().apply { add(index - 1, removeAt(index)) }))
                        }, enabled = enabled && index > 0) {
                            Icon(Icons.Outlined.KeyboardArrowUp, "Переместить видео выше")
                        }
                        PostAttachmentLabel("Видео · ${video.title}", enabled) { change(draft.copy(videos = draft.videos - video)) }
                    }
                }
                draft.songs.forEach { song -> PostAttachmentLabel(song.title, enabled) {
                    change(draft.copy(songs = draft.songs - song))
                } }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    AssistChip(onClick = { picker.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly)) },
                        enabled = enabled && draft.photos.size < POST_PHOTO_COUNT,
                        leadingIcon = { Icon(Icons.Outlined.Photo, null) }, label = { Text("Добавить фото") })
                    AssistChip(onClick = { pickDocument.launch(arrayOf("*/*")) }, enabled = enabled && draft.file.isEmpty(),
                        leadingIcon = { Icon(Icons.Outlined.AttachFile, null) }, label = { Text("Документ") })
                    AssistChip(onClick = { catalog = "video" }, enabled = enabled && draft.videos.size < 5,
                        leadingIcon = { Icon(Icons.Outlined.VideoLibrary, null) }, label = { Text("Видео") })
                    AssistChip(onClick = { catalog = "music" }, enabled = enabled && draft.songs.size < 10,
                        leadingIcon = { Icon(Icons.Outlined.MusicNote, null) }, label = { Text("Музыка") })
                    AssistChip(onClick = { change(draft.copy(question = "")) }, enabled = enabled && draft.question == null,
                        leadingIcon = { Icon(Icons.Outlined.Poll, null) }, label = { Text("Опрос") })
                    AssistChip(onClick = { pickPostDate(context, draft.scheduled) { change(draft.copy(scheduled = it)) } },
                        enabled = enabled, leadingIcon = { Icon(Icons.Outlined.Schedule, null) },
                        label = { Text(if (draft.scheduled == 0L) "Отложить" else "Изменить время") })
                }
                if (draft.scheduled != 0L) {
                    PostAttachmentLabel(postDateLabel(draft.scheduled), enabled) { change(draft.copy(scheduled = 0L)) }
                    if (!draft.scheduledValid(System.currentTimeMillis())) {
                        Text("Выберите дату от 30 секунд до года вперёд.", color = MaterialTheme.colorScheme.error)
                    }
                }
                if (draft.question != null) PostPollEditor(draft, enabled, ::change)
                Text("Кто увидит пост", style = MaterialTheme.typography.labelLarge)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    PostAudience.entries.forEach { option ->
                        FilterChip(selected = draft.audience == option, onClick = { change(draft.copy(audience = option)) },
                            enabled = enabled, label = { Text(option.label) })
                    }
                }
                if (enabled && !draft.empty) TextButton(onClick = { discard = true }) { Text("Удалить черновик") }
            }
        },
        confirmButton = {
            Column(horizontalAlignment = Alignment.End) {
                if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                if (status.isNotBlank()) Text(status, style = MaterialTheme.typography.bodySmall)
                if (error.isNotBlank()) Text(error, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    TextButton(enabled = !busy, onClick = { close() }) { Text(if (draft.empty) "Отмена" else "Закрыть") }
                    Button(enabled = ready, onClick = ::publish) {
                        Text(if (draft.scheduled != 0L) "Запланировать" else "Опубликовать")
                    }
                }
            }
        })
    if (catalog.isNotEmpty()) {
        val video = catalog == "video"
        PostMediaPicker(api, video, store?.owner ?: return, if (video) draft.videos else draft.songs, choose = {
            change(if (video) draft.copy(videos = draft.videos + it) else draft.copy(songs = draft.songs + it))
            catalog = ""
        }, close = { catalog = "" })
    }
    if (discard) AlertDialog(onDismissRequest = { discard = false },
        title = { Text("Удалить черновик с устройства?") },
        confirmButton = { TextButton(onClick = { discard = false; close(remove = true) }) { Text("Удалить") } },
        dismissButton = { TextButton(onClick = { discard = false }) { Text("Отмена") } })
}

@Composable
private fun PostAttachmentLabel(label: String, enabled: Boolean, remove: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis)
        IconButton(onClick = remove, enabled = enabled) { Icon(Icons.Outlined.Close, "Убрать вложение") }
    }
}
