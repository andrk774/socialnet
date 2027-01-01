package com.socialnet.mobile

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.*
import org.json.JSONObject

internal val ClipAccent = Color(0xFFFF4166)

private fun clipCount(n: Int): String {
    if (n < 1000) return n.coerceAtLeast(0).toString()
    val unit = if (n >= 1_000_000) 1_000_000 else 1000
    val decimal = n % unit / (unit / 10)
    val fraction = if (decimal > 0 && n / unit < 100) ",$decimal" else ""
    return "${n / unit}$fraction " + if (unit == 1000) "тыс." else "млн"
}

private fun JSONObject.clipText(field: String) = if (isNull(field)) "" else optString(field).trim()

// liked_by_me includes all reactions. The heart is only the explicit "like".
private fun JSONObject.clipLiked() = if (has("my_reaction")) clipText("my_reaction") == "like" else optBoolean("liked_by_me")

private fun JSONObject.applyClipLike(result: JSONObject) {
    val liked = result.getBoolean("liked_by_me")
    put("my_reaction", if (liked) "like" else JSONObject.NULL)
    put("liked_by_me", liked)
    put("likes_count", result.getInt("likes_count"))
}

@Composable
fun NativeClips(api: SocialnetApi, onBack: (() -> Unit)? = null) {
    key(api) { ClipFeed(api, onBack) }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ClipFeed(api: SocialnetApi, onBack: (() -> Unit)?) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val viewed = remember(api) { mutableSetOf<String>() }
    fun recordView(videoId: String) {
        if (videoId.isBlank() || !viewed.add(videoId)) return
        scope.launch {
            try { api.request("/videos/${Uri.encode(videoId)}/view", JSONObject()) }
            catch (e: CancellationException) { throw e }
            catch (_: Exception) { viewed.remove(videoId) }
        }
    }
    val limited = limitAutoplay()
    val notices = remember { SnackbarHostState() }
    var muted by remember { mutableStateOf(false) }
    var remixSource by remember { mutableStateOf<String?>(null) }
    var clipSong by remember { mutableStateOf<DraftMedia?>(null) }
    var uploading by remember { mutableStateOf(false) }
    var comments by remember { mutableStateOf<JSONObject?>(null) }
    var likesPost by remember { mutableStateOf<JSONObject?>(null) }
    var menu by remember { mutableStateOf(false) }
    var mode by remember { mutableStateOf("all") }
    var query by remember { mutableStateOf("") }
    var searchOpen by remember { mutableStateOf(false) }
    var searchDraft by remember { mutableStateOf("") }
    var revision by remember { mutableIntStateOf(0) }
    var me by remember { mutableStateOf<JSONObject?>(null) }
    LaunchedEffect(api) {
        try { me = api.request("/users/me") }
        catch (e: CancellationException) { throw e }
        catch (_: Exception) { /* Clips are still available when the profile is offline. */ }
    }
    fun notice(text: String) {
        scope.launch {
            notices.currentSnackbarData?.dismiss()
            notices.showSnackbar(text)
        }
    }
    fun back() {
        when {
            query.isNotEmpty() -> query = ""
            mode != "all" -> mode = "all"
            else -> onBack?.invoke()
        }
    }
    BackHandler(enabled = !uploading && comments == null && likesPost == null && !menu && !searchOpen &&
        (onBack != null || query.isNotBlank() || mode != "all"), onBack = ::back)

    if (uploading) MediaUploadDialog(api, "clip", remixId = remixSource, initialTrackId = clipSong?.id, initialTrackTitle = clipSong?.title.orEmpty(),
        onClose = { uploading = false; remixSource = null; clipSong = null }, onDone = {
        remixSource = null
        clipSong = null
        uploading = false
        query = ""
        mode = "mine"
        revision++
    })
    if (searchOpen) ModalBottomSheet(onDismissRequest = { searchOpen = false }) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp).imePadding(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Поиск клипов", style = MaterialTheme.typography.titleLarge)
            SocialTextField(value = searchDraft, onValueChange = { searchDraft = it.take(64) },
                singleLine = true, label = { Text("Название или описание") },
                leadingIcon = { Icon(Icons.Default.Search, null) }, modifier = Modifier.fillMaxWidth())
            Button(onClick = { query = searchDraft.trim(); searchOpen = false }, modifier = Modifier.fillMaxWidth()) {
                Text("Найти")
            }
            if (query.isNotBlank()) TextButton(onClick = { query = ""; searchDraft = ""; searchOpen = false }) {
                Text("Сбросить поиск")
            }
            Spacer(Modifier.height(20.dp))
        }
    }
    // A fresh key resets paging and cancels old reads when switching feeds or searching.
    key(mode, query, revision) {
        var rows by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
        var cursor by remember { mutableStateOf<String?>(null) }
        var busy by remember { mutableStateOf(true) }
        var error by remember { mutableStateOf("") }
        var retry by remember { mutableIntStateOf(0) }
        val clips = remember(rows) { rows.flatMap { p -> p.objectItems("videos").map { v -> p to v } } }
        val pager = rememberPagerState(pageCount = { clips.size })
        suspend fun load() {
            busy = true
            error = ""
            try {
                val rank = if (mode == "all" && query.isEmpty()) "&rank=watch" else ""
                val suffix = cursor?.let { "&before=${Uri.encode(it)}" }.orEmpty()
                val page = api.request("/clips?limit=10&mode=$mode$rank&q=${Uri.encode(query)}$suffix")
                rows = (rows + page.objectItems()).distinctBy { it.optLong("id") }
                cursor = page.pageCursor()?.takeUnless { it == cursor }
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = mobileOperationError(e) }
            finally { busy = false }
        }
        LaunchedEffect(retry) {
            load()
            snapshotFlow { Triple(pager.settledPage, pager.pageCount, cursor) }.collect { (page, count, next) ->
                if (error.isBlank() && next != null && page >= count - 2) load()
            }
        }
        fun change(id: Long, edit: (JSONObject) -> Unit) {
            rows = rows.map { if (it.optLong("id") == id) JSONObject(it.toString()).also(edit) else it }
        }
        comments?.let { post ->
            FeedComments(api, post, onClose = { comments = null }, onAdded = {
                change(post.getLong("id")) { it.put("comments_count", it.optInt("comments_count") + 1) }
            })
        }
        likesPost?.let { post ->
            val sheetPost = remember(post) { JSONObject(post.toString()).put("liked_by_me", post.clipLiked()) }
            PostLikesSheet(api, sheetPost, onClose = { likesPost = null }, onChanged = { updated ->
                change(post.getLong("id")) { it.applyClipLike(updated) }
            })
        }
        val blocked = uploading || comments != null || likesPost != null || searchOpen || menu
        Surface(Modifier.fillMaxSize(), color = Color.Black, contentColor = Color.White) {
            BoxWithConstraints(Modifier.fillMaxSize()) {
                val compact = maxHeight < 560.dp
                val narrow = maxWidth < 360.dp
                if (clips.isNotEmpty()) VerticalPager(
                    state = pager, modifier = Modifier.fillMaxSize(), beyondViewportPageCount = if (limited) 0 else 1,
                    key = { "${clips[it].first.optLong("id")}:${clips[it].second.optString("id")}" }
                ) { index ->
                    val (post, video) = clips[index]
                    val id = post.getLong("id")
                    val settled = index == pager.settledPage
                    var allowed by remember(limited, settled) { mutableStateOf(false) }
                    var pending by remember { mutableStateOf(false) }
                    var pulse by remember { mutableIntStateOf(0) }
                    val liked = post.clipLiked()
                    val saved = post.optBoolean("bookmarked")
                    fun act(task: suspend () -> Unit) {
                        if (pending) return
                        pending = true
                        scope.launch {
                            try { task() }
                            catch (e: CancellationException) { throw e }
                            catch (e: Exception) { notice(mobileOperationError(e)) }
                            finally { pending = false }
                        }
                    }
                    fun like() = act {
                        val result = if (liked) api.update("/posts/$id/like", JSONObject(), "DELETE")
                            else api.request("/posts/$id/like", JSONObject())
                        change(id) { it.applyClipLike(result) }
                        if (result.optBoolean("liked_by_me") && settled) pulse++
                    }
                    val author = post.optJSONObject("author") ?: JSONObject()
                    val track = post.objectItems("tracks").firstOrNull()
                    val sound = track?.clipText("id").orEmpty()
                    val videoId = video.clipText("id")
                    val accountId = me?.optLong("id") ?: 0L
                    // Posts can contain videos belonging to someone other than the post's author.
                    var canRemix by remember(accountId, videoId) { mutableStateOf(false) }
                    val checkOwner = settled && accountId > 0 && accountId == author.optLong("id") &&
                        videoId.isNotEmpty() && video.clipText("mp4_url").isNotEmpty() && (!limited || allowed)
                    LaunchedEffect(checkOwner, accountId, videoId) {
                        if (checkOwner && !canRemix) {
                            try {
                                val source = api.request("/videos/${Uri.encode(videoId)}", allowOffline = false)
                                canRemix = source.optLong("owner_id") == accountId && source.clipText("id") == videoId &&
                                    source.clipText("status") == "ready" && source.clipText("mp4_url").isNotEmpty()
                            } catch (e: CancellationException) { throw e }
                            catch (_: Exception) { canRemix = false }
                        }
                    }
                    Box(Modifier.fillMaxSize()) {
                        if (limited && !allowed) {
                            RemoteArtwork(api, video.clipText("poster_url"), Modifier.fillMaxSize())
                            Button(modifier = Modifier.align(Alignment.Center), onClick = { allowed = true }) { Text("Загрузить клип") }
                        } else ClipPlayback(api, video, id, active = settled, muted = muted,
                            preload = !limited && !blocked && index == pager.settledPage + 1 &&
                                androidx.compose.ui.platform.LocalContext.current.getSystemService(android.net.ConnectivityManager::class.java)?.isActiveNetworkMetered == false,
                            suspended = blocked || pager.isScrollInProgress, onViewed = ::recordView,
                            onDoubleTap = { if (liked) pulse++ else like() })
                        ClipByline(api, post, video, author, compact, settled && !blocked && !limited && !pager.isScrollInProgress,
                            onComments = { comments = post }, modifier = Modifier.align(Alignment.BottomStart))
                        Column(Modifier.align(Alignment.BottomEnd).padding(top = 62.dp, end = 6.dp, bottom = 40.dp)
                            .width(if (narrow) 66.dp else 74.dp).verticalScroll(rememberScrollState()),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(if (compact) 0.dp else 6.dp)) {
                            ClipAction(if (liked) Icons.Default.Favorite else Icons.Default.FavoriteBorder,
                                if (liked) "Убрать отметку Нравится" else "Нравится", clipCount(post.optInt("likes_count")),
                                tint = if (liked) ClipAccent else Color.White, enabled = !pending,
                                onHold = { likesPost = post }, onClick = ::like)
                            ClipAction(Icons.Default.ChatBubbleOutline, "Комментарии", clipCount(post.optInt("comments_count"))) { comments = post }
                            ClipAction(if (saved) Icons.Default.Bookmark else Icons.Default.BookmarkBorder,
                                if (saved) "Убрать из закладок" else "Сохранить в закладки", if (saved) "Сохранено" else "Сохранить",
                                tint = if (saved) Color(0xFFFFD166) else Color.White, enabled = !pending) {
                                act {
                                    api.update("/bookmarks/post/$id", JSONObject(), if (saved) "DELETE" else "PUT")
                                    change(id) { it.put("bookmarked", !saved) }
                                }
                            }
                            ClipAction(Icons.Default.Share, "Поделиться клипом", "Поделиться") {
                                val intent = Intent(Intent.ACTION_SEND).setType("text/plain")
                                    .putExtra(Intent.EXTRA_TEXT, BuildConfig.SERVER_URL.trimEnd('/') + "/p/$id")
                                context.startActivity(Intent.createChooser(intent, "Поделиться клипом"))
                            }
                            if (track != null && sound.isNotEmpty()) {
                                val inLibrary = track.optBoolean("in_my_music") || track.optBoolean("saved")
                                ClipAction(if (inLibrary) Icons.Default.LibraryMusic else Icons.Default.PlaylistAdd,
                                    "Сохранить трек " + track.clipText("title"), if (inLibrary) "В музыке" else "В музыку",
                                    enabled = !pending && !inLibrary) {
                                    act {
                                        api.request("/tracks/${Uri.encode(sound)}/my-music", JSONObject())
                                        change(id) { updated ->
                                            updated.objectItems("tracks").firstOrNull { it.clipText("id") == sound }
                                                ?.put("in_my_music", true)
                                        }
                                        notice("Трек добавлен в «Мою музыку»")
                                    }
                                }
                            }
                            if (canRemix || sound.isNotBlank()) ClipAction(Icons.Default.AutoAwesome, "Открыть редактор", if (canRemix) "Ремикс" else "Звук") {
                                remixSource = videoId.takeIf { canRemix }
                                clipSong = track?.takeIf { sound.isNotBlank() }?.let { DraftMedia(sound, it.optString("title")) }
                                uploading = true
                            }
                            if (!compact && video.clipText("poster_url").isNotBlank()) {
                                val shape = RoundedCornerShape(12.dp)
                                Box(Modifier.size(48.dp).clip(shape).border(2.dp, Color.White, shape)
                                    .clickable(onClickLabel = "Открыть публикацию") { openSection(context, "p/$id") }) {
                                    RemoteArtwork(api, video.clipText("poster_url"), Modifier.fillMaxSize())
                                }
                            }
                        }
                        val pop = remember { Animatable(0f) }
                        LaunchedEffect(pulse) {
                            if (pulse > 0) {
                                pop.snapTo(0f)
                                pop.animateTo(1f, spring(dampingRatio = .55f, stiffness = 520f))
                                delay(260)
                                pop.animateTo(0f, tween(170))
                            }
                        }
                        Icon(Icons.Default.Favorite, null, Modifier.align(Alignment.Center).size(86.dp).graphicsLayer {
                            scaleX = pop.value; scaleY = pop.value; alpha = pop.value.coerceIn(0f, 1f)
                        }, tint = ClipAccent)
                    }
                }
                Row(Modifier.align(Alignment.TopCenter).fillMaxWidth()
                    .background(Brush.verticalGradient(listOf(Color.Black.copy(alpha = .70f), Color.Transparent)))
                    .padding(horizontal = 4.dp, vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (onBack != null || query.isNotEmpty() || mode != "all") {
                        IconButton(onClick = ::back) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Назад") }
                    }
                    Column(Modifier.weight(1f).clickable(role = Role.Button, onClickLabel = "Сменить ленту") {
                        mode = when (mode) { "all" -> "subscriptions"; "subscriptions" -> "friends"; "friends" -> "mine"; else -> "all" }
                    }.padding(vertical = 3.dp)) {
                        Text("Клипы", fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleLarge,
                            maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(when {
                            query.isNotEmpty() -> "Поиск · $query"
                            mode == "subscriptions" -> "Подписки"
                            mode == "friends" -> "Друзья"
                            mode == "mine" -> "Мои клипы"
                            else -> "Для вас"
                        }, style = MaterialTheme.typography.labelSmall, color = Color.White.copy(alpha = .86f),
                            maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    IconButton(onClick = { muted = !muted }) {
                        Icon(if (muted) Icons.AutoMirrored.Filled.VolumeOff else Icons.AutoMirrored.Filled.VolumeUp,
                            if (muted) "Включить звук клипа" else "Выключить звук клипа")
                    }
                    if (!narrow) IconButton(onClick = { uploading = true }) { Icon(Icons.Default.AddCircleOutline, "Добавить клип") }
                    IconButton(onClick = { searchDraft = query; searchOpen = true }) { Icon(Icons.Default.Search, "Поиск клипов") }
                    Box {
                        IconButton(onClick = { menu = true }) { Icon(Icons.Default.MoreHoriz, "Действия с клипами") }
                        DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                            listOf("all" to "Для вас", "subscriptions" to "Подписки", "friends" to "Друзья", "mine" to "Мои клипы").forEach { (key, label) ->
                                DropdownMenuItem(text = { Text(label) }, trailingIcon = {
                                    if (mode == key) Icon(Icons.Default.Check, "Выбрано")
                                }, onClick = { menu = false; mode = key; query = "" })
                            }
                            HorizontalDivider()
                            DropdownMenuItem(text = { Text("Добавить клип") }, onClick = { menu = false; uploading = true })
                            if (query.isNotEmpty()) DropdownMenuItem(text = { Text("Сбросить поиск") },
                                onClick = { menu = false; query = ""; searchDraft = "" })
                            clips.getOrNull(pager.settledPage)?.first?.let { current ->
                                DropdownMenuItem(text = { Text("Кому понравилось") }, onClick = { menu = false; likesPost = current })
                                DropdownMenuItem(text = { Text("Открыть публикацию") },
                                    onClick = { menu = false; openSection(context, "p/" + current.optLong("id")) })
                            }
                            me?.clipText("username")?.takeIf { it.isNotBlank() }?.let { username ->
                                DropdownMenuItem(text = { Text("Мой профиль") },
                                    onClick = { menu = false; openSection(context, "u/" + Uri.encode(username)) })
                            }
                            DropdownMenuItem(text = { Text("Обновить ленту") }, onClick = { menu = false; revision++ })
                        }
                    }
                }
                if (busy) LinearProgressIndicator(modifier = Modifier.align(Alignment.TopCenter).fillMaxWidth(), color = ClipAccent)
                if (!busy && (clips.isEmpty() || error.isNotBlank())) {
                    Column(Modifier.align(if (clips.isEmpty()) Alignment.Center else Alignment.TopCenter)
                        .padding(top = if (clips.isEmpty()) 0.dp else 60.dp, start = 12.dp, end = 12.dp)
                        .background(Color.Black.copy(alpha = .78f), RoundedCornerShape(20.dp)).padding(14.dp),
                        horizontalAlignment = Alignment.CenterHorizontally) {
                        if (clips.isEmpty()) Icon(Icons.Default.Movie, null, Modifier.size(46.dp))
                        Text(when {
                            error.isNotBlank() -> error
                            query.isNotEmpty() -> "Клипы не найдены"
                            mode == "subscriptions" -> "В подписках пока нет клипов"
                            mode == "friends" -> "Здесь появятся доступные вам клипы взаимных подписок"
                            mode == "mine" -> "Вы ещё не добавили клипов"
                            else -> "Клипов пока нет"
                        }, style = MaterialTheme.typography.titleMedium)
                        if (error.isNotBlank()) TextButton(onClick = { retry++ }) { Text("Повторить", color = Color.White) }
                        else if (query.isNotEmpty() || mode == "subscriptions" || mode == "friends") TextButton(onClick = { query = ""; mode = "all" }) {
                            Text("Показать все клипы", color = Color.White)
                        } else Button(onClick = { uploading = true }) { Text("Добавить первый клип") }
                    }
                }
                SnackbarHost(notices, Modifier.align(Alignment.TopCenter).padding(top = 62.dp))
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun ClipAction(
    icon: ImageVector, label: String, caption: String, tint: Color = Color.White,
    enabled: Boolean = true, onHold: (() -> Unit)? = null, onClick: () -> Unit
) {
    val iconColor by animateColorAsState(tint, label = "Кнопка клипа")
    Column(Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(RoundedCornerShape(16.dp))
        .combinedClickable(enabled = enabled, role = Role.Button, onClick = onClick, onLongClick = onHold,
            onLongClickLabel = if (onHold != null) "Кому понравилось" else null)
        .padding(vertical = 3.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(38.dp).background(Color.Black.copy(alpha = .22f), CircleShape), contentAlignment = Alignment.Center) {
            Icon(icon, label, Modifier.size(28.dp), tint = iconColor)
        }
        Text(caption, style = MaterialTheme.typography.labelSmall.copy(
            shadow = androidx.compose.ui.graphics.Shadow(Color.Black, blurRadius = 6f)
        ), color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun ClipByline(
    api: SocialnetApi, post: JSONObject, video: JSONObject, author: JSONObject, compact: Boolean,
    previewEnabled: Boolean, onComments: () -> Unit, modifier: Modifier
) {
    val context = LocalContext.current
    val id = post.getLong("id")
    val username = author.clipText("username")
    val name = (author.clipText("first_name") + " " + author.clipText("last_name")).trim()
    val title = post.clipText("text").ifBlank { video.clipText("title") }
    val community = post.optJSONObject("community")
    val slug = community?.clipText("slug").orEmpty()
    val handle = if (slug.isNotBlank()) community?.clipText("name").orEmpty().ifBlank { slug }
        else if (username.isNotBlank()) "@$username" else name
    val avatar = if (slug.isNotBlank()) community?.clipText("avatar_url").orEmpty() else author.clipText("avatar_url")
    var expanded by remember(id) { mutableStateOf(false) }
    val count = post.optInt("comments_count")
    var preview by remember(id, count) { mutableStateOf<JSONObject?>(null) }
    // Only fetch an excerpt for a clip the viewer has actually stopped on.
    LaunchedEffect(id, count, previewEnabled, compact) {
        if (!previewEnabled || compact || count <= 0 || preview != null) return@LaunchedEffect
        delay(950)
        try {
            preview = api.request("/posts/$id/comments?limit=1", allowOffline = false)
                .objectItems().firstOrNull { it.clipText("text").isNotEmpty() }
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { preview = null }
    }
    Column(modifier.fillMaxWidth().padding(bottom = 34.dp)
        .background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = .76f))))
        .padding(start = 14.dp, end = 84.dp, top = if (compact) 12.dp else 40.dp, bottom = 6.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)) {
        val item = preview
        androidx.compose.animation.AnimatedVisibility(
            visible = item != null && count > 0 && !expanded && !compact,
            enter = fadeIn() + slideInVertically { it / 3 }, exit = fadeOut()
        ) {
            if (item != null) Row(Modifier.clip(RoundedCornerShape(20.dp)).background(Color.Black.copy(alpha = .53f))
                .clickable(role = Role.Button, onClickLabel = "Открыть комментарии", onClick = onComments)
                .padding(horizontal = 10.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                val commenter = item.optJSONObject("author")
                SocialAvatar(api, commenter?.clipText("avatar_url").orEmpty(),
                    commenter?.clipText("first_name").orEmpty().ifBlank { "?" }, 28.dp, round = true)
                Text(item.clipText("text"), style = MaterialTheme.typography.bodySmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        Row(Modifier.heightIn(min = 48.dp).clickable(enabled = slug.isNotEmpty() || username.isNotEmpty(),
            role = Role.Button, onClickLabel = "Открыть страницу автора") {
            openSection(context, if (slug.isNotEmpty()) "c/" + Uri.encode(slug) else "u/" + Uri.encode(username))
        }, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            SocialAvatar(api, avatar, handle.removePrefix("@").ifBlank { "?" }, if (compact) 32.dp else 40.dp, round = true)
            Text(handle, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (title.isNotBlank()) Text(title, modifier = Modifier.clickable(onClickLabel = if (expanded) "Свернуть описание" else "Развернуть описание") { expanded = !expanded },
            style = MaterialTheme.typography.bodyMedium, maxLines = if (expanded) (if (compact) 3 else 6) else (if (compact) 1 else 2),
            overflow = TextOverflow.Ellipsis)
    }
}
