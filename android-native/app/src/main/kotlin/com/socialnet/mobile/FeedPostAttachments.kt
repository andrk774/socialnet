package com.socialnet.mobile

import android.content.Context
import android.net.Uri
import android.webkit.MimeTypeMap
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.CreateDocument
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.RoundedCornerShape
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
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException

@Composable
internal fun FeedCarousel(
    api: SocialnetApi, photos: List<JSONObject>, videos: List<JSONObject>, video: @Composable (Int, JSONObject, Boolean) -> Unit
) {
    val count = photos.size + videos.size
    val pager = rememberPagerState(pageCount = { count })
    var open by remember { mutableStateOf<Int?>(null) }
    open?.takeIf { it in photos.indices }?.let { PhotoViewer(api, photos, it) { open = null } }
    Box(Modifier.fillMaxWidth().aspectRatio(1f)) {
        HorizontalPager(state = pager, modifier = Modifier.fillMaxSize()) { index ->
            if (index < photos.size) {
                val photo = photos[index]
                val url = photo.optString("thumb_url").takeIf { !it.isNullOrBlank() && it != "null" } ?: photo.optString("url")
                RemoteArtwork(api, url, Modifier.fillMaxSize().clickable(
                    onClickLabel = "Открыть фото ${index + 1} из ${photos.size}"
                ) { open = index }, fit = true)
            } else {
                val i = index - photos.size
                video(i, videos[i], pager.settledPage == index && open == null)
            }
        }
        Surface(Modifier.align(Alignment.TopEnd).padding(12.dp), shape = RoundedCornerShape(14.dp),
            color = androidx.compose.ui.graphics.Color.Black.copy(alpha = .65f),
            contentColor = androidx.compose.ui.graphics.Color.White) {
            Text("${pager.currentPage + 1} / $count", Modifier.padding(horizontal = 12.dp, vertical = 5.dp))
        }
    }
}

@Composable
internal fun FeedPostAttachments(api: SocialnetApi, post: JSONObject, onVote: (JSONObject) -> Unit) {
    val context = LocalContext.current
    val id = post.optLong("id")
    val songs = post.objectItems("tracks")
    val documents = post.objectItems("documents")
    val poll = post.optJSONObject("poll")
    if (poll == null && songs.isEmpty() && documents.isEmpty()) return
    Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp)) {
        poll?.let { PostPoll(api, id, it, onVote) }
        songs.forEachIndexed { index, song ->
            FilledTonalButton(onClick = {
                val session = MusicSession.get(context)
                if (session.current?.optString("id") == song.optString("id")) session.toggle()
                else session.start(songs, index, source = "Музыка из записи")
            }, modifier = Modifier.fillMaxWidth()) {
                Icon(Icons.Outlined.MusicNote, null)
                Text(listOf(song.optString("artist"), song.optString("title")).filter(String::isNotBlank).joinToString(" · "),
                    Modifier.weight(1f).padding(start = 8.dp), maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        for (doc in documents) key(doc.optString("id")) { FeedDocument(api, doc) }
    }
}

@Composable
private fun PostPoll(api: SocialnetApi, id: Long, poll: JSONObject, onVote: (JSONObject) -> Unit) {
    val scope = rememberCoroutineScope()
    val mine = poll.optJSONArray("my_votes") ?: JSONArray()
    val voted = mine.length() > 0
    val multiple = poll.optBoolean("multiple")
    val closed = poll.optBoolean("closed")
    var selected by remember(id, poll) { mutableStateOf(List(mine.length()) { mine.getLong(it) }.toSet()) }
    var pending by remember(id) { mutableStateOf(false) }
    var error by remember(id) { mutableStateOf("") }
    ElevatedCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(12.dp)) {
            Text(poll.optString("question"), style = MaterialTheme.typography.titleMedium)
            Text((if (poll.optBoolean("anonymous")) "Анонимный" else "Открытый") +
                (if (multiple) " · Несколько ответов" else " · Один ответ"), style = MaterialTheme.typography.bodySmall)
            poll.objectItems("options").forEach { choice ->
                val option = choice.getLong("id")
                Row(Modifier.fillMaxWidth().heightIn(min = 46.dp).clickable(enabled = !closed && !pending && !voted) {
                    selected = if (!multiple) setOf(option) else if (option in selected) selected - option else selected + option
                }, verticalAlignment = Alignment.CenterVertically) {
                    if (multiple) Checkbox(option in selected, null)
                    else RadioButton(option in selected, null)
                    Text(choice.optString("text"), Modifier.weight(1f).padding(horizontal = 8.dp))
                    if (!choice.isNull("votes")) Text(choice.getInt("votes").toString())
                }
            }
            Text("Проголосовали · ${poll.optInt("voters_count")}", style = MaterialTheme.typography.bodySmall)
            if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
            if (closed) Text("Опрос завершён")
            else TextButton(enabled = !pending && (voted || selected.isNotEmpty()), onClick = {
                pending = true
                scope.launch {
                    try {
                        val path = "/posts/$id/poll/votes"
                        onVote(if (voted) api.update(path, JSONObject(), "DELETE")
                            else api.request(path, JSONObject().put("option_ids", JSONArray(selected.toList()))))
                        error = ""
                    } catch (e: CancellationException) { throw e }
                    catch (e: Exception) { error = mobileOperationError(e) }
                    finally { pending = false }
                }
            }) { Text(if (voted) "Отозвать голос" else "Проголосовать") }
        }
    }
}

@Composable
internal fun FeedDocument(api: SocialnetApi, doc: JSONObject) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val title = doc.optString("title").ifBlank { "Документ" }
    val ext = doc.optString("ext").trimStart('.')
    val mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext.lowercase()) ?: "application/octet-stream"
    var pending by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf("") }
    val picker = rememberLauncherForActivityResult(CreateDocument(mime)) { uri ->
        if (uri != null) {
            pending = true
            scope.launch {
                try {
                    savePostFile(api, context, doc, uri)
                    notice = "Документ сохранён"
                } catch (e: CancellationException) { throw e }
                catch (e: Exception) { notice = "Не удалось сохранить документ. Проверьте доступ и свободное место." }
                finally { pending = false }
            }
        }
    }
    OutlinedButton(enabled = !pending, onClick = {
        picker.launch(if (ext.isBlank() || title.endsWith(".$ext", true)) title else "$title.$ext")
    }, modifier = Modifier.fillMaxWidth()) {
        Icon(Icons.Outlined.Download, "Сохранить документ")
        Text(title, Modifier.weight(1f).padding(start = 8.dp), maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
    if (pending) LinearProgressIndicator(Modifier.fillMaxWidth())
    else if (notice.isNotBlank()) Text(notice, style = MaterialTheme.typography.bodySmall)
}

private suspend fun savePostFile(api: SocialnetApi, context: Context, doc: JSONObject, uri: Uri) = withContext(Dispatchers.IO) {
    val path = "/api/v1/documents/${java.util.UUID.fromString(doc.getString("id"))}/download"
    val expected = doc.getLong("size")
    require(expected in 1L..100L * 1024 * 1024)
    suspend fun download(refresh: Boolean): okhttp3.Response {
        val request = Request.Builder().url(BuildConfig.SERVER_URL.trimEnd('/') + path)
            .apply { api.mediaHeaders(path, refresh).forEach { (k, v) -> header(k, v) } }.build()
        return api.networkClient().newCall(request).execute()
    }
    var initial = download(false)
    if (initial.code == 401) {
        initial.close()
        initial = download(true)
    }
    initial.use { response ->
        if (!response.isSuccessful) throw IOException()
        val stream = context.contentResolver.openOutputStream(uri, "wt") ?: throw IOException()
        stream.use {
            val input = response.body.byteStream()
            val buffer = ByteArray(64 * 1024)
            var count = 0L
            while (true) {
                currentCoroutineContext().ensureActive()
                val n = input.read(buffer)
                if (n < 0) break
                count += n
                check(count <= expected)
                stream.write(buffer, 0, n)
            }
            check(count == expected)
        }
    }
}
