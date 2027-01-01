package com.socialnet.mobile

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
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
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.math.BigDecimal
import java.net.URI
import java.util.UUID

internal data class CoinPackage(val id: String, val coins: Long, val price: Long) {
    init { require(id.matches(Regex("[A-Za-z0-9_-]{1,64}")) && coins > 0 && price > 0) }
    val operation get() = "/wallet/purchases\n" + JSONObject().put("package_id", id).toString()
}

internal fun coinPackage(row: JSONObject) = CoinPackage(row.getString("id"), row.getLong("coins"), row.getLong("price_kopecks"))
internal fun rubles(amount: Long) = BigDecimal.valueOf(amount, 2).toPlainString().replace('.', ',') + " ₽"

private val labels = mapOf(
    "pending" to "Ожидает оплаты", "succeeded" to "Платёж подтверждён",
    "canceled" to "Платёж отменён", "created" to "Заказ создан", "error" to "Ошибка оплаты",
    "refunded" to "Полный возврат", "partially_refunded" to "Частичный возврат"
)

internal fun checkoutUrl(url: String): String? = runCatching {
    val parsed = URI(url)
    require(parsed.scheme == "https" && parsed.port == -1 && parsed.rawAuthority == parsed.host)
    require(parsed.host in setOf("yookassa.ru", "yoomoney.ru"))
    require(parsed.rawPath.startsWith("/") && parsed.rawPath.length > 1)
    parsed.toASCIIString()
}.getOrNull()

internal class CoinPayment(
    val id: String, val pack: CoinPackage, val date: String, val status: String,
    val refunded: Long, val checkout: String?
) {
    val active get() = status == "pending" || status == "created"
    val label get() = labels.getValue(status) + if (refunded > 0) " · возвращено ${rubles(refunded)}" else ""
}

internal fun paymentId(value: String?) = value?.takeIf {
    runCatching { UUID.fromString(it).toString() == it }.getOrDefault(false)
}

internal fun coinPayment(row: JSONObject): CoinPayment {
    val id = requireNotNull(paymentId(row.getString("id")))
    val pack = CoinPackage(row.getString("package_id"), row.getLong("coins"), row.getLong("amount_kopecks"))
    val refund = row.getLong("refunded_kopecks")
    val status = row.getString("status")
    require(status in labels && row.getString("currency") == "RUB" && refund in 0L..pack.price)
    return CoinPayment(id, pack, row.getString("created_at"), status, refund,
        if (status == "pending") checkoutUrl(row.optString("confirmation_url")) else null)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun NativeCoinStore(api: SocialnetApi, section: String, onBack: () -> Unit) {
    val uri = remember(section) { Uri.parse("/" + section.trimStart('/')) }
    val path = uri.path
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val sync = MobileSync.get(LocalContext.current)
    var foreground by remember { mutableStateOf(false) }
    var lastOrder by remember(api, section) { mutableStateOf(paymentId(uri.getQueryParameter("payment"))) }
    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) foreground = true
            if (event == Lifecycle.Event.ON_PAUSE) foreground = false
        }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }
    Scaffold(topBar = {
        TopAppBar(title = { Text(when (path) { "/digital" -> "Материалы авторов"; "/loyalty" -> "Бонусы"; else -> "Монеты SocialNet" }) },
            navigationIcon = { IconButton(onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Назад") } })
    }) { padding ->
        Box(Modifier.padding(padding).fillMaxSize()) {
            if (foreground && sync.api === api && api.hasSession()) key(api, section) {
                if (path == "/digital") CreatorCatalog(api, uri)
                else if (path == "/loyalty") NativeLoyalty(api, uri.getQueryParameter("tab") == "promo")
                else CoinOrders(api, lastOrder) { lastOrder = it }
            }
        }
    }
}

@Composable
private fun CoinOrders(api: SocialnetApi, lastOrder: String?, onTarget: (String?) -> Unit) {
    val context = LocalContext.current
    var reload by remember { mutableIntStateOf(0) }
    var packs by remember { mutableStateOf<List<CoinPackage>>(emptyList()) }
    var orders by remember { mutableStateOf<List<CoinPayment>>(emptyList()) }
    var enabled by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var checking by remember { mutableStateOf<String?>(null) }
    var openGuide by remember { mutableStateOf(false) }
    var reveal by remember { mutableStateOf(lastOrder != null) }
    LaunchedEffect(reload, lastOrder) {
        error = ""
        busy = true
        checking = null
        enabled = false
        try {
            suspend fun get(path: String) = api.request(path, allowOffline = false)
            val owner = get("/users/me").getLong("id")
            val offers = get("/wallet/packages")
            packs = offers.objectItems().map(::coinPackage)
            val available = offers.getBoolean("enabled")
            val refreshed = if (lastOrder != null && available) {
                try { coinPayment(get("/wallet/purchases/$lastOrder")).also { require(it.id == lastOrder) } }
                catch (e: CancellationException) { throw e }
                catch (_: Exception) { error = "Проверка заказа не завершена. Не платите повторно."; null }
            } else null
            val history = get("/wallet/purchases").objectItems().map(::coinPayment)
            val current = (listOfNotNull(refreshed) + history).distinctBy { it.id }
            require(get("/users/me").getLong("id") == owner)
            val attempts = api.coinAttempts(owner)
            withContext(Dispatchers.IO) { current.filterNot { it.active }.forEach { attempts.settle(it) } }
            orders = current
            checking = refreshed?.takeIf { it.status == "pending" }?.id
            enabled = available
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { error = "Не удалось проверить покупки. Обновите список."; orders = emptyList() }
        finally { busy = false }
    }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            Text("Пополнение через ЮKassa", style = MaterialTheme.typography.titleLarge)
            Text("Проверьте сумму у оператора. Монеты поступят только после подтверждения оплаты.")
            TextButton({ openGuide = !openGuide }) { Text(if (openGuide) "Свернуть" else "О монетах и возвратах") }
            if (openGuide) {
                Text("После подтверждения почты забирайте 5 монет раз в сутки с 03:00 по Москве. Монеты можно дарить, тратить на «Плюс», покупки и поддержку авторов. Вывода в деньги нет.")
                Text("Маркет резервирует сумму до завершения заказа. Продлением подписки можно управлять в разделе «Плюс».")
                Text("Для возврата напишите по адресу из раздела 10 соглашения. Укажите дату, номер, сумму заказа и причину. Не отправляйте данные карты или коды. Возвращённые монеты списываются. Недостачу покроют будущие пополнения.")
                TextButton({ openSection(context, "legal/terms") }) { Text("Соглашение") }
                TextButton({ openSection(context, "legal/privacy") }) { Text("Конфиденциальность") }
                TextButton({ openSection(context, "legal/community") }) { Text("Правила сообщества") }
            }
            if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
            if (!enabled && !busy && error.isBlank()) Text("Покупка монет сейчас недоступна.")
        }
        if (enabled) items(packs, key = { it.id }) { pack ->
            val pending = orders.firstOrNull { it.pack.id == pack.id && it.active }
            ElevatedCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(14.dp)) {
                    Text("${pack.coins} монет · ${rubles(pack.price)}", style = MaterialTheme.typography.titleMedium)
                    if (pending != null) {
                        TextButton({ reveal = true; onTarget(pending.id); reload++ }, enabled = !busy) {
                            Text("Проверить незавершённый заказ")
                        }
                    } else CoinActionButton(api, CoinAction.Package(pack), enabled = !busy) {
                        reveal = true
                        onTarget(null)
                        reload++
                    }
                }
            }
        }
        item {
            Text("Покупки за рубли", style = MaterialTheme.typography.titleLarge)
            Text("Последние 50 заказов сохраняются и после очистки кошелька. Пока платёж обрабатывается, не платите повторно.")
            Row {
                TextButton({ reveal = !reveal }) { Text(if (reveal) "Скрыть" else "Показать") }
                TextButton({ reload++ }, enabled = !busy) { Text("Обновить список") }
            }
            if (reveal && orders.isEmpty() && !busy && error.isEmpty()) Text("Покупок пока нет")
        }
        if (reveal) items(orders, key = { it.id }) { payment ->
            val summary = "${payment.pack.coins} монет · ${rubles(payment.pack.price)}"
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(summary, style = MaterialTheme.typography.titleMedium)
                Text(payment.label)
                Text("${coinDate(payment.date)} · №${payment.id}", style = MaterialTheme.typography.bodySmall)
                CoinReceipt("Пополнение №${payment.id}", "$summary\n${payment.label}\n${coinDate(payment.date)}")
                if (enabled && payment.active) {
                    TextButton({ onTarget(payment.id); reload++ }, enabled = !busy) { Text("Проверить оплату") }
                    if (checking == payment.id && payment.checkout != null) {
                        Button({
                            try {
                                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(payment.checkout))
                                    .addCategory(Intent.CATEGORY_BROWSABLE))
                            } catch (_: Exception) { error = "Не удалось открыть страницу ЮKassa." }
                        }, enabled = !busy) { Text("Перейти в ЮKassa · ${rubles(payment.pack.price)}") }
                    } else if (checking == payment.id) Text("Адрес оплаты не подтверждён.")
                }
                HorizontalDivider()
            }
        }
    }
}
