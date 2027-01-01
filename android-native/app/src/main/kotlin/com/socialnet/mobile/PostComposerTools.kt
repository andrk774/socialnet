package com.socialnet.mobile

import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.Instant
import java.time.format.DateTimeFormatter

private suspend fun postThumb(context: Context, uri: String): Bitmap? = withContext(Dispatchers.IO) {
    val resolver = context.contentResolver
    val src = Uri.parse(uri)
    val info = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    resolver.openInputStream(src)?.use { BitmapFactory.decodeStream(it, null, info) }
    val sample = artworkSampleSize(info.outWidth, info.outHeight, 180)
    resolver.openInputStream(src)?.use {
        BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
    }
}

@Composable
internal fun PostPhotoStrip(draft: PersonalPostDraft, enabled: Boolean, change: (PersonalPostDraft) -> Unit) {
    val context = LocalContext.current
    LazyRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        itemsIndexed(draft.photos, key = { _, uri -> uri }) { index, uri ->
            var thumb by remember(uri) { mutableStateOf<Bitmap?>(null) }
            var loading by remember(uri) { mutableStateOf(true) }
            LaunchedEffect(uri) {
                try { thumb = postThumb(context, uri) }
                catch (e: CancellationException) { throw e }
                catch (_: Exception) { thumb = null }
                finally { loading = false }
            }
            Column(Modifier.width(150.dp).clip(RoundedCornerShape(16.dp))
                .background(MaterialTheme.colorScheme.surfaceContainerHigh)) {
                Box(Modifier.fillMaxWidth().height(125.dp), contentAlignment = Alignment.Center) {
                    val bitmap = thumb
                    when {
                        bitmap != null -> Image(bitmap.asImageBitmap(), "Фото для публикации",
                            Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                        loading -> CircularProgressIndicator(Modifier.size(24.dp))
                        else -> Text(if (uri in draft.uploaded) "Загружено" else "Выберите фото заново",
                            Modifier.padding(12.dp), style = MaterialTheme.typography.labelLarge)
                    }
                    Surface(Modifier.align(Alignment.TopStart).padding(6.dp), shape = RoundedCornerShape(8.dp)) {
                        Text("${index + 1} / ${draft.photos.size}", Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                            style = MaterialTheme.typography.labelMedium)
                    }
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                    IconButton(onClick = { change(draft.movePhoto(index, index - 1)) }, enabled = enabled && index > 0) {
                        Icon(Icons.Outlined.ChevronLeft, "Переместить фото влево")
                    }
                    IconButton(onClick = { change(draft.copy(photos = draft.photos - uri, uploaded = draft.uploaded - uri)) },
                        enabled = enabled) { Icon(Icons.Outlined.Close, "Убрать фото") }
                    IconButton(onClick = { change(draft.movePhoto(index, index + 1)) },
                        enabled = enabled && index < draft.photos.lastIndex) {
                        Icon(Icons.Outlined.ChevronRight, "Переместить фото вправо")
                    }
                }
            }
        }
    }
}

@Composable
internal fun PostPollEditor(draft: PersonalPostDraft, enabled: Boolean, change: (PersonalPostDraft) -> Unit) {
    SocialTextField(draft.question.orEmpty(), { change(draft.copy(question = it.take(255))) },
        Modifier.fillMaxWidth(), enabled = enabled, label = { Text("Вопрос") })
    draft.options.forEachIndexed { index, value ->
        Row(verticalAlignment = Alignment.CenterVertically) {
            SocialTextField(value, { next ->
                change(draft.copy(options = draft.options.toMutableList().apply { this[index] = next.take(100) }))
            }, Modifier.weight(1f), enabled = enabled, label = { Text("Вариант ${index + 1}") })
            if (draft.options.size > 2) IconButton(enabled = enabled, onClick = {
                change(draft.copy(options = draft.options.toMutableList().apply { removeAt(index) }))
            }) { Icon(Icons.Outlined.Close, "Убрать вариант ${index + 1}") }
        }
    }
    if (draft.options.size < 10) TextButton(enabled = enabled, onClick = {
        change(draft.copy(options = draft.options + ""))
    }) { Text("Добавить вариант") }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Checkbox(draft.anonymous, { change(draft.copy(anonymous = it)) }, enabled = enabled)
        Text("Анонимный опрос")
    }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Checkbox(draft.multiple, { change(draft.copy(multiple = it)) }, enabled = enabled)
        Text("Несколько ответов")
    }
    if (!draft.pollValid()) Text("Заполните вопрос и от 2 до 10 разных ответов.", style = MaterialTheme.typography.bodySmall)
    TextButton(enabled = enabled, onClick = {
        change(draft.copy(question = null, options = listOf("", "")))
    }) { Text("Убрать опрос") }
}

@Composable
internal fun PostMediaPicker(api: SocialnetApi, video: Boolean, owner: Long, selected: List<DraftMedia>, choose: (DraftMedia) -> Unit, close: () -> Unit) {
    var query by remember { mutableStateOf("") }
    var rows by remember { mutableStateOf<List<DraftMedia>?>(null) }
    var error by remember { mutableStateOf("") }
    var token by remember { mutableIntStateOf(0) }
    var upload by remember { mutableStateOf(false) }
    var before by remember { mutableStateOf<String?>(null) }
    var cursor by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    if (upload) MediaUploadDialog(api, "video", onClose = { upload = false },
        onDone = { upload = false; before = null; token++ })
    LaunchedEffect(api, token) {
        busy = true
        error = ""
        try {
            val url = if (video) "/users/$owner/videos?limit=30" + (before?.let { "&before=" + Uri.encode(it) } ?: "")
                else "/music/catalog"
            val page = api.request(url, allowOffline = false)
            cursor = if (video) page.pageCursor() else null
            val addedRows = page.objectItems().mapNotNull {
                if (video && it.optString("status") != "ready") return@mapNotNull null
                val id = it.optString("id").takeIf { key -> key.isNotBlank() } ?: return@mapNotNull null
                DraftMedia(id, listOf(it.optString("artist"), it.optString("title")).filter(String::isNotBlank)
                    .joinToString(" · ").ifBlank { "Без названия" })
            }
            rows = ((if (before == null) emptyList() else rows.orEmpty()) + addedRows).distinctBy { it.id }
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = mobileOperationError(e) }
        finally { busy = false }
    }
    AlertDialog(onDismissRequest = close, title = { Text(if (video) "Мои видео" else "Музыка") }, text = {
        Column {
            if (video) {
                Row {
                    TextButton(enabled = !busy, onClick = { upload = true }) { Text("Загрузить") }
                    TextButton(enabled = !busy, onClick = { before = null; token++ }) { Text("Обновить") }
                }
                Text("Выберите готовое видео. После обработки обновите список.", style = MaterialTheme.typography.bodySmall)
            }
            SocialTextField(query, { query = it }, Modifier.fillMaxWidth(), singleLine = true, label = { Text(if (video) "Название видео" else "Трек или исполнитель") })
            when {
                error.isNotBlank() -> { Text(error); TextButton(onClick = { token++ }) { Text("Повторить") } }
                rows == null -> LinearProgressIndicator(Modifier.fillMaxWidth())
                else -> {
                    val tracks = rows.orEmpty().filter { it.title.contains(query.trim(), ignoreCase = true) }
                    if (tracks.isEmpty()) Text(if (video) "Нет подходящих видео" else "Нет подходящих треков", Modifier.padding(vertical = 14.dp))
                    LazyColumn(Modifier.fillMaxWidth().heightIn(max = 350.dp)) {
                        if (cursor != null) item {
                            TextButton(enabled = !busy, onClick = { before = cursor; token++ }) { Text("Загрузить ещё") }
                        }
                        items(tracks, key = { it.id }) { song ->
                            val added = selected.any { it.id == song.id }
                            TextButton(onClick = { choose(song) }, enabled = !added, modifier = Modifier.fillMaxWidth()) {
                                Text(song.title, Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis)
                                Icon(if (added) Icons.Outlined.Check else Icons.Outlined.Add, null)
                            }
                        }
                    }
                }
            }
        }
    }, confirmButton = { TextButton(onClick = close) { Text("Закрыть") } })
}

internal fun postDateLabel(at: Long): String = Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault())
    .format(DateTimeFormatter.ofPattern("dd.MM.yyyy · HH:mm z"))

internal fun pickPostDate(context: Context, at: Long, choose: (Long) -> Unit) {
    val start = if (at > System.currentTimeMillis()) Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault())
        else ZonedDateTime.now().plusHours(1)
    DatePickerDialog(context, { _, year, month, day ->
        TimePickerDialog(context, { _, hour, minute ->
            choose(LocalDate.of(year, month + 1, day).atTime(hour, minute)
                .atZone(ZoneId.systemDefault()).toInstant().toEpochMilli())
        }, start.hour, start.minute, true).show()
    }, start.year, start.monthValue - 1, start.dayOfMonth).apply {
        datePicker.minDate = System.currentTimeMillis()
        datePicker.maxDate = System.currentTimeMillis() + 31_536_000_000L
    }.show()
}
