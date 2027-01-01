package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private val operationNames = mapOf("subscription" to "Подписка", "transfer" to "Перевод", "gift" to "Подарок",
    "donation" to "Пожертвование", "reward" to "Бонус", "mint" to "Начисление", "purchase" to "Покупка",
    "payout" to "Выплата", "refund" to "Возврат платежа", "debt" to "Погашение долга")

private val limitNames = mapOf("antennas" to "Свои ленты", "companion_ads" to "Объявления о попутчиках",
    "articles_day" to "Статьи в сутки", "offline_tiles" to "Тайлы на маршрут", "club_emoji" to "Эмодзи в сообществе")

// Deliberately omit identities, memos and links from the native view model, including for paid reactions.
internal data class CoinMovement(val id: Long, val title: String, val amount: Long, val date: String)
internal data class CoinPage(val balance: Long, val debt: Long, val entries: List<CoinMovement>, val before: Long?)
internal data class PlusLimit(val title: String, val regular: Long, val premium: Long)
internal data class PlusDetails(val active: Boolean, val expiry: String?, val renew: Boolean,
    val price: Long, val days: Int, val limits: List<PlusLimit>) {
    val canChange get() = expiry != null && (active || renew)
}

internal fun coinPage(response: JSONObject, previous: CoinPage? = null): CoinPage {
    val tx = response.getJSONObject("transactions")
    val rows = tx.objectItems().map { item ->
        val amount = item.getLong("amount")
        require(amount >= 0)
        val signed = when (item.getString("direction")) {
            "in" -> amount
            "out" -> -amount
            else -> error("Неверное направление операции")
        }
        CoinMovement(item.getLong("id"), operationNames[item.getString("kind")] ?: "Операция", signed, item.getString("created_at"))
    }
    val cursor = if (tx.isNull("next_cursor")) null else tx.getLong("next_cursor")
    require(cursor == null || cursor > 0 && cursor < (previous?.before ?: Long.MAX_VALUE) && rows.lastOrNull()?.id == cursor)
    return CoinPage(response.getLong("balance"), response.getLong("debt"),
        (previous?.entries.orEmpty() + rows).distinctBy { it.id }, cursor)
}

internal fun plusDetails(response: JSONObject): PlusDetails {
    val limits = response.getJSONObject("limits")
    val pairs = limitNames.mapNotNull { (key, title) ->
        val pair = limits.optJSONArray(key) ?: return@mapNotNull null
        PlusLimit(title, pair.getLong(0), pair.getLong(1))
    }
    return PlusDetails(response.getBoolean("active"),
        if (response.isNull("expires_at")) null else response.getString("expires_at"),
        response.getBoolean("auto_renew"), response.getLong("price"), response.getInt("days"), pairs)
        .also { require(it.price >= 0 && it.days > 0) }
}

internal fun coinDate(value: String) = runCatching {
    DateTimeFormatter.ofPattern("dd.MM.yyyy · HH:mm").withZone(ZoneId.systemDefault()).format(Instant.parse(value))
}.getOrDefault("Дата недоступна")

@Composable
internal fun AccountBenefits(api: SocialnetApi, section: String) {
    key(api, section) { AccountBenefitsContent(api, section == "plus") }
}

@Composable
private fun AccountBenefitsContent(api: SocialnetApi, premium: Boolean) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val scope = rememberCoroutineScope()
    val sync = remember(context) { MobileSync.get(context) }
    var foreground by remember { mutableStateOf(false) }
    var reveal by remember { mutableStateOf(false) }
    var wallet by remember { mutableStateOf<CoinPage?>(null) }
    var subscriber by remember { mutableLongStateOf(0L) }
    var subscription by remember { mutableStateOf<PlusDetails?>(null) }
    var proposal by remember { mutableStateOf<PlusDetails?>(null) }
    var loading by remember { mutableStateOf(false) }
    var changing by remember { mutableStateOf(false) }
    var walletError by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf("") }
    var reload by remember { mutableIntStateOf(0) }
    var cursor by remember { mutableStateOf<Long?>(null) }

    fun current() = foreground && sync.api === api && api.hasSession()
    fun hide() {
        reveal = false
        wallet = null
        walletError = false
        cursor = null
    }
    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) foreground = true
            if (event == Lifecycle.Event.ON_PAUSE) {
                foreground = false
                hide()
                proposal = null
                subscriber = 0L
                subscription = null
                notice = ""
            }
        }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }
    LaunchedEffect(foreground, reload, premium) {
        if (!premium || !current()) return@LaunchedEffect
        try {
            notice = ""
            val me = api.fresh("/users/me").getLong("id")
            val fresh = plusDetails(api.request("/plus", allowOffline = false))
            if (current()) { subscriber = me; subscription = fresh }
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { notice = "Не удалось проверить подписку." }
    }
    LaunchedEffect(foreground, reveal, cursor, reload) {
        if (!reveal || !current()) return@LaunchedEffect
        loading = true
        walletError = false
        try {
            val limit = if (premium) 1 else 20
            val path = "/wallet?limit=$limit" + (cursor?.let { "&before=$it" } ?: "")
            val data = api.request(path, allowOffline = false)
            if (current() && reveal) wallet = coinPage(data, if (cursor == null) null else wallet)
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { walletError = true }
        finally { loading = false }
    }
    LazyColumn(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(12.dp),
        contentPadding = PaddingValues(vertical = 12.dp)) {
        if (premium) {
            if (notice.isNotBlank()) item {
                Text(notice)
                if (subscription == null) TextButton({ reload++ }) { Text("Повторить") }
            }
            val plus = subscription
            if (plus == null && notice.isBlank()) item { LinearProgressIndicator(Modifier.fillMaxWidth()) }
            if (plus != null) {
                item {
                    Text(if (plus.active) "Плюс подключён" else "Плюс не подключён", style = MaterialTheme.typography.titleLarge)
                    Text("${plus.price} монет за ${plus.days} дней")
                    if (plus.active && plus.expiry != null) Text("Действует до ${coinDate(plus.expiry)}")
                    if (plus.canChange) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Text("Автопродление", Modifier.weight(1f))
                            Switch(plus.renew, { proposal = plus }, enabled = !changing)
                        }
                    }
                    CoinActionButton(api, CoinAction.Plus(plus), enabled = !changing) {
                        cursor = null
                        reload++
                    }
                }
                item {
                    Row {
                        Text("Лимиты", Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
                        Text("Обычно", Modifier.width(70.dp))
                        Text("Плюс", Modifier.width(66.dp))
                    }
                }
                items(plus.limits) { limit ->
                    Row {
                        Text(limit.title, Modifier.weight(1f))
                        Text(limit.regular.toString(), Modifier.width(70.dp))
                        Text(limit.premium.toString(), Modifier.width(66.dp), color = MaterialTheme.colorScheme.primary)
                    }
                }
            }
        }
        item {
            Surface(shape = MaterialTheme.shapes.large, color = MaterialTheme.colorScheme.secondaryContainer) {
                Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Баланс", Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
                        TextButton({ if (reveal) hide() else reveal = true }) {
                            Text(if (reveal) "Скрыть" else "Показать временно")
                        }
                    }
                    val account = wallet
                    if (reveal && account != null) {
                        Text("${account.balance} монет", style = MaterialTheme.typography.headlineSmall)
                        Text("Долг · ${account.debt} монет")
                    } else if (!reveal) Text("Баланс и операции скрыты. Данные закроются при уходе с экрана.")
                    if (loading && reveal) LinearProgressIndicator(Modifier.fillMaxWidth())
                    if (walletError) {
                        Text("Не удалось обновить кошелёк.")
                        TextButton({ reload++ }) { Text("Повторить") }
                    }
                }
            }
        }
        item {
            Button({ openSection(context, "coins") }, Modifier.fillMaxWidth()) { Text("Пополнить и проверить заказы") }
            if (!premium) {
                CoinActionButton(api, CoinAction.Person()) { cursor = null; reload++ }
                CoinActionButton(api, CoinAction.Bonus) { cursor = null; reload++ }
                TextButton({ openSection(context, "digital") }) { Text("Материалы авторов") }
            }
        }
        val account = wallet
        if (!premium && reveal && account != null) {
            item {
                Text("История операций", style = MaterialTheme.typography.titleMedium)
                Text("Имена и комментарии скрыты.", style = MaterialTheme.typography.bodySmall)
                if (account.entries.isEmpty()) Text("История пуста")
            }
            items(account.entries, key = { it.id }) { tx ->
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(tx.title, style = MaterialTheme.typography.titleMedium)
                        Text(coinDate(tx.date), style = MaterialTheme.typography.bodySmall)
                        CoinReceipt("Операция №${tx.id}", "${tx.title} · ${tx.amount} монет\n${coinDate(tx.date)}")
                    }
                    Text(if (tx.amount > 0) "+${tx.amount}" else tx.amount.toString())
                }
            }
            if (account.before != null && !walletError) item {
                TextButton({ cursor = account.before }, enabled = !loading) { Text("Показать ещё") }
            }
            if (account.entries.isNotEmpty()) item {
                CoinActionButton(api, CoinAction.Clear) { hide(); reload++ }
            }
        }
    }
    proposal?.let { approved ->
        val owner = subscriber
        AlertDialog(onDismissRequest = { proposal = null },
            title = { Text(if (approved.renew) "Отключить автопродление?" else "Включить автопродление?") },
            text = { Text(if (approved.renew) "Оплаченный период не изменится. Подписка больше не будет продлеваться автоматически."
                else "С кошелька будет автоматически списываться ${approved.price} монет за каждые ${approved.days} дней. Вы сможете отключить продление здесь.") },
            dismissButton = { TextButton({ proposal = null }) { Text("Отмена") } },
            confirmButton = { TextButton({
                proposal = null
                if (!changing && current()) {
                    changing = true
                    scope.launch {
                        try {
                            val fresh = plusDetails(api.request("/plus", allowOffline = false))
                            if (!current()) return@launch
                            if (fresh != approved) {
                                subscription = fresh
                                notice = "Условия изменились. Проверьте их и подтвердите выбор заново."
                                return@launch
                            }
                            val updated = plusDetails(api.walletWrite(owner, "/plus",
                                JSONObject().put("auto_renew", !approved.renew), "PATCH") { current() && owner == subscriber })
                            if (current()) {
                                subscription = updated
                                notice = if (updated.renew) "Автопродление включено" else "Автопродление отключено"
                            }
                        } catch (e: CancellationException) { throw e }
                        catch (_: Exception) {
                            if (current()) {
                                subscription = null
                                notice = "Изменение не подтверждено. Проверьте статус подписки."
                            }
                        } finally { changing = false }
                    }
                }
            }, enabled = !changing) { Text(if (approved.renew) "Отключить" else "Включить") } })
    }
}
