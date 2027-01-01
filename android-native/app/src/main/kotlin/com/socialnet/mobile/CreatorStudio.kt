package com.socialnet.mobile

import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

private fun JSONObject.studioText(key: String) = if (isNull(key)) "" else optString(key)

private typealias SubmitStudio = (JSONObject) -> Unit

@Composable
private fun StudioCard(content: @Composable ColumnScope.() -> Unit) {
    OutlinedCard(Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp), content = content)
    }
}

@Composable
private fun StudioChoice(label: String, options: List<Pair<Long, String>>, busy: Boolean, select: (Long) -> Unit) {
    var expanded by remember { mutableStateOf(false) }
    Box {
        OutlinedButton(enabled = !busy, onClick = { expanded = true }) { Text("$label  ▾") }
        SocialDropdownMenu(expanded, { expanded = false }) {
            options.forEach { (id, name) ->
                SocialDropdownMenuItem(text = { Text(name) }, onClick = { expanded = false; select(id) })
            }
        }
    }
}

@Composable
private fun StudioLink(title: String, path: String) {
    val context = LocalContext.current
    TextButton(onClick = { openSection(context, path) }) { Text(title) }
}

@Composable
internal fun CreatorStudio(api: SocialnetApi, detailed: Boolean = false) {
    var group by rememberSaveable { mutableLongStateOf(0L) }
    var area by rememberSaveable { mutableStateOf("") }
    var query by rememberSaveable { mutableStateOf("") }
    var version by remember { mutableIntStateOf(0) }
    var data by remember(api, group, area) { mutableStateOf<JSONObject?>(null) }
    var panel by remember(api, group) { mutableStateOf<JSONObject?>(null) }
    var error by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(true) }
    var sending by remember { mutableStateOf(false) }
    val busy = loading || sending
    val scope = rememberCoroutineScope()
    val messages = remember { SnackbarHostState() }
    LaunchedEffect(api, group, area, version) {
        loading = true
        error = ""
        try {
            val result = api.request(studioPath(group, area), allowOffline = false)
            require(result.has("posts")) { "Сервер не вернул статистику" }
            data = result
            if (group != 0L) panel = api.request("/studio?panel=1&community=$group", allowOffline = false)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = mobileOperationError(e)
        } finally {
            loading = false
        }
    }
    val submit: SubmitStudio = { body ->
        if (!sending && !loading && error.isEmpty()) {
            sending = true
            scope.launch {
                try {
                    api.request("/studio", body)
                    loading = true
                    version++
                    scope.launch { messages.showSnackbar("Изменения сохранены") }
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    scope.launch { messages.showSnackbar(mobileOperationError(e)) }
                } finally {
                    sending = false
                }
            }
        }
    }
    val posts = data?.objectItems("posts").orEmpty()
    val groups = listOf(0L to "Личные записи") + data?.objectItems("groups").orEmpty().map {
        it.optLong("id") to it.optString("name")
    }
    Box(Modifier.fillMaxSize().imePadding()) {
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                StudioChoice(groups.find { it.first == group }?.second ?: "Сообщество", groups, busy) { group = it }
                Row {
                    TextButton(enabled = !busy, onClick = { version++ }) { Text("Обновить") }
                    StudioLink("По датам", "statistics")
                    if (group != 0L && error.isNotEmpty()) TextButton(onClick = { group = 0L }) { Text("К личным") }
                }
                if (!detailed) StudioLink("Аналитика клипов и пробных показов", "studio/insights")
                StudioLink("Материалы и платные подписки", "digital")
                if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
            }
            if (data == null || error.isNotEmpty()) return@LazyColumn
            if (posts.any { it.optBoolean("trial") }) item { TrialComparison(posts) }
            item {
                StudioCard {
                    Text("Аудитория", style = MaterialTheme.typography.titleLarge)
                    val fields = listOf("reach" to "Просмотры", "likes" to "Реакции",
                        "comments" to "Комментарии", "shares" to "Пересылки")
                    fields.chunked(2).forEach { pair ->
                        Row(Modifier.fillMaxWidth()) {
                            pair.forEach { (field, title) ->
                                Column(Modifier.weight(1f)) {
                                    Text(posts.sumOf { it.optLong(field) }.toString(), style = MaterialTheme.typography.headlineSmall)
                                    Text(title, style = MaterialTheme.typography.bodyMedium)
                                }
                            }
                        }
                    }
                    Text("До 100 последних записей. Уникальные зрители учитываются отдельно для каждой записи.",
                        style = MaterialTheme.typography.bodySmall)
                }
            }
            panel?.takeIf { it.optBoolean("manage") }?.let { info ->
                item(key = "rules-$group") { StudioRules(group, info, busy, submit) }
            }
            items(data?.objectItems("invites").orEmpty(), key = { "invite-${it.optLong("id")}" }) { invite ->
                StudioCard {
                    val id = invite.optLong("id")
                    Text("@${invite.optString("username")} приглашает в соавторы")
                    StudioLink(invite.optString("title").ifBlank { "Запись №$id" }, "p/$id")
                    Text("После согласия запись появится в профиле и ленте подписчиков.")
                    Row {
                        TextButton(enabled = !busy, onClick = { submit(postAction("accept", id)) }) { Text("Принять") }
                        TextButton(enabled = !busy, onClick = { submit(postAction("leave", id)) }) { Text("Отклонить") }
                    }
                }
            }
            item {
                StudioCard {
                    Text("Рядом с вами", style = MaterialTheme.typography.titleMedium)
                    OutlinedTextField(query, { query = it.take(80) }, Modifier.fillMaxWidth(), singleLine = true, label = { Text("Город или место") })
                    Row {
                        TextButton(enabled = !busy && query.isNotBlank(), onClick = { area = query.trim() }) { Text("Найти") }
                        if (area.isNotEmpty()) TextButton(enabled = !busy, onClick = { query = ""; area = "" }) { Text("Очистить") }
                    }
                    val local = data?.objectItems("local_groups").orEmpty()
                    val events = data?.objectItems("nearby").orEmpty()
                    if (area.isNotEmpty() && local.isEmpty() && events.isEmpty()) Text("По запросу «$area» ничего не найдено")
                    local.forEach { StudioLink(it.optString("name"), "c/" + Uri.encode(it.optString("slug"))) }
                    events.forEach { StudioLink(it.optString("title") + " · " + it.optString("place") + " · " +
                        it.optString("starts_at").take(10), "events/" + it.optLong("id")) }
                }
            }
            item { Text(if (posts.isEmpty()) "Пока нет записей" else "Публикации", style = MaterialTheme.typography.titleLarge) }
            items(posts, key = { it.getLong("id") }) { post ->
                StudioPost(post, group == 0L, data?.objectItems("shops").orEmpty(), busy, submit)
            }
        }
        SnackbarHost(messages, Modifier.align(androidx.compose.ui.Alignment.BottomCenter))
    }
}

private fun postAction(action: String, id: Long) = JSONObject().put("action", action).put("post_id", id)

@Composable
private fun StudioPost(post: JSONObject, personal: Boolean, shops: List<JSONObject>, busy: Boolean, submit: SubmitStudio) {
    val id = post.getLong("id")
    var expanded by rememberSaveable(id) { mutableStateOf(false) }
    StudioCard {
        StudioLink(post.optString("title").ifBlank { "Запись №$id" }, "p/$id")
        Text("${post.optLong("reach")} просм. · ${post.optLong("likes")} реакц. · " +
            "${post.optLong("comments")} коммент. · ${post.optLong("shares")} пересылок")
        if (post.optBoolean("trial")) {
            Button(enabled = !busy, onClick = { submit(postAction("publish", id)) }) { Text("Завершить пробный показ") }
        }
        post.objectItems("clips").forEach { video ->
            Text(video.optString("title").ifBlank { "Клип" }, style = MaterialTheme.typography.titleMedium)
            val total = video.optLong("plays")
            Text("Начали за 30 дней · $total")
            for ((field, title) in listOf("quarter" to "25%", "half" to "50%", "three" to "75%", "finish" to "Досмотрели ≥ 95%")) {
                val count = video.optLong(field)
                Text("$title · $count · ${clipPercent(count, total)}%")
                LinearProgressIndicator(progress = { (count.toFloat() / total.coerceAtLeast(1)).coerceIn(0f, 1f) },
                    modifier = Modifier.fillMaxWidth())
            }
            ClipInsights(video)
            Text("Подписались в течение суток · ${video.optLong("converted")}")
        }
        if (personal) {
            TextButton(onClick = { expanded = !expanded }) { Text(if (expanded) "Свернуть" else "Соавторы и товар") }
            if (expanded) {
                val partners = post.objectItems("partners")
                Text("До трёх взаимных подписчиков с открытым профилем. Правка текста или аудитории снимает соавторство.")
                partners.forEach { partner ->
                    val name = partner.optString("name")
                    Text("@$name · " + if (partner.optBoolean("accepted")) "Соавтор" else "Ожидает")
                    TextButton(enabled = !busy, onClick = { submit(postAction("remove", id).put("username", name)) }) { Text("Убрать @$name") }
                }
                if (partners.size < 3) {
                    var name by rememberSaveable(id, partners.size) { mutableStateOf("") }
                    val username = name.trim().removePrefix("@")
                    OutlinedTextField(name, { name = it.take(35) }, Modifier.fillMaxWidth(), singleLine = true, label = { Text("@имя друга") })
                    Button(enabled = !busy && username.isNotBlank(), onClick = { submit(postAction("invite", id).put("username", username)) }) { Text("Пригласить") }
                }
                val previous = post.optLong("product_id")
                if (previous != 0L || shops.isNotEmpty()) {
                    var product by rememberSaveable(id, previous) { mutableLongStateOf(previous) }
                    val options = listOf(0L to "Без товара") + shops.map { it.optLong("id") to it.optString("title") }
                    StudioChoice(options.find { it.first == product }?.second ?: "Товар №$product", options, busy) { product = it }
                    Button(enabled = !busy && previous != product, onClick = { submit(postAction("product", id).put("product_id", product)) }) { Text("Сохранить товар") }
                } else StudioLink("Добавить свой товар в Маркет", "market")
            }
        }
    }
}

@Composable
private fun StudioRules(id: Long, info: JSONObject, busy: Boolean, submit: SubmitStudio) {
    val rules = info.optJSONObject("rules") ?: return
    var expanded by rememberSaveable(id) { mutableStateOf(false) }
    StudioCard {
        Text("Участники · ${rules.optLong("members")}    Заявки · ${rules.optLong("pending")}    Подписки · ${rules.optLong("paid")}")
        TextButton(onClick = { expanded = !expanded }) { Text(if (expanded) "Свернуть" else "Правила, заявки и подписка") }
        if (expanded) {
            var city by rememberSaveable(id, rules.studioText("city")) { mutableStateOf(rules.studioText("city")) }
            var words by rememberSaveable(id, rules.studioText("words")) { mutableStateOf(rules.studioText("words")) }
            var links by rememberSaveable(id, rules.optBoolean("links")) { mutableStateOf(rules.optBoolean("links")) }
            var days by rememberSaveable(id, rules.optInt("auto_days")) { mutableStateOf(rules.optInt("auto_days").toString()) }
            var price by rememberSaveable(id, info.optInt("price")) { mutableStateOf(info.optInt("price").toString()) }
            val previous = info.objectItems("notes")
            var note by rememberSaveable(id, previous.firstOrNull()?.optLong("id")) { mutableStateOf("") }
            var confirm by remember { mutableStateOf(false) }
            Text("Принято автоматически · ${rules.optLong("approved")}    Остановлено комментариев · ${rules.optLong("blocked")}")
            OutlinedTextField(city, { city = it.take(80) }, Modifier.fillMaxWidth(), label = { Text("Город") }, singleLine = true)
            OutlinedTextField(words, { words = it }, Modifier.fillMaxWidth(), label = { Text("Стоп-фразы, по одной в строке") }, maxLines = 6)
            Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                Checkbox(links, { links = it })
                Text("Блокировать ссылки в комментариях")
            }
            Text("Автоприём при подтверждённой почте. Укажите минимальный возраст аккаунта в днях. Ноль отключает автоприём или продажу подписки.")
            OutlinedTextField(days, { days = it }, Modifier.fillMaxWidth(), label = { Text("Возраст аккаунта · 0–3650") }, singleLine = true)
            OutlinedTextField(price, { price = it }, Modifier.fillMaxWidth(), label = { Text("Монет за 30 дней · 0–100000") }, singleLine = true)
            val valid = validStudioRules(city, words, days, price)
            if (!valid) Text("Проверьте числа и список фраз (до 50 строк и 2000 байт).", color = MaterialTheme.colorScheme.error)
            Button(enabled = !busy && valid, onClick = {
                submit(JSONObject().put("action", "rules").put("community_id", id).put("city", city.trim())
                    .put("words", words.trim()).put("links", links).put("auto_days", days.toInt()).put("price", price.toInt()))
            }) { Text("Сохранить правила") }
            OutlinedTextField(note, { note = it.take(3000) }, Modifier.fillMaxWidth(), label = { Text("Материал для подписчиков") }, maxLines = 8)
            Button(enabled = !busy && note.isNotBlank(), onClick = { confirm = true }) { Text("Опубликовать") }
            if (confirm) AlertDialog(onDismissRequest = { confirm = false },
                title = { Text("Опубликовать материал для платных подписчиков?") },
                confirmButton = { TextButton(enabled = !busy, onClick = {
                    confirm = false
                    submit(JSONObject().put("action", "note").put("community_id", id).put("body", note.trim()))
                }) { Text("Опубликовать") } },
                dismissButton = { TextButton(onClick = { confirm = false }) { Text("Отмена") } })
            previous.forEach { Text(it.optString("body")) }
        }
    }
}
