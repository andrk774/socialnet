package com.socialnet.mobile

import android.app.Activity
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

internal data class MarketLine(val id: Long, val seller: Long, val title: String, val price: Long, val quantity: Int) {
    val subtotal get() = price * quantity
    fun expected() = JSONObject().put("id", id).put("seller_id", seller).put("title", title)
        .put("price", price).put("quantity", quantity)
}

internal fun checkedCart(rows: List<JSONObject>, owner: Long): List<MarketLine>? {
    if (owner <= 0 || rows.size !in 1..50) return null
    var last = 0L
    return rows.map { row ->
        val id = row.optLong("id")
        val seller = row.optLong("seller_id")
        val title = row.optString("title")
        val price = row.optLong("price")
        val count = row.optLong("quantity")
        if (id <= last || seller <= 0 || seller == owner || title.isBlank() || !row.optBoolean("active") ||
            price !in 1L..1000000L || count !in 1L..99L || count > row.optLong("stock")) return null
        last = id
        MarketLine(id, seller, title, price, count.toInt())
    }
}

internal fun marketTransitions(status: String, seller: Boolean): List<Pair<String, String>> = buildList {
    if (seller && status == "new") add("accepted" to "Принять")
    if (seller && status == "accepted") add("shipped" to "Отправить")
    if (!seller && status == "shipped") add("completed" to "Подтвердить получение")
    if (status == "new" || status == "accepted") add("cancelled" to "Отменить заказ")
}

private val orderStates = mapOf("new" to "Новый", "accepted" to "Принят", "shipped" to "Отправлен",
    "completed" to "Завершён", "cancelled" to "Отменён")

private data class MarketChange(val id: Long, val title: String, val total: Long, val status: String, val label: String)

@Composable
internal fun NativeMarket(api: SocialnetApi, onBack: () -> Unit) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val uri = remember { Uri.parse((context as? Activity)?.intent?.getStringExtra("url") ?: "/market") }
    var product by remember { mutableStateOf(uri.getQueryParameter("product")?.toLongOrNull()?.takeIf { it > 0 }) }
    var tab by remember { mutableStateOf(if (uri.getQueryParameter("tab") == "exchange") "exchange" else "catalog") }
    var query by remember { mutableStateOf("") }
    var owner by remember { mutableLongStateOf(0L) }
    var rows by remember(tab, query, product) { mutableStateOf<List<JSONObject>>(emptyList()) }
    var cart by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    var editor by remember { mutableStateOf<JSONObject?>(null) }
    var feedback by remember { mutableStateOf<Long?>(null) }
    var contact by remember { mutableStateOf<ChatContact?>(null) }
    var proposal by remember { mutableStateOf<List<MarketLine>?>(null) }
    var change by remember { mutableStateOf<MarketChange?>(null) }
    var notice by remember { mutableStateOf("") }
    var foreground by remember { mutableStateOf(false) }
    val actions = rememberDiscoveryActions(api)
    val busy = loading || actions.busy
    fun current() = foreground && MobileSync.get(context).api === api && api.hasSession()
    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) foreground = true
            if (event == Lifecycle.Event.ON_PAUSE) {
                foreground = false
                proposal = null
                change = null
                notice = ""
            }
        }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }
    BackHandler(enabled = tab != "catalog") { tab = "catalog" }
    LaunchedEffect(api, tab, query, product, actions.revision, foreground) {
        if (!foreground || tab == "exchange") return@LaunchedEffect
        actions.error = ""
        loading = true
        try {
            if (query.isNotBlank()) delay(300)
            val active = api.fresh("/users/me").getLong("id")
            require(owner == 0L || owner == active)
            owner = active
            val basket = api.fresh("/market/cart")
            require(basket.getString("payment_mode") == "coins")
            cart = basket.objectItems()
            rows = when (tab) {
                "orders" -> api.fresh("/market/orders").objectItems()
                "cart" -> cart
                else -> {
                    val selected = product?.takeIf { tab == "catalog" && query.isBlank() }
                    val path = "/market?q=${Uri.encode(query.trim())}&mine=${tab == "mine"}" + (selected?.let { "&product=$it" } ?: "")
                    api.fresh(path).objectItems()
                }
            }
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { rows = emptyList(); actions.error = discoveryFailure(e) }
        finally { loading = false }
    }
    fun quantity(id: Long, count: Int) {
        if (!busy && count in 0..99) actions.run {
            api.update("/market/cart", JSONObject().put("product_id", id).put("quantity", count), "PUT")
            notice = if (count == 0) "Товар убран из корзины." else "В корзине · $count шт."
        }
    }
    fun chat(id: Long, name: String) { if (id > 0 && name.isNotBlank()) contact = ChatContact(id, "@$name", name, "") }
    DiscoveryFrame("Маркет", onBack, { actions.reload() }, busy) {
        DiscoveryChips(listOf("catalog" to "Каталог", "exchange" to "Обмен и помощь",
            "cart" to "Корзина · ${cart.size}", "orders" to "Заказы", "mine" to "Мой магазин"),
            tab, !actions.busy) { tab = it; query = ""; actions.error = ""; notice = "" }
        if (actions.error.isNotEmpty()) Text(actions.error, color = MaterialTheme.colorScheme.error)
        if (notice.isNotBlank()) Text(notice)
        if (tab == "exchange") key(actions.revision) { MarketExchange(api) }
        else if (tab == "catalog" || tab == "mine") {
            if (product != null && tab == "catalog") TextButton({ product = null }) { Text("Весь каталог") }
            DiscoveryField("Поиск товаров и услуг", query, 100) { query = it }
            MarketListings(rows, cart, owner, tab == "mine", busy, { editor = it }, { feedback = it }, ::quantity, ::chat)
        } else if (tab == "cart") {
            val checked = checkedCart(cart, owner)
            LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(bottom = 24.dp)) {
                item {
                    Text("При заказе монеты резервируются. При отмене до отправки они вернутся в кошелёк. Продавец получит оплату после подтверждения получения.")
                    if (cart.isEmpty() && !loading) Text("Корзина пуста")
                }
                items(cart, key = { it.getLong("id") }) { row ->
                    val id = row.getLong("id")
                    val n = row.getInt("quantity")
                    Text(row.getString("title"), style = MaterialTheme.typography.titleMedium)
                    Text("$n × ${row.getLong("price")} монет")
                    Row {
                        TextButton({ quantity(id, n - 1) }, enabled = !busy && n > 1) { Text("−") }
                        TextButton({ quantity(id, n + 1) }, enabled = !busy && n < minOf(row.optInt("stock"), 99)) { Text("+") }
                        TextButton({ quantity(id, 0) }, enabled = !busy) { Text("Убрать") }
                    }
                }
                item {
                    if (checked != null) Button({ proposal = checked }, enabled = !busy && actions.error.isBlank()) {
                        Text("Оформить · ${checked.sumOf { it.subtotal }} монет")
                    } else if (cart.isNotEmpty()) Text("Проверьте остатки и количество. Лимит заказа — 50 позиций.")
                    TextButton({ openSection(context, "wallet") }) { Text("Кошелёк") }
                }
            }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(14.dp), contentPadding = PaddingValues(bottom = 24.dp)) {
                if (rows.isEmpty() && !loading) item { Text("Заказов пока нет") }
                items(rows, key = { it.getLong("id") }) { order ->
                    val seller = owner == order.getLong("seller_id")
                    val other = if (seller) "buyer" else "seller"
                    val id = order.getLong("id")
                    val status = order.getString("status")
                    val total = order.getLong("quantity") * order.getLong("unit_price")
                    val title = order.getString("title")
                    ElevatedCard(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(14.dp)) {
                            Text("№$id · ${orderStates[status] ?: status}", style = MaterialTheme.typography.titleLarge)
                            Text("$title · ${order.getInt("quantity")} шт. · $total монет")
                            Text(if (seller) "Продажа" else "Покупка")
                            if (order.optString("tracking").isNotBlank()) Text("Передача · ${order.optString("tracking")}")
                            TextButton({ chat(order.getLong("${other}_id"), order.getString(other)) }) { Text("Написать @${order.getString(other)}") }
                            marketTransitions(status, seller).forEach { (next, label) ->
                                OutlinedButton({ change = MarketChange(id, title, total, next, label) }, enabled = !busy) { Text(label) }
                            }
                            if (!seller && status == "completed") TextButton({ feedback = order.getLong("product_id") }) { Text("Оставить отзыв") }
                        }
                    }
                }
            }
        }
    }
    contact?.let { person -> ProfileConversation(api, person) { contact = null } }
    feedback?.let { id -> MarketReviews(api, id) { feedback = null } }
    editor?.let { item -> MarketEditor(api, item, { editor = null }) { editor = null; actions.reload() } }
    proposal?.let { lines ->
        val total = lines.sumOf { it.subtotal }
        DiscoveryDialog("Подтвердите заказ", "Зарезервировать $total", !busy, { proposal = null }, {
            val fresh = checkedCart(api.fresh("/market/cart").objectItems(), owner)
            if (fresh != lines) throw ApiFailure(409, "Корзина изменилась")
            val items = JSONArray().apply { lines.forEach { put(it.expected()) } }
            val attempts = api.coinAttempts(owner)
            val op = "/market/orders\n$items"
            val key = withContext(Dispatchers.IO) { attempts.start(op) }
            val payload = JSONObject().put("request_key", key).put("expected_total", total).put("expected_items", items)
            val response = api.walletWrite(owner, "/market/orders", payload) { current() && proposal == lines }
            require(response.optBoolean("replayed") || response.optInt("orders") == lines.size)
            withContext(Dispatchers.IO) { attempts.complete(op, key) }
            proposal = null
            notice = if (response.optBoolean("replayed")) "Заказ уже был оформлен. Повторного списания нет." else "Заказ оформлен."
            tab = "orders"
            actions.reload()
        }) {
            lines.forEach { Text("${it.title} · ${it.quantity} × ${it.price} монет · продавец №${it.seller}") }
            Text("Всего $total монет. Подтверждайте получение только после проверки заказа.")
        }
    }
    change?.let { intent ->
        var tracking by remember(intent) { mutableStateOf("") }
        val ship = intent.status == "shipped"
        DiscoveryDialog("${intent.label}?", intent.label, !ship || tracking.isNotBlank(), { change = null }, {
            api.walletWrite(owner, "/market/orders/${intent.id}/status",
                JSONObject().put("status", intent.status).put("tracking", tracking.trim())) { current() && change == intent }
            change = null
            actions.reload()
        }) { sending ->
            Text("Заказ №${intent.id} · ${intent.title} · ${intent.total} монет")
            if (intent.status == "completed") Text("Оплата перейдёт продавцу. Проверьте товар или услугу до подтверждения.")
            if (intent.status == "cancelled") Text("Монеты вернутся покупателю.")
            if (ship) DiscoveryField("Номер отправления или способ передачи", tracking, 200, enabled = !sending) { tracking = it }
        }
    }
}

@Composable
private fun MarketListings(
    rows: List<JSONObject>, cart: List<JSONObject>, owner: Long, mine: Boolean, busy: Boolean,
    edit: (JSONObject) -> Unit, reviews: (Long) -> Unit, add: (Long, Int) -> Unit, chat: (Long, String) -> Unit
) {
    var filters by remember { mutableStateOf(false) }
    var kind by remember { mutableStateOf("") }
    var category by remember { mutableStateOf("") }
    var max by remember { mutableStateOf("") }
    var onlyStock by remember { mutableStateOf(false) }
    var order by remember { mutableStateOf("") }
    var compared by remember { mutableStateOf(setOf<Long>()) }
    val goods = if (mine) rows else rows.filter {
        (kind.isEmpty() || it.optBoolean("is_service") == (kind == "service")) &&
            (category.isEmpty() || it.optString("category") == category) &&
            (!onlyStock || it.optInt("stock") > 0) &&
            (max.isEmpty() || it.optLong("price") <= (max.toLongOrNull() ?: 0))
    }.let { values ->
        when (order) {
            "low" -> values.sortedBy { it.optLong("price") }
            "high" -> values.sortedByDescending { it.optLong("price") }
            else -> values
        }
    }
    LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(bottom = 24.dp)) {
        item {
            if (mine) Button({ edit(JSONObject()) }, enabled = !busy) { Text("Добавить товар или услугу") }
            else {
                TextButton({ filters = !filters }) { Text("Фильтры и сравнение · ${goods.size} из ${rows.size}") }
                if (filters) {
                    DiscoveryChips(listOf("" to "Всё", "goods" to "Товары", "service" to "Услуги"), kind) { kind = it }
                    val categories = rows.map { it.optString("category") }.distinct().sorted()
                    DiscoveryChips(listOf("" to "Все категории") + categories.map { it to it }, category) { category = it }
                    DiscoveryField("Цена до", max, 7, numeric = true) { max = it }
                    DiscoveryToggle("Только в наличии", onlyStock) { onlyStock = it }
                    DiscoveryChips(listOf("" to "Новые", "low" to "Сначала дешевле", "high" to "Сначала дороже"), order) { order = it }
                    TextButton({ kind = ""; category = ""; max = ""; onlyStock = false; order = "" }) { Text("Сбросить фильтры") }
                }
                if (compared.isNotEmpty()) {
                    Text("Сравнение · ${compared.size}/4", style = MaterialTheme.typography.titleMedium)
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        rows.filter { it.optLong("id") in compared }.forEach { row ->
                            OutlinedCard(Modifier.width(164.dp)) {
                                Column(Modifier.padding(12.dp)) {
                                    Text(row.optString("title"), style = MaterialTheme.typography.titleMedium)
                                    Text("${row.optLong("price")} монет")
                                    Text("${row.optInt("stock")} шт.")
                                    Text(row.optString("category"))
                                    Text("@${row.optString("username")}")
                                    TextButton({ compared = compared - row.optLong("id") }) { Text("Убрать") }
                                }
                            }
                        }
                    }
                    TextButton({ compared = emptySet() }) { Text("Очистить сравнение") }
                }
            }
            if (goods.isEmpty() && !busy) Text("Предложений пока нет")
        }
        items(goods, key = { it.getLong("id") }) { row ->
            val id = row.getLong("id")
            val seller = row.getLong("seller_id")
            val username = row.getString("username")
            val count = cart.firstOrNull { it.optLong("id") == id }?.optInt("quantity") ?: 0
            val stock = row.getInt("stock")
            ElevatedCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text((if (row.optBoolean("is_service")) "Услуга" else "Товар") + " · ${row.optString("category")}",
                        color = MaterialTheme.colorScheme.primary)
                    Text(row.getString("title"), style = MaterialTheme.typography.titleLarge)
                    Text("${row.getLong("price")} монет · доступно $stock")
                    if (!row.optBoolean("active")) Text("Скрыто из каталога")
                    Text(row.optString("description"))
                    if (owner == seller) OutlinedButton({ edit(row) }, enabled = !busy) { Text("Редактировать") }
                    else {
                        TextButton({ chat(seller, username) }) { Text("Написать @"+username) }
                        Button({ add(id, count + 1) }, enabled = !busy && count < minOf(99, stock) && row.optBoolean("active")) {
                            Text(if (count == 0) "В корзину" else "Добавить ещё · в корзине $count")
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (!mine) FilterChip(id in compared,
                            { compared = if (id in compared) compared - id else compared + id },
                            enabled = id in compared || compared.size < 4, label = { Text("Сравнить") })
                        TextButton({ reviews(id) }) { Text("Отзывы") }
                    }
                }
            }
        }
    }
}

@Composable
private fun MarketEditor(api: SocialnetApi, row: JSONObject, close: () -> Unit, saved: () -> Unit) {
    val id = row.optLong("id")
    var title by remember { mutableStateOf(row.optString("title")) }
    var description by remember { mutableStateOf(row.optString("description")) }
    var category by remember { mutableStateOf(row.optString("category", "Для дома")) }
    var service by remember { mutableStateOf(row.optBoolean("is_service")) }
    var active by remember { mutableStateOf(row.optBoolean("active", true)) }
    var stock by remember { mutableStateOf(row.optString("stock", "1")) }
    var price by remember { mutableStateOf(row.optString("price")) }
    val amount = coinAmount(price)
    val count = stock.toIntOrNull()?.takeIf { it in 0..100000 }
    DiscoveryDialog(if (id > 0) "Редактировать" else "Новое объявление", "Сохранить",
        title.isNotBlank() && category.isNotBlank() && amount != null && count != null, close, {
            val payload = JSONObject().put("title", title.trim()).put("description", description.trim()).put("category", category.trim())
                .put("is_service", service).put("stock", count).put("price", amount).put("active", active)
            if (id > 0) api.update("/market/products/$id", payload, "PUT") else api.request("/market/products", payload)
            saved()
        }) { sending ->
        DiscoveryToggle("Услуга", service, !sending && id == 0L) { service = it }
        DiscoveryField("Название", title, 120, enabled = !sending) { title = it }
        DiscoveryField("Описание", description, 3000, enabled = !sending) { description = it }
        DiscoveryField("Категория", category, 60, enabled = !sending) { category = it }
        DiscoveryField("Цена в монетах", price, 7, true, !sending) { price = it }
        DiscoveryField("Доступно, шт.", stock, 6, true, !sending) { stock = it }
        DiscoveryToggle("В каталоге", active, !sending) { active = it }
    }
}

@Composable
private fun MarketReviews(api: SocialnetApi, id: Long, close: () -> Unit) {
    val path = "/market/products/$id/feedback"
    var data by remember { mutableStateOf<JSONObject?>(null) }
    var stars by remember { mutableIntStateOf(5) }
    var body by remember { mutableStateOf("") }
    var remove by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    val reviews = data?.objectItems().orEmpty()
    val editable = data?.optBoolean("eligible") == true
    LaunchedEffect(id) {
        try {
            val response = api.fresh(path)
            response.objectItems().firstOrNull { it.optBoolean("mine") }?.let {
                stars = it.optInt("rating")
                body = it.optString("body")
            }
            data = response
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = discoveryFailure(e) }
    }
    DiscoveryDialog("Отзывы", if (remove) "Удалить" else if (editable) "Сохранить" else "Закрыть",
        !editable || remove || body.isNotBlank(), close, {
            if (remove) api.update(path, JSONObject(), "DELETE")
            else if (editable) api.update(path, JSONObject().put("body", body.trim()).put("rating", stars), "PUT")
            close()
        }) { sending ->
        if (error.isNotBlank()) Text(error)
        else if (data == null) LinearProgressIndicator(Modifier.fillMaxWidth())
        else if (reviews.isEmpty()) Text("Отзывов ещё нет")
        if (editable) {
            if (!remove) {
                DiscoveryChips((1..5).map { it.toString() to "$it ★" }, stars.toString(), !sending) { stars = it.toInt() }
                DiscoveryField("Ваш отзыв", body, 800, enabled = !sending) { body = it }
            }
            if (reviews.any { it.optBoolean("mine") }) DiscoveryToggle("Удалить мой отзыв", remove, !sending) { remove = it }
        }
        reviews.forEach {
            Text("${it.optInt("rating")} ★ · ${coinDate(it.optString("updated_at"))}")
            Text(it.optString("body"))
            HorizontalDivider()
        }
    }
}

@Composable
private fun MarketExchange(api: SocialnetApi) {
    val context = LocalContext.current
    val options = listOf("mangohelp" to "Нужна помощь", "mangooffer" to "Могу помочь",
        "mangoswap" to "Обменяю", "mangogive" to "Отдам даром")
    var tag by remember { mutableStateOf(options.first().first) }
    var title by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var city by remember { mutableStateOf("") }
    var friends by remember { mutableStateOf(true) }
    var post by remember { mutableStateOf(false) }
    var revision by remember { mutableIntStateOf(0) }
    var before by remember(tag, revision) { mutableStateOf<String?>(null) }
    var next by remember(tag, revision) { mutableStateOf<String?>(null) }
    var rows by remember(tag, revision) { mutableStateOf<List<JSONObject>>(emptyList()) }
    var error by remember { mutableStateOf("") }
    val label = options.first { it.first == tag }.second
    LaunchedEffect(tag, before, revision) {
        error = ""
        try {
            val data = api.fresh("/hashtags/$tag/posts?limit=20" + (before?.let { "&before=" + Uri.encode(it) } ?: ""))
            rows = (rows + data.objectItems()).distinctBy { it.optLong("id") }
            next = data.pageCursor()?.takeIf { it != before }
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = discoveryFailure(e) }
    }
    DiscoveryChips(options, tag) { tag = it }
    LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(bottom = 24.dp)) {
        item {
            Text("Обмен и помощь без оплаты. Откликнитесь в комментариях. Не указывайте телефон и точный адрес.")
            Button({ post = true }) { Text("Разместить объявление") }
            if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
        }
        items(rows, key = { it.getLong("id") }) { row ->
            ElevatedCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp)) {
                    Text(row.optString("text"))
                    TextButton({ openSection(context, "p/${row.getLong("id")}") }) { Text("Открыть и ответить") }
                }
            }
        }
        if (next != null) item { TextButton({ before = next }) { Text("Показать ещё") } }
    }
    if (post) DiscoveryDialog(label, if (friends) "Для друзей" else "Для всех", title.isNotBlank() && description.isNotBlank(),
        { post = false }, {
            val text = listOf("$label · ${title.trim()}", city.trim(), description.trim(), "#$tag").filter(String::isNotBlank).joinToString("\n")
            api.request("/posts", JSONObject().put("text", text).put("audience", if (friends) "friends" else "everyone"))
            title = ""; city = ""; description = ""; post = false; revision++
        }) { sending ->
            DiscoveryField("Заголовок", title, 100, enabled = !sending) { title = it }
            DiscoveryField("Город или район", city, 70, enabled = !sending) { city = it }
            DiscoveryField("Описание", description, 1200, enabled = !sending) { description = it }
            DiscoveryToggle("Только для друзей", friends, !sending) { friends = it }
        }
}
