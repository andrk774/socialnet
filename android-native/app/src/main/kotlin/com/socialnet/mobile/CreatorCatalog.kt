package com.socialnet.mobile

import android.net.Uri
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

internal fun catalogFilter(uri: Uri) = when {
    uri.getQueryParameter("library") == "1" -> "library=1"
    else -> uri.getQueryParameter("author")?.toLongOrNull()?.takeIf { it > 0 }?.let { "author=$it" }.orEmpty()
}

@Composable
internal fun CreatorCatalog(api: SocialnetApi, uri: Uri) {
    val context = LocalContext.current
    var owner by remember { mutableLongStateOf(0) }
    var filter by remember { mutableStateOf(catalogFilter(uri)) }
    var reload by remember { mutableIntStateOf(0) }
    var before by remember(filter, reload) { mutableStateOf(uri.getQueryParameter("before")?.toLongOrNull()
        ?.takeIf { it > 0 && reload == 0 && filter == catalogFilter(uri) }) }
    var data by remember(filter, before, reload) { mutableStateOf<JSONObject?>(null) }
    var error by remember(filter, before, reload) { mutableStateOf("") }
    var edit by remember { mutableStateOf<JSONObject?>(null) }
    var archive by remember { mutableStateOf(false) }
    LaunchedEffect(filter, before, reload) {
        try {
            val me = api.request("/users/me", allowOffline = false)
            require(owner == 0L || owner == me.getLong("id"))
            owner = me.getLong("id")
            val path = "/creator-products?limit=10" + (if (filter.isEmpty()) "" else "&$filter") +
                (before?.let { "&before=$it" } ?: "")
            data = api.request(path, allowOffline = false)
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { error = "Не удалось загрузить материалы." }
    }
    val next = data?.optLong("next_cursor")?.takeIf { it > 0 && it < (before ?: Long.MAX_VALUE) }
    val mine = "author=$owner"
    Column {
        Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("" to "Витрина", "library=1" to "Покупки и подписки", mine to "Мои товары").forEach { (query, label) ->
                FilterChip(filter == query, { filter = query; reload++ }, label = { Text(label) }, enabled = owner > 0)
            }
            TextButton({ openSection(context, "wallet") }) { Text("Кошелёк") }
        }
        key(filter, before, reload) {
            val rows = data?.objectItems().orEmpty()
            LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)) {
                item {
                    if (filter == mine) Button({ archive = false; edit = JSONObject() }) { Text("Новый материал") }
                    if (error.isNotEmpty()) {
                        Text(error)
                        TextButton({ reload++ }) { Text("Повторить") }
                    } else if (data == null) LinearProgressIndicator(Modifier.fillMaxWidth())
                    else if (rows.isEmpty()) Text("Пока нет материалов")
                }
                items(rows, key = { it.getLong("id") }) { row ->
                    val id = row.getLong("id")
                    val name = row.getString("username")
                    val title = row.getString("title")
                    val price = row.getLong("price")
                    val author = row.getLong("author_id")
                    val own = author == owner
                    val sub = row.optString("kind") == "subscription"
                    val archived = row.getBoolean("archived")
                    val body = if (row.isNull("body")) "" else row.getString("body")
                    var expanded by remember { mutableStateOf(false) }
                    ElevatedCard(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(title, style = MaterialTheme.typography.titleLarge)
                            TextButton({ filter = "author=$author" }) { Text("@$name") }
                            Text(row.getString("description"))
                            Text("$price монет" + if (sub) " за 30 дней без автопродления" else " · разовая покупка")
                            if (archived) Text("Продажи остановлены")
                            if (!row.isNull("expires_at")) Text("Срок доступа до ${coinDate(row.getString("expires_at"))}")
                            if (body.isNotEmpty()) {
                                TextButton({ expanded = !expanded }) { Text(if (expanded) "Свернуть" else "Читать") }
                                if (expanded) SelectionContainer { Text(body) }
                            } else if (!own && !archived) {
                                CoinActionButton(api, CoinAction.Product(id, name, title, price, sub)) { reload++ }
                            }
                            if (own) {
                                Text("Всего продаж · ${row.optLong("sales")}")
                                if (sub && body.length < 63998) OutlinedButton({ archive = false; edit = row }) { Text("Добавить запись") }
                                if (!archived) TextButton({ archive = true; edit = row }) { Text("Остановить продажи") }
                            }
                        }
                    }
                }
                item {
                    if (next != null) OutlinedButton({ before = next }) { Text("Следующая страница") }
                    if (before != null) TextButton({ before = null }) { Text("В начало") }
                }
            }
        }
    }
    edit?.let { target ->
        CreatorEditor(api, owner, target, archive, { edit = null }) { edit = null; reload++ }
    }
}

@Composable
private fun CreatorEditor(api: SocialnetApi, owner: Long, item: JSONObject, archive: Boolean,
                          close: () -> Unit, saved: () -> Unit) {
    val scope = rememberCoroutineScope()
    val id = item.optLong("id")
    var title by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var price by remember { mutableStateOf("") }
    var body by remember { mutableStateOf("") }
    var subscription by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var confirm by remember { mutableStateOf(archive) }
    val amount = coinAmount(price, 100000)
    val limit = if (id == 0L) 16000 else minOf(16000, 63998 - item.optString("body").length)
    val valid = archive || body.isNotBlank() && (id > 0 || title.isNotBlank() && description.isNotBlank() && amount != null)
    fun send() {
        if (busy || !valid) return
        busy = true
        scope.launch {
            try {
                val payload = JSONObject()
                if (!archive) payload.put("body", body.trim())
                val path = when {
                    archive -> "/creator-products/$id"
                    id > 0 -> "/creator-products/$id/notes"
                    else -> {
                        payload.put("title", title.trim()).put("description", description.trim()).put("price", amount)
                            .put("kind", if (subscription) "subscription" else "digital")
                        "/creator-products"
                    }
                }
                val result = api.walletWrite(owner, path, payload, if (archive) "DELETE" else "POST") {
                    MobileSync.get(api.app).api === api && busy
                }
                if (id == 0L) require(result.optLong("id") > 0)
                saved()
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = coinError(e); confirm = archive }
            finally { busy = false }
        }
    }
    AlertDialog(onDismissRequest = { if (!busy) close() },
        title = { Text(when { archive -> "Остановить продажи?"; id > 0 -> "Запись для подписчиков"; else -> "Новый материал" }) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (confirm) {
                    Text(when {
                        archive -> "«${item.optString("title")}» останется у покупателей."
                        id > 0 -> "Добавить запись в «${item.optString("title")}»? Её увидят действующие подписчики."
                        else -> "Опубликовать «$title» за $price монет" + (if (subscription) " на 30 дней" else "") +
                            "? Изменить цену и исходный текст после публикации нельзя."
                    })
                } else {
                    if (id == 0L) {
                        FilterChip(subscription, { subscription = !subscription }, label = { Text("Подписка на 30 дней") })
                        OutlinedTextField(title, { if (it.length <= 120) title = it }, label = { Text("Название") })
                        OutlinedTextField(description, { if (it.length <= 600) description = it }, label = { Text("Описание") })
                        OutlinedTextField(price, { price = it }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            label = { Text("От 1 до 100 000 монет") })
                    }
                    OutlinedTextField(body, { if (it.length <= limit) body = it }, minLines = 4, maxLines = 12,
                        label = { Text("Текст для покупателей") }, supportingText = { Text("${body.length} / $limit") })
                }
                if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
            }
        },
        confirmButton = { Button({ if (confirm) send() else confirm = true }, enabled = !busy && valid) {
            Text(if (confirm) "Подтвердить" else "Проверить")
        } },
        dismissButton = { TextButton({ if (confirm && !archive) confirm = false else close() }, enabled = !busy) {
            Text(if (confirm && !archive) "Изменить" else "Отмена")
        } })
}
