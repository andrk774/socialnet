package com.socialnet.mobile

import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.staggeredgrid.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
internal fun NativeIdeas(api: SocialnetApi) {
    val context = LocalContext.current
    val focus = LocalFocusManager.current
    val scope = rememberCoroutineScope()
    val notices = remember { SnackbarHostState() }
    val grid = rememberLazyStaggeredGridState()
    var filter by remember { mutableStateOf(IdeaFilter()) }
    var topics by remember { mutableStateOf(emptyList<IdeaTopic>()) }
    var page by remember(filter) { mutableStateOf(IdeaPage()) }
    var cursor by remember(filter) { mutableStateOf<String?>(null) }
    var revision by remember { mutableIntStateOf(0) }
    var loading by remember(filter) { mutableStateOf(true) }
    var failed by remember(filter) { mutableStateOf(false) }
    var expired by remember(filter) { mutableStateOf(false) }
    var saved by remember { mutableStateOf<IdeaCollection?>(null) }
    var saving by remember { mutableStateOf<Long?>(null) }
    var removing by remember { mutableStateOf<IdeaPost?>(null) }
    var collectionError by remember { mutableStateOf(false) }
    var collectionRevision by remember { mutableIntStateOf(0) }
    var opening by remember { mutableStateOf(false) }

    fun reloadCollection() {
        saved = null
        removing = null
        collectionError = false
        collectionRevision++
    }

    // Another device or the collection editor may have changed the private collection.
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { reloadCollection() }
    LaunchedEffect(collectionRevision) {
        if (collectionRevision == 0) return@LaunchedEffect
        try {
            saved = api.savedIdeas()
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            collectionError = true
        }
    }

    LaunchedEffect(filter) { grid.scrollToItem(0) }
    LaunchedEffect(filter, cursor, revision) {
        loading = true
        failed = false
        expired = false
        try {
            val request = filter
            val before = cursor
            if (request.query.isNotBlank() && before == null) delay(350)
            val (result, categories) = api.ideaPage(request, before)
            page = if (before == null) result else page.append(result)
            if (before == null) topics = categories
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            expired = cursor != null && (e as? ApiFailure)?.status == 400
            failed = true
        } finally {
            loading = false
        }
    }

    fun refresh() {
        if (loading) return
        cursor = null
        revision++
        if (saving == null) reloadCollection()
    }

    fun changeSaved(post: IdeaPost, save: Boolean) {
        val current = saved ?: return
        if (opening || saving != null || (post.id in current.posts) == save) return
        val generation = collectionRevision
        saving = post.id
        scope.launch {
            try {
                val updated = api.saveIdea(current, post.id, save)
                if (generation == collectionRevision && updated.id == current.id) saved = updated
                else reloadCollection()
                notices.currentSnackbarData?.dismiss()
                launch { notices.showSnackbar(if (save) "Сохранено в личную коллекцию «Идеи»" else "Убрано из коллекции «Идеи»") }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                // A lost acknowledgement does not tell us whether a write committed.
                reloadCollection()
                val reason = when ((e as? ApiFailure)?.status) {
                    403, 404 -> {
                        page = page.copy(posts = page.posts.filterNot { it.id == post.id })
                        "Запись больше недоступна"
                    }
                    409, 422 -> "В коллекции уже 200 материалов. Освободите место и повторите."
                    else -> "Не удалось подтвердить изменение. Проверьте коллекцию."
                }
                launch { notices.showSnackbar(reason) }
            } finally {
                saving = null
            }
        }
    }

    fun openSaved() {
        if (opening || saving != null) return
        opening = true
        scope.launch {
            try {
                val current = api.savedIdeas()
                saved = current
                if (current.id > 0) openSection(context, "collections/${current.id}")
                else launch { notices.showSnackbar("Сохраните первую идею кнопкой закладки на карточке") }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                reloadCollection()
                launch { notices.showSnackbar("Не удалось открыть коллекцию") }
            } finally {
                opening = false
            }
        }
    }

    Box(Modifier.fillMaxSize()) {
        SocialRefreshBox(loading && page.posts.isNotEmpty() && cursor == null, ::refresh, Modifier.fillMaxSize()) {
            LazyVerticalStaggeredGrid(
                columns = StaggeredGridCells.Adaptive(146.dp),
                state = grid, modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(bottom = 24.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp), verticalItemSpacing = 12.dp
            ) {
                item(key = "filters", span = StaggeredGridItemSpan.FullLine) {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        SocialTabs(IdeaMode.entries.map { it.label }, filter.mode.ordinal) {
                            focus.clearFocus()
                            filter = filter.copy(mode = IdeaMode.entries[it])
                        }
                        SocialSearch(filter.query, { filter = filter.copy(query = limitIdeaSearch(it)) },
                            "Поиск идей", Modifier.fillMaxWidth())
                        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            for (topic in listOf(IdeaTopic("", "Все")) + topics) {
                                FilterChip(filter.topic == topic.id, onClick = {
                                    focus.clearFocus()
                                    filter = filter.copy(topic = topic.id)
                                }, label = { Text(topic.title) })
                            }
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically) {
                            TextButton(onClick = { if (collectionError) reloadCollection() else openSaved() },
                                enabled = collectionError || (saved != null && saving == null && !opening),
                                modifier = Modifier.weight(1f, fill = false)) {
                                Icon(Icons.Outlined.Lock, null, Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(when {
                                    collectionError -> "Повторить загрузку сохранённых"
                                    saved == null || opening -> "Загружаем коллекцию…"
                                    else -> "Сохранённые · ${saved?.posts?.size}"
                                })
                            }
                            IconButton(onClick = ::refresh, enabled = !loading) { Icon(Icons.Outlined.Refresh, "Обновить идеи") }
                        }
                    }
                }
                items(page.posts, key = { it.id }) { post ->
                    val marked = saved?.posts?.contains(post.id) == true
                    IdeaCard(api, post, marked, saving == post.id,
                        featured = filter == IdeaFilter() && page.posts.firstOrNull()?.id == post.id,
                        canSave = saved != null && saving == null && !opening,
                        onOpen = { openSection(context, "p/${post.id}") },
                        onBookmark = { if (marked) removing = post else changeSaved(post, true) })
                }
                item(key = "footer", span = StaggeredGridItemSpan.FullLine) {
                    Column(Modifier.fillMaxWidth().padding(vertical = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        if (loading) LinearProgressIndicator(Modifier.fillMaxWidth())
                        else if (expired) {
                            Text("Подборка устарела")
                            TextButton(onClick = ::refresh) { Text("Загрузить заново") }
                        }
                        else if (failed) {
                            Text("Не удалось загрузить идеи", color = MaterialTheme.colorScheme.error)
                            TextButton(onClick = { revision++ }) { Text("Повторить") }
                        } else {
                            if (page.posts.isEmpty()) {
                                if (filter.topic.isNotEmpty() || filter.query.isNotEmpty()) {
                                    Text("По этим фильтрам пока нет идей")
                                    TextButton(onClick = { filter = IdeaFilter(filter.mode) }) { Text("Сбросить фильтры") }
                                } else Text("Здесь появятся записи с фото и видео")
                            }
                            if (page.next != null) OutlinedButton(onClick = { cursor = page.next }) { Text("Ещё идеи") }
                        }
                    }
                }
            }
        }
        SnackbarHost(notices, Modifier.align(Alignment.BottomCenter))
    }
    removing?.let { post ->
        AlertDialog(onDismissRequest = { removing = null },
            title = { Text("Убрать из коллекции «Идеи»?") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(post.title.ifBlank { post.author }, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text("Исходная запись останется на месте.")
                }
            },
            dismissButton = { TextButton(onClick = { removing = null }) { Text("Отмена") } },
            confirmButton = { TextButton(onClick = { removing = null; changeSaved(post, false) }) { Text("Убрать") } })
    }
}

@Composable
private fun IdeaCard(
    api: SocialnetApi, post: IdeaPost, saved: Boolean, pending: Boolean, featured: Boolean, canSave: Boolean,
    onOpen: () -> Unit, onBookmark: () -> Unit
) {
    val palette = MaterialTheme.colorScheme
    Surface(shape = RoundedCornerShape(20.dp), color = palette.surfaceContainerLow) {
        Column(Modifier.clickable(onClickLabel = "Открыть запись", onClick = onOpen)) {
            Box {
                IdeaPreview(api, post)
                if (post.video) Icon(Icons.Outlined.PlayCircleOutline, "Видео",
                    Modifier.align(Alignment.BottomStart).padding(8.dp).background(palette.surface, RoundedCornerShape(16.dp)).padding(4.dp))
                Surface(modifier = Modifier.align(Alignment.TopEnd).padding(6.dp), shape = RoundedCornerShape(24.dp),
                    color = if (saved) palette.primary else palette.surface) {
                    IconButton(onClick = onBookmark, enabled = canSave) {
                        if (pending) CircularProgressIndicator(Modifier.size(18.dp), color = LocalContentColor.current, strokeWidth = 2.dp)
                        else Icon(if (saved) Icons.Outlined.Bookmark else Icons.Outlined.BookmarkBorder,
                            if (saved) "Убрать из сохранённых" else "Сохранить в «Идеи»")
                    }
                }
            }
            Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                if (featured) Text("Выбор дня", style = MaterialTheme.typography.labelMedium, color = palette.primary)
                if (post.title.isNotBlank()) Text(post.title, style = MaterialTheme.typography.titleSmall,
                    maxLines = 3, overflow = TextOverflow.Ellipsis)
                if (post.author.isNotBlank()) Text(post.author, style = MaterialTheme.typography.bodySmall,
                    color = palette.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (post.reason.isNotBlank()) Text(post.reason, style = MaterialTheme.typography.labelSmall,
                    color = palette.primary, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

@Composable
private fun IdeaPreview(api: SocialnetApi, post: IdeaPost) {
    var image by remember(post.preview) { mutableStateOf<androidx.compose.ui.graphics.ImageBitmap?>(null) }
    var unavailable by remember(post.preview) { mutableStateOf(post.preview.isBlank()) }
    LaunchedEffect(post.preview) {
        if (post.preview.isBlank()) return@LaunchedEffect
        try {
            val bytes = api.download(api.mediaPath(post.preview))
            image = withContext(Dispatchers.Default) {
                val options = BitmapFactory.Options().apply { inJustDecodeBounds = true; inSampleSize = 1 }
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
                val longest = maxOf(options.outWidth, options.outHeight)
                options.inJustDecodeBounds = false
                while (longest / options.inSampleSize > 800) options.inSampleSize *= 2
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)?.asImageBitmap()
            }
            unavailable = image == null
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            unavailable = true
        }
    }
    val preview = image
    val ratio = preview?.let { (it.width.toFloat() / it.height).coerceIn(.62f, 1.6f) } ?: 1f
    Box(Modifier.fillMaxWidth().aspectRatio(ratio).background(MaterialTheme.colorScheme.surfaceContainerHigh),
        contentAlignment = Alignment.Center) {
        if (preview != null) Image(preview, null, Modifier.fillMaxSize(), contentScale = androidx.compose.ui.layout.ContentScale.Crop)
        else if (unavailable) Icon(Icons.Outlined.Image, "Нет обложки")
    }
}
