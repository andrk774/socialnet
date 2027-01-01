package com.socialnet.mobile

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

internal fun readingPath(section: String, mine: Boolean, query: String): String? {
    val q = query.trim()
    return when {
        section == "fundraisers" -> "/fundraisers"
        section == "articles" && mine -> "/articles/mine"
        section == "articles" && q.isEmpty() -> "/articles?limit=30"
        section == "workshops" && q.startsWith("#") -> feedTopic(q)?.let { "/hashtags/${Uri.encode(it)}/posts?limit=30" }
        section == "workshops" && q.isEmpty() -> "/search?type=posts&limit=50&q=" + Uri.encode("мастер-класс")
        q.postLength() !in 2..64 -> null
        else -> "/search?type=" + (if (section == "articles") "articles" else "posts") + "&limit=50&q=" + Uri.encode(q)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun NativeReading(api: SocialnetApi, section: String, onBack: () -> Unit) {
    val route = section.trim('/').substringBefore('?')
    key(api, section) { ReadingCatalog(api, route.substringBefore('/'), onBack, route.substringAfter('/', "")) }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ReadingCatalog(api: SocialnetApi, section: String, onBack: () -> Unit, target: String) {
    val initialId = target.substringBefore('/').toLongOrNull()?.takeIf { it > 0 }
    val articles = section == "articles"
    val funds = section == "fundraisers"
    val context = LocalContext.current
    val title = when { articles -> "Статьи"; funds -> "Сборы"; else -> "Мастер-классы" }
    var query by remember(section) { mutableStateOf("") }
    var mine by remember(section) { mutableStateOf(false) }
    var selected by remember(section) { mutableStateOf(initialId?.let { JSONObject().put("id", it) }) }
    var directEdit by remember { mutableStateOf(articles && target.endsWith("/edit")) }
    var editor by remember(section) { mutableStateOf(if (articles && target == "new") JSONObject() else null) }
    var reload by remember(section) { mutableIntStateOf(0) }
    val path = readingPath(section, mine, query)
    var rows by remember(path, reload) { mutableStateOf(emptyList<JSONObject>()) }
    var before by remember(path, reload) { mutableStateOf<String?>(null) }
    var next by remember(path, reload) { mutableStateOf<String?>(null) }
    var error by remember(path, reload) { mutableStateOf("") }
    var busy by remember(path, reload) { mutableStateOf(false) }
    var retry by remember { mutableIntStateOf(0) }
    LaunchedEffect(api, path, before, reload, retry) {
        if (path == null) return@LaunchedEffect
        busy = true
        error = ""
        try {
            if (path.startsWith("/search") || path.startsWith("/hashtags")) delay(300)
            val data = api.request(path + (before?.let { "&before=" + Uri.encode(it) } ?: ""), allowOffline = false)
            rows = ((if (before == null) emptyList() else rows) + data.objectItems()).distinctBy { it.optLong("id") }
            next = data.pageCursor()?.takeIf { it != before }
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = mobileOperationError(e) }
        finally { busy = false }
    }
    fun leave() {
        if (selected != null && initialId == null) selected = null else onBack()
    }
    BackHandler(enabled = editor == null) { leave() }
    Column(Modifier.fillMaxSize()) {
        TopAppBar(title = { Text(title, maxLines = 1, overflow = TextOverflow.Ellipsis) },
            navigationIcon = { IconButton(onClick = ::leave) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Назад") } },
            actions = {
                if (selected == null) {
                    IconButton(onClick = { reload++ }) { Icon(Icons.Outlined.Refresh, "Обновить") }
                    if (articles) IconButton(onClick = { editor = JSONObject() }) { Icon(Icons.Outlined.Edit, "Написать статью") }
                }
            })
        val detail = selected
        if (detail != null) {
            ReadingDetail(api, section, detail.optLong("id"), directEdit, deleted = {
                selected = null
                reload++
            }) { directEdit = false; editor = it }
        } else {
            SocialTextField(query, { query = it.take(65) }, Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                singleLine = true, label = { Text(when {
                    articles -> "Поиск статей"
                    funds -> "Название или сообщество"
                    else -> "Слово или #хештег"
                }) }, trailingIcon = {
                    if (query.isNotEmpty()) IconButton(onClick = { query = "" }) { Icon(Icons.Outlined.Close, "Очистить") }
                })
            Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (articles) {
                    FilterChip(!mine, { mine = false }, label = { Text("Новые") })
                    FilterChip(mine, { mine = true }, label = { Text("Мои и черновики") })
                } else if (!funds) {
                    listOf("мастер-класс", "#мастеркласс", "#урок", "#практикум", "#обучение").forEach { tag ->
                        FilterChip(query.ifEmpty { "мастер-класс" } == tag, { query = tag }, label = { Text(tag) })
                    }
                }
            }
            if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            if (path == null) Text("Введите от 2 до 64 символов или хештег без пробелов.", Modifier.padding(16.dp))
            if (error.isNotBlank()) {
                Text(error, Modifier.padding(horizontal = 16.dp), color = MaterialTheme.colorScheme.error)
                TextButton(onClick = { retry++ }) { Text("Повторить") }
            }
            val visible = if (!funds && !mine) rows else rows.filter {
                listOf(it.optString("title"), it.optString("description"), it.optString("excerpt"),
                    it.optJSONObject("community")?.optString("name").orEmpty()).any { text ->
                    text.contains(query.trim(), ignoreCase = true)
                }
            }
            key(path, reload) {
                LazyColumn(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(12.dp),
                    contentPadding = PaddingValues(16.dp)) {
                    if (!busy && path != null && error.isBlank() && visible.isEmpty()) item {
                        Text("Пока ничего нет. Попробуйте другой запрос.")
                    }
                    items(visible, key = { it.getLong("id") }) { row ->
                        ElevatedCard(Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                val cover = if (articles) row.optString("cover_thumb_url")
                                    else row.objectItems("photos").firstOrNull()?.optString("thumb_url").orEmpty()
                                if (cover.isNotBlank() && cover != "null")
                                    RemoteArtwork(api, cover, Modifier.fillMaxWidth().aspectRatio(2f))
                                ReadingSource(row)
                                if (articles && row.optString("status") == "draft")
                                    Text("Черновик", color = MaterialTheme.colorScheme.primary)
                                Text(row.optString("title").ifBlank { row.optString("text").ifBlank { "Видеоурок" } },
                                    maxLines = 4, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.titleMedium)
                                if (articles) Text(row.optString("excerpt"), maxLines = 3, overflow = TextOverflow.Ellipsis)
                                if (funds) FundProgress(row)
                                TextButton(onClick = {
                                    if (articles || funds) selected = row else openSection(context, "p/${row.getLong("id")}")
                                }) { Text(when { funds -> "Подробнее"; articles -> "Читать"; else -> "Открыть публикацию" }) }
                            }
                        }
                    }
                    if (next != null && error.isEmpty()) item {
                        TextButton(onClick = { before = next }, enabled = !busy) { Text("Показать ещё") }
                    }
                }
            }
        }
    }
    editor?.let { seed ->
        ArticleEditorDialog(api, seed, onClose = { editor = null }, onSaved = {
            editor = null
            selected = null
            mine = true
            query = ""
            reload++
        })
    }
}

@Composable
private fun ReadingSource(row: JSONObject) {
    val group = row.optJSONObject("community")
    val author = row.optJSONObject("author")
    val context = LocalContext.current
    val path = when {
        group != null && !group.isNull("slug") -> "c/" + Uri.encode(group.getString("slug"))
        author != null && !author.isNull("username") -> "u/" + Uri.encode(author.getString("username"))
        else -> return
    }
    TextButton(onClick = { openSection(context, path) }) {
        Text(group?.optString("name") ?: listOf(author?.optString("first_name"), author?.optString("last_name"))
            .joinToString(" ").trim().ifBlank { "Автор" }, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun FundProgress(row: JSONObject) {
    val raised = row.optLong("raised")
    val goal = row.optLong("goal")
    val fraction = (raised.toFloat() / goal.coerceAtLeast(1)).coerceIn(0f, 1f)
    LinearProgressIndicator(progress = { fraction }, modifier = Modifier.fillMaxWidth())
    Text("$raised из $goal монет · поддержали ${row.optInt("donors")}", style = MaterialTheme.typography.bodyMedium)
    Text(if (row.optBoolean("open")) "До ${feedDate(row.optString("deadline"))}" else "Сбор завершён",
        style = MaterialTheme.typography.bodySmall)
}

@Composable
private fun ReadingDetail(api: SocialnetApi, section: String, id: Long, directEdit: Boolean,
                          deleted: () -> Unit, edit: (JSONObject) -> Unit) {
    var mine by remember(id) { mutableStateOf(false) }
    var confirmDelete by remember(id) { mutableStateOf(false) }
    var deleting by remember(id) { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    var retry by remember(id) { mutableIntStateOf(0) }
    var response by remember(id) { mutableStateOf<JSONObject?>(null) }
    var error by remember(id) { mutableStateOf("") }
    LaunchedEffect(api, id, retry) {
        error = ""
        try {
            val fresh = api.request("/$section/$id", allowOffline = false)
            response = fresh
            if (section == "articles") {
                val owner = api.request("/users/me", allowOffline = false).getLong("id")
                mine = owner > 0 && fresh.optJSONObject("author")?.optLong("id") == owner
                if (mine && directEdit) edit(fresh)
            }
        }
        catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = mobileOperationError(e) }
    }
    val data = response
    if (data == null) {
        if (error.isBlank()) LinearProgressIndicator(Modifier.fillMaxWidth())
        else {
            Text(error, Modifier.padding(16.dp))
            TextButton(onClick = { retry++ }) { Text("Повторить") }
        }
        return
    }
    if (confirmDelete && mine) AlertDialog(
        onDismissRequest = { confirmDelete = false },
        title = { Text("Удалить статью?") },
        text = { Text("«${data.optString("title")}» нельзя будет восстановить.") },
        dismissButton = { TextButton({ confirmDelete = false }) { Text("Отмена") } },
        confirmButton = { TextButton({
            if (!deleting) {
                confirmDelete = false
                deleting = true
                scope.launch {
                    try { api.update("/articles/$id", JSONObject(), "DELETE"); deleted() }
                    catch (e: CancellationException) { throw e }
                    catch (e: Exception) { error = mobileOperationError(e) }
                    finally { deleting = false }
                }
            }
        }) { Text("Удалить") } })
    val fund = data.optJSONObject("fundraiser")
    val row = fund ?: data
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            ReadingSource(row)
            Text(row.optString("title"), style = MaterialTheme.typography.headlineSmall)
            if (!row.isNull("cover_url")) RemoteArtwork(api, row.getString("cover_url"),
                Modifier.fillMaxWidth().aspectRatio(1.6f), fit = true)
        }
        if (fund != null) {
            item {
                FundProgress(fund)
                SafeLinkText(fund.optString("description"), Modifier.padding(vertical = 12.dp))
                if (fund.optBoolean("open")) {
                    CoinActionButton(api, CoinAction.Fund(id, fund.getString("title"))) { retry++ }
                }
            }
            items(data.objectItems("donations")) { donation ->
                val user = donation.optJSONObject("user")
                Text((user?.optString("first_name") ?: "Анонимно") + " · ${donation.optLong("amount")} монет")
                if (donation.optString("message").isNotBlank()) Text(donation.optString("message"))
            }
        } else {
            item {
                if (mine) {
                    TextButton({ edit(data) }, enabled = !deleting) { Text("Редактировать") }
                    TextButton({ confirmDelete = true }, enabled = !deleting) { Text("Удалить статью") }
                }
                if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
                if (!data.isNull("route_id")) ArticleRoute(api, data.getString("route_id"))
            }
            val blocks = data.objectItems("blocks")
            if (blocks.isEmpty()) item { Text(data.optString("body")) }
            items(blocks) { block ->
                ArticleBlock(api, block)
            }
        }
    }
}

@Composable
private fun ArticleBlock(api: SocialnetApi, block: JSONObject) {
    when (block.optString("kind")) {
        "img" -> {
            RemoteArtwork(api, "/media/${block.optString("media_id")}/full?acl=2", Modifier.fillMaxWidth().aspectRatio(1f), fit = true)
            Text(block.optString("caption"), style = MaterialTheme.typography.bodySmall)
        }
        "hr" -> HorizontalDivider()
        "h2", "h3" -> Text(readingSpans(block.optJSONArray("spans")), style = MaterialTheme.typography.titleLarge)
        "ul", "ol" -> {
            val list = block.optJSONArray("items") ?: JSONArray()
            Column {
                repeat(list.length()) { i ->
                    val prefix = if (block.optString("kind") == "ul") "• " else "${i + 1}. "
                    SafeLinkText(prefix + readingSpans(list.optJSONArray(i)))
                }
            }
        }
        else -> SafeLinkText(readingSpans(block.optJSONArray("spans")))
    }
}

@Composable
private fun ArticleRoute(api: SocialnetApi, id: String) {
    var route by remember(id) { mutableStateOf<JSONObject?>(null) }
    var failed by remember(id) { mutableStateOf(false) }
    LaunchedEffect(id) {
        try { route = api.request("/routes/" + Uri.encode(id), allowOffline = false) }
        catch (e: CancellationException) { throw e }
        catch (_: Exception) { failed = true }
    }
    route?.let { data ->
        Text(data.optString("title"), style = MaterialTheme.typography.titleMedium)
        val lines = remember(data) { data.atlasLines() }
        val points = lines.flatten()
        if (points.isNotEmpty()) AtlasMap(api, fitAtlas(points), lines = lines) {}
    }
    if (failed) Text("Маршрут недоступен")
}

internal fun readingSpans(spans: JSONArray?): String = buildString {
    if (spans != null) for (i in 0 until spans.length()) {
        val span = spans.optJSONObject(i) ?: continue
        append(span.optString("text"))
        if (span.optString("t") == "a" && !span.isNull("href")) append(" (${span.optString("href")})")
    }
}

@Composable
private fun ArticleEditorDialog(api: SocialnetApi, seed: JSONObject, onClose: () -> Unit, onSaved: () -> Unit) {
    val scope = rememberCoroutineScope()
    var title by remember(seed) { mutableStateOf(seed.optString("title")) }
    var body by remember(seed) { mutableStateOf(seed.optString("body")) }
    var error by remember(seed) { mutableStateOf("") }
    var busy by remember(seed) { mutableStateOf(false) }
    var confirm by remember { mutableStateOf(false) }
    val published = seed.optString("status") == "published"
    val context = LocalContext.current
    val originalCover = if (seed.isNull("cover_media_id")) null else seed.optString("cover_media_id")
    val originalRoute = if (seed.isNull("route_id")) null else seed.optString("route_id")
    var cover by remember(seed) { mutableStateOf(originalCover) }
    var route by remember(seed) { mutableStateOf(originalRoute) }
    var routes by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var menu by remember { mutableStateOf(false) }
    var intoBody by remember { mutableStateOf(false) }
    var preview by remember { mutableStateOf<List<JSONObject>?>(null) }
    var unpublish by remember { mutableStateOf(false) }
    fun request(block: suspend () -> Unit) {
        if (busy) return
        busy = true
        error = ""
        scope.launch {
            try { block() }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = mobileOperationError(e) }
            finally { busy = false }
        }
    }
    val image = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) request {
            val photo = preparePostPhoto(context, uri)
            val media = api.upload("/media", "article.jpg", "image/jpeg", photo.bytes).getString("id")
            if (intoBody) {
                val updated = "$body\n\n![Фото](media:$media)\n"
                if (updated.postLength() <= 100000) { body = updated; preview = null }
                else error = "Не хватает места для фото. Сократите текст."
            } else cover = media
        }
    }
    fun save(publish: Boolean) {
        if (busy || title.isBlank() || (publish && body.isBlank())) return
        busy = true
        scope.launch {
            try {
                val payload = JSONObject().put("title", title.trim()).put("body", body)
                    .put("status", if (publish) "published" else "draft")
                if (cover != originalCover) payload.put("cover_media_id", cover ?: JSONObject.NULL)
                if (route != originalRoute) payload.put("route_id", route ?: JSONObject.NULL)
                if (seed.has("id")) api.update("/articles/${seed.getLong("id")}", payload, "PATCH")
                else api.request("/articles", payload)
                onSaved()
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = mobileOperationError(e) }
            finally { busy = false }
        }
    }
    fun close() {
        if (busy) return
        if (title == seed.optString("title") && body == seed.optString("body") && cover == originalCover && route == originalRoute) onClose() else confirm = true
    }
    AlertDialog(onDismissRequest = ::close, title = { Text(if (published) "Правка статьи" else "Новая статья") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                SocialTextField(title, { if (it.postLength() <= 150) title = it }, Modifier.fillMaxWidth(),
                    label = { Text("Заголовок") }, enabled = !busy)
                cover?.let {
                    RemoteArtwork(api, "/media/$it/thumb?acl=2", Modifier.fillMaxWidth().height(128.dp), fit = true)
                    TextButton({ cover = null }, enabled = !busy) { Text("Убрать обложку") }
                }
                Row(Modifier.horizontalScroll(rememberScrollState())) {
                    TextButton({ intoBody = false; image.launch("image/*") }, enabled = !busy) { Text("Обложка") }
                    TextButton({ intoBody = true; image.launch("image/*") }, enabled = !busy) { Text("Фото в текст") }
                    Box {
                        TextButton({ request {
                            routes = api.request("/routes?limit=100", allowOffline = false).objectItems()
                            menu = true
                        } }, enabled = !busy) { Text(if (route == null) "Маршрут" else "Изменить маршрут") }
                        DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                            DropdownMenuItem(text = { Text("Без маршрута") }, onClick = { route = null; menu = false })
                            routes.forEach { row ->
                                DropdownMenuItem(text = { Text(row.optString("title")) },
                                    onClick = { route = row.getString("id"); menu = false })
                            }
                        }
                    }
                }
                routes.find { it.optString("id") == route }?.let { Text(it.optString("title")) }
                if (preview == null) {
                    SocialTextField(body, { if (it.postLength() <= 100_000) body = it }, Modifier.fillMaxWidth(),
                        label = { Text("Текст") }, minLines = 5, maxLines = 16, enabled = !busy)
                    Text("## Заголовок · **жирный** · *курсив* · [ссылка](https://…)", style = MaterialTheme.typography.bodySmall)
                } else preview.orEmpty().forEach { ArticleBlock(api, it) }
                TextButton({
                    if (preview != null) preview = null
                    else request { preview = api.request("/articles/preview", JSONObject().put("body", body)).objectItems("blocks") }
                }, enabled = !busy) { Text(if (preview == null) "Предпросмотр" else "Вернуться к тексту") }
                if (published) TextButton({ unpublish = true }, enabled = !busy && title.isNotBlank()) { Text("Снять в черновики") }
                if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
            }
        }, confirmButton = {
            Button(enabled = !busy && title.isNotBlank() && body.isNotBlank(), onClick = { save(true) }) {
                Text(if (published) "Обновить" else "Опубликовать")
            }
        }, dismissButton = {
            Row {
                TextButton(onClick = ::close, enabled = !busy) { Text("Отмена") }
                if (!published) TextButton(enabled = !busy && title.isNotBlank(), onClick = { save(false) }) { Text("В черновики") }
            }
        })
    if (unpublish) AlertDialog(onDismissRequest = { unpublish = false }, title = { Text("Снять с публикации?") },
        confirmButton = { TextButton({ unpublish = false; save(false) }) { Text("В черновики") } },
        dismissButton = { TextButton({ unpublish = false }) { Text("Отмена") } })
    if (confirm) AlertDialog(onDismissRequest = { confirm = false }, title = { Text("Выйти без сохранения?") },
        confirmButton = { TextButton(onClick = onClose) { Text("Выйти") } },
        dismissButton = { TextButton(onClick = { confirm = false }) { Text("Продолжить") } })
}
