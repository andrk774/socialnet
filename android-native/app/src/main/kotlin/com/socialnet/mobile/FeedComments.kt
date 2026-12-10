package com.socialnet.mobile

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

/** Shared by the feed, profiles and clips. Writes never depend on a subsequent refresh. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable fun FeedComments(api: SocialnetApi, post: JSONObject, onClose: () -> Unit, onAdded: () -> Unit) {
    val id = post.getLong("id")
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    var rows by remember(id) { mutableStateOf(emptyList<JSONObject>()) }
    var cursor by remember(id) { mutableStateOf<String?>(null) }
    var loaded by remember(id) { mutableStateOf(false) }
    var loading by remember(id) { mutableStateOf(false) }
    var sending by remember(id) { mutableStateOf(false) }
    var error by remember(id) { mutableStateOf("") }
    var draft by remember(id) { mutableStateOf("") }
    var me by remember(id) { mutableStateOf(JSONObject()) }
    var replyTo by remember(id) { mutableStateOf<JSONObject?>(null) }
    var replies by remember(id) { mutableStateOf(mapOf<Long, List<JSONObject>>()) }
    var replyCursors by remember(id) { mutableStateOf(mapOf<Long, String?>()) }
    var expanded by remember(id) { mutableStateOf(setOf<Long>()) }
    var pending by remember(id) { mutableStateOf(setOf<Long>()) }
    var count by remember(id) { mutableIntStateOf(post.optInt("comments_count")) }

    fun load() {
        if (loading) return
        loading = true
        scope.launch {
            try {
                error = ""
                val page = api.request("/posts/$id/comments?limit=30" + (cursor?.let { "&after=$it" } ?: ""), allowOffline = false)
                rows = (rows + page.objectItems()).distinctBy { it.getLong("id") }
                cursor = page.pageCursor()
                loaded = true
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = mobileOperationError(e) }
            finally { loading = false }
        }
    }
    fun loadReplies(root: Long) {
        if (root in pending) return
        pending = pending + root
        scope.launch {
            try {
                error = ""
                val page = api.request("/comments/$root/replies?limit=30" + (replyCursors[root]?.let { "&after=$it" } ?: ""), allowOffline = false)
                replies = replies + (root to (replies[root].orEmpty() + page.objectItems()).distinctBy { it.getLong("id") })
                replyCursors = replyCursors + (root to page.pageCursor())
                expanded = expanded + root
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = mobileOperationError(e) }
            finally { pending = pending - root }
        }
    }
    fun like(comment: JSONObject) {
        val commentId = comment.getLong("id")
        if (commentId in pending) return
        pending = pending + commentId
        scope.launch {
            try {
                error = ""
                val liked = comment.optString("my_reaction") == "like"
                if (liked) api.update("/comments/$commentId/reactions", JSONObject(), "DELETE")
                else api.request("/comments/$commentId/reactions", JSONObject().put("reaction", "like"))
                val updated = JSONObject(comment.toString())
                    .put("my_reaction", if (liked) JSONObject.NULL else "like")
                    .put("likes_count", (comment.optInt("likes_count") + if (liked) -1 else 1).coerceAtLeast(0))
                rows = rows.map { if (it.getLong("id") == commentId) updated else it }
                replies = replies.mapValues { (_, list) -> list.map { if (it.getLong("id") == commentId) updated else it } }
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = mobileOperationError(e) }
            finally { pending = pending - commentId }
        }
    }
    fun send() {
        if (sending || draft.isBlank()) return
        sending = true
        val text = draft.trim()
        val target = replyTo
        scope.launch {
            var addedIndex = -1
            var acknowledged = false
            try {
                error = ""
                val body = JSONObject().put("text", text)
                target?.let { body.put("reply_to_id", it.getLong("id")) }
                val result = api.request("/posts/$id/comments", body)
                val root = target?.let { if (it.isNull("parent_id")) it.getLong("id") else it.getLong("parent_id") }
                val added = JSONObject(result.toString()).put("text", text).put("author", me)
                    .put("created_at", java.time.Instant.now().toString()).put("likes_count", 0)
                    .put("parent_id", root ?: JSONObject.NULL)
                target?.optJSONObject("author")?.let { added.put("reply_to", it) }
                if (root == null) rows = rows + added
                else {
                    replies = replies + (root to (replies[root].orEmpty() + added))
                    expanded = expanded + root
                    rows = rows.map { if (it.getLong("id") == root) JSONObject(it.toString()).put("replies_count", it.optInt("replies_count") + 1) else it }
                }
                // Clear only after the server acknowledged the write. Do not re-POST on a read failure.
                draft = ""
                replyTo = null
                count++
                acknowledged = true
                addedIndex = if (root == null) rows.lastIndex else rows.indexOfFirst { it.getLong("id") == root }
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = mobileOperationError(e) }
            finally { sending = false }
            // Refreshing the parent or scrolling cannot turn an acknowledged comment into a failed send.
            if (acknowledged) {
                try { onAdded() }
                catch (e: CancellationException) { throw e }
                catch (_: Exception) { /* The new comment is already visible in this sheet. */ }
                if (addedIndex >= 0) listState.animateScrollToItem(addedIndex)
            }
        }
    }
    LaunchedEffect(id) {
        load()
        try { me = api.request("/users/me") }
        catch (e: CancellationException) { throw e }
        catch (_: Exception) { me = JSONObject().put("first_name", "Вы") }
    }

    ModalBottomSheet(
        onDismissRequest = onClose,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = MaterialTheme.colorScheme.surface,
        shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
    ) {
        Column(Modifier.fillMaxWidth().fillMaxHeight(.94f)) {
            Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("Комментарии", Modifier.weight(1f), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                IconButton(onClick = onClose) { Icon(Icons.Outlined.Close, "Закрыть комментарии") }
            }
            Text("${post.optInt("likes_count")} лайков · $count комментариев", Modifier.padding(horizontal = 16.dp, vertical = 8.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (error.isNotBlank()) Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(error, Modifier.weight(1f), color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                if (!loaded) TextButton(onClick = { load() }, enabled = !loading) { Text("Повторить") }
                else IconButton(onClick = { error = "" }) { Icon(Icons.Outlined.Close, "Скрыть ошибку") }
            }
            if (loading) LinearProgressIndicator(Modifier.fillMaxWidth())
            LazyColumn(Modifier.weight(1f).fillMaxWidth(), state = listState, contentPadding = PaddingValues(16.dp, 12.dp, 16.dp, 20.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
                if (loaded && rows.isEmpty()) item {
                    Column(Modifier.fillMaxWidth().padding(vertical = 40.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Icon(Icons.Outlined.ChatBubbleOutline, null, Modifier.size(44.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text("Пока нет комментариев", style = MaterialTheme.typography.titleMedium)
                        Text("Будьте первым, кто оставит комментарий", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
                    }
                }
                items(rows, key = { it.getLong("id") }) { comment ->
                    val root = comment.getLong("id")
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        CommentRow(api, comment, root in pending, onReply = { replyTo = comment }, onLike = { like(comment) })
                        if (root in expanded) replies[root].orEmpty().forEach { reply ->
                            Box(Modifier.padding(start = 44.dp)) { CommentRow(api, reply, reply.getLong("id") in pending, compact = true, onReply = { replyTo = reply }, onLike = { like(reply) }) }
                        }
                        val fetched = replyCursors.containsKey(root)
                        val canLoad = !fetched || replyCursors[root] != null
                        if (comment.optInt("replies_count") > 0) Row(Modifier.padding(start = 44.dp)) {
                            if (root !in expanded || canLoad) TextButton(enabled = root !in pending, onClick = {
                                if (root !in expanded && fetched) expanded = expanded + root else loadReplies(root)
                            }, contentPadding = PaddingValues(horizontal = 0.dp)) {
                                Text(if (root in pending) "Загрузка…" else if (root in expanded) "Ещё ответы" else "Ответы · ${comment.optInt("replies_count")}")
                                Icon(Icons.Outlined.ExpandMore, null, Modifier.size(18.dp))
                            }
                            if (root in expanded) TextButton(onClick = { expanded = expanded - root }) { Text("Свернуть") }
                        }
                    }
                }
                if (cursor != null) item { TextButton(onClick = { load() }, enabled = !loading) { Text("Ещё комментарии") } }
            }
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = .5f))
            Column(Modifier.fillMaxWidth().padding(12.dp, 8.dp)) {
                replyTo?.let { target ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.Reply, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.primary)
                        Text("Ответ: ${commentAuthor(target.optJSONObject("author"))}", Modifier.weight(1f).padding(start = 8.dp), maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.labelLarge)
                        IconButton(onClick = { replyTo = null }, enabled = !sending) { Icon(Icons.Outlined.Close, "Отменить ответ") }
                    }
                }
                Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TextField(draft, { draft = it.takeCodePoints(2000) }, Modifier.weight(1f), enabled = !sending,
                        placeholder = { Text("Комментарий") }, maxLines = 5, shape = RoundedCornerShape(24.dp),
                        colors = TextFieldDefaults.colors(focusedContainerColor = MaterialTheme.colorScheme.surfaceContainer, unfocusedContainerColor = MaterialTheme.colorScheme.surfaceContainer, focusedIndicatorColor = Color.Transparent, unfocusedIndicatorColor = Color.Transparent, disabledIndicatorColor = Color.Transparent))
                    FilledIconButton(onClick = { send() }, enabled = draft.isNotBlank() && !sending, modifier = Modifier.size(48.dp)) {
                        if (sending) CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp)
                        else Icon(Icons.AutoMirrored.Outlined.Send, "Отправить комментарий")
                    }
                }
            }
        }
    }
}

private fun String.takeCodePoints(limit: Int): String = if (codePointCount(0, length) <= limit) this else substring(0, offsetByCodePoints(0, limit))
private fun commentAuthor(author: JSONObject?): String = author?.let { "${it.optString("first_name")} ${it.optString("last_name")}".trim().ifBlank { it.optString("username", "Пользователь") } } ?: "Пользователь"

@Composable private fun CommentRow(api: SocialnetApi, comment: JSONObject, pending: Boolean, compact: Boolean = false, onReply: () -> Unit, onLike: () -> Unit) {
    val author = comment.optJSONObject("author")
    val name = commentAuthor(author)
    val avatar = author?.optString("avatar_url").orEmpty().takeUnless { it == "null" }.orEmpty()
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Box(Modifier.size(if (compact) 28.dp else 36.dp).clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.surfaceContainerHigh), contentAlignment = Alignment.Center) {
            if (avatar.isNotBlank()) RemoteArtwork(api, avatar, Modifier.fillMaxSize())
            else Text(name.take(1), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
            comment.optJSONObject("reply_to")?.let { Text(commentAuthor(it), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            if (comment.optString("text").isNotBlank()) SafeLinkText(comment.optString("text"))
            comment.objectItems("photos").forEach { photo -> RemoteArtwork(api, photo.optString("url"), Modifier.fillMaxWidth().heightIn(max = 200.dp).aspectRatio(1.3f).clip(RoundedCornerShape(12.dp))) }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(feedDate(comment.optString("created_at")), Modifier.weight(1f), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                TextButton(onClick = onReply, contentPadding = PaddingValues(horizontal = 8.dp)) { Text("Ответить", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurface) }
                val liked = comment.optString("my_reaction") == "like"
                IconButton(onClick = onLike, enabled = !pending, modifier = Modifier.size(40.dp)) {
                    Icon(if (liked) Icons.Outlined.Favorite else Icons.Outlined.FavoriteBorder, if (liked) "Убрать лайк комментария" else "Нравится комментарий", Modifier.size(20.dp), tint = if (liked) Color(0xFFFF4D70) else MaterialTheme.colorScheme.onSurfaceVariant)
                }
                if (comment.optInt("likes_count") > 0) Text(comment.optInt("likes_count").toString(), style = MaterialTheme.typography.labelMedium)
            }
        }
    }
}
