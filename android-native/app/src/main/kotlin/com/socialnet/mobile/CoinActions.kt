package com.socialnet.mobile

import android.content.Context
import android.content.SharedPreferences
import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.security.MessageDigest
import java.time.Instant
import java.util.UUID

private const val ID = "[1-9][0-9]{0,18}"
private val coinPost = Regex("/(wallet/(transfer|purchases|daily-bonus|history/clear)|plus/buy|" +
    "(communities|fundraisers)/$ID/donate|communities/$ID/wallet/payout|creator-products(/$ID/(buy|notes))?)")

internal fun walletEndpoint(path: String, method: String) = when (method) {
    "POST" -> coinPost.matches(path) || path == "/studio" || path == "/loyalty/redeem" || path == "/market/orders" ||
        Regex("/market/orders/$ID/status").matches(path)
    "DELETE" -> Regex("/creator-products/$ID").matches(path)
    "PATCH" -> path == "/plus"
    else -> false
}

internal fun walletNeedsVerification(path: String) =
    !path.startsWith("/market/orders/") && path != "/loyalty/redeem" && path != "/wallet/history/clear" && path != "/plus" && !Regex("/creator-products/$ID(/notes)?").matches(path)

internal fun coinAmount(input: String, max: Long = 1_000_000L): Long? =
    input.takeIf { it.matches(Regex("[1-9][0-9]{0,6}")) }?.toLongOrNull()?.takeIf { it <= max }

internal fun transferWarnings(wallet: CoinPage, amount: Long, now: Instant = Instant.now()): List<String> {
    val recent = wallet.entries.filter { row ->
        row.amount < 0 && runCatching {
            val time = Instant.parse(row.date)
            time > now.minusSeconds(300) && time < now.plusSeconds(300)
        }.getOrDefault(false)
    }
    return buildList {
        if (wallet.balance > 0 && amount * 2 >= wallet.balance) add("Не меньше половины баланса.")
        if (recent.any { it.amount == -amount }) add("За последние 5 минут уже списывали такую сумму.")
        if (recent.size >= 3) add("Несколько списаний за последние 5 минут.")
        if (amount >= 1000) add("Крупный перевод от 1 000 монет.")
    }
}

// Persist a random operation key before sending, scoped to the exact request and account.
// No memo, order URL, recipient or credentials are written to disk. Timeouts retain the key.
internal class CoinAttempts(private val prefs: SharedPreferences, private val scope: String) {
    private fun fingerprint(operation: String): String = MessageDigest.getInstance("SHA-256")
        .digest("$scope\u0000$operation".toByteArray()).joinToString("") { "%02x".format(it) }

    fun pending(operation: String): String? = prefs.getString(fingerprint(operation), null)
    fun start(operation: String): String = synchronized(prefs) {
        pending(operation) ?: UUID.randomUUID().toString().also {
            check(prefs.edit().putString(fingerprint(operation), it).commit())
        }
    }
    fun track(payment: CoinPayment, key: String) = synchronized(prefs) {
        val op = payment.pack.operation
        if (pending(op) == key) {
            if (payment.active) check(prefs.edit().putString(fingerprint(op) + ".order", payment.id).commit())
            else complete(op, key)
        }
    }
    fun settle(payment: CoinPayment) = synchronized(prefs) {
        val op = payment.pack.operation
        if (!payment.active && prefs.getString(fingerprint(op) + ".order", null) == payment.id) {
            pending(op)?.let { complete(op, it) }
        }
    }
    fun complete(operation: String, key: String) = synchronized(prefs) {
        if (pending(operation) == key) check(prefs.edit().remove(fingerprint(operation)).remove(fingerprint(operation) + ".order").commit())
    }
}

internal fun SocialnetApi.coinAttempts(owner: Long) = CoinAttempts(
    app.getSharedPreferences("wallet-attempts", Context.MODE_PRIVATE), "${BuildConfig.SERVER_URL}:$profile:$owner"
)

internal sealed class CoinAction(val label: String) {
    data class Person(val id: Long? = null, val username: String = "") : CoinAction("Перевести монеты")
    data class Club(val id: Long, val slug: String) : CoinAction("Поддержать сообщество")
    data class Payout(val id: Long, val slug: String) : CoinAction("Выплатить участнику")
    data class Pass(val id: Long, val slug: String, val price: Long) : CoinAction("Подписаться на 30 дней")
    data class Fund(val id: Long, val title: String) : CoinAction("Поддержать сбор")
    data class Plus(val info: PlusDetails) : CoinAction(if (info.active) "Продлить Плюс" else "Подключить Плюс")
    data class Product(val id: Long, val author: String, val title: String, val price: Long, val subscription: Boolean) :
        CoinAction(if (subscription) "Подписаться на 30 дней" else "Купить материал")
    data class Package(val pack: CoinPackage) : CoinAction("Пополнить на ${pack.coins} монет")
    object Bonus : CoinAction("Получить ежедневный бонус")
    object Clear : CoinAction("Очистить историю")
    val isTransfer get() = this is Person || this is Club || this is Fund || this is Payout
}

internal data class CoinReview(
    val owner: Long, val path: String, val payload: String, val details: String,
    val amount: Long = 0L, val warnings: List<String> = emptyList(), val retry: Boolean = false
) {
    val operation get() = "$path\n$payload"
    val needsKey get() = path != "/wallet/daily-bonus" && path != "/wallet/history/clear"
    fun body(key: String?) = JSONObject(payload).apply { if (needsKey) put(if (path == "/studio") "key" else "idempotency_key", requireNotNull(key)) }
}

private class CoinNotice(val text: String) : Exception()
private fun verifyCoin(ok: Boolean, message: String = "Условия изменились. Обновите страницу и проверьте данные.") {
    if (!ok) throw CoinNotice(message)
}

private suspend fun SocialnetApi.review(
    action: CoinAction, owner: Long, username: String, quantity: String, memo: String, anonymous: Boolean
): CoinReview {
    suspend fun get(path: String) = request(path, allowOffline = false)
    val me = get("/users/me")
    verifyCoin(owner > 0 && me.getLong("id") == owner, "Аккаунт изменился. Откройте раздел заново.")
    if (action != CoinAction.Clear) verifyCoin(me.optBoolean("email_verified"), "Для этой операции подтвердите почту в настройках.")
    val payload = JSONObject()
    var amount = 0L
    var wallet = "/wallet"
    var description = ""
    if (action.isTransfer) {
        amount = coinAmount(quantity) ?: throw CoinNotice("Укажите целое число от 1 до 1 000 000.")
        verifyCoin(memo.length <= 200, "Сократите комментарий до 200 символов.")
        payload.put("amount", amount).put("memo", memo.trim())
    }
    suspend fun person(expected: Long?): String {
        val handle = username.trim().removePrefix("@")
        verifyCoin(handle.matches(Regex("[A-Za-z0-9_]{3,32}")), "Укажите имя пользователя в формате @username.")
        val to = get("/users/by-username/" + Uri.encode(handle))
        val id = to.getLong("id")
        verifyCoin(id > 0 && (expected == null || id == expected) && to.getString("username").equals(handle, true))
        verifyCoin(id != owner, "Выберите другого получателя.")
        payload.put("to_user_id", id)
        return "@${to.getString("username")} · ID $id\n${to.optString("first_name")} ${to.optString("last_name")}"
    }
    suspend fun club(id: Long, slug: String): String {
        val row = get("/communities/by-slug/" + Uri.encode(slug))
        verifyCoin(row.getLong("id") == id && (action !is CoinAction.Payout || row.optString("my_role") == "owner"))
        return "${row.getString("name")} · $slug · ID $id"
    }
    val path = when (action) {
        is CoinAction.Person -> {
            description = "Получатель ${person(action.id)}\nПолучатель увидит ваше имя."
            "/wallet/transfer"
        }
        is CoinAction.Payout -> {
            description = "Из кошелька сообщества ${club(action.id, action.slug)}\nУчастнику ${person(null)}"
            wallet = "/communities/${action.id}/wallet"
            "$wallet/payout"
        }
        is CoinAction.Club -> {
            description = "Сообщество ${club(action.id, action.slug)}\nВзнос не анонимный."
            "/communities/${action.id}/donate"
        }
        is CoinAction.Pass -> {
            val panel = get("/studio?panel=1&community=${action.id}")
            verifyCoin(panel.getBoolean("member") && !panel.optBoolean("manage") && panel.isNull("until") &&
                panel.getLong("price") == action.price && action.price in 1L..100000L)
            amount = action.price
            description = "Материалы сообщества ${club(action.id, action.slug)} на 30 дней без автопродления."
            payload.put("action", "pass").put("community_id", action.id).put("price", amount)
            "/studio"
        }
        is CoinAction.Fund -> {
            val fund = get("/fundraisers/${action.id}").getJSONObject("fundraiser")
            verifyCoin(fund.getLong("id") == action.id && fund.getString("title") == action.title && fund.getBoolean("open"))
            description = "Сбор «${action.title}» · ID ${action.id}\nСумма и комментарий будут видны " +
                if (anonymous) "без вашего имени." else "вместе с вашим именем."
            payload.put("anonymous", anonymous)
            "/fundraisers/${action.id}/donate"
        }
        is CoinAction.Plus -> {
            val info = plusDetails(get("/plus"))
            verifyCoin(info == action.info && info.price > 0)
            amount = info.price
            description = "Плюс на ${info.days} дней.\n" +
                if (info.expiry == null || info.renew) "Затем автоматически по $amount монет каждые ${info.days} дней. Автопродление можно отключить в разделе «Плюс»."
                else "Автопродление отключено."
            payload.put("price", amount)
            "/plus/buy"
        }
        is CoinAction.Product -> {
            verifyCoin(action.price in 1L..100000L)
            amount = action.price
            description = "«${action.title}» от @${action.author}\n" +
                if (action.subscription) "Доступ на 30 дней без автопродления." else "Разовая покупка материала."
            payload.put("price", amount)
            "/creator-products/${action.id}/buy"
        }
        is CoinAction.Package -> {
            val packs = get("/wallet/packages")
            verifyCoin(packs.getBoolean("enabled") && action.pack in packs.objectItems().map(::coinPackage))
            description = "${action.pack.coins} монет · ${rubles(action.pack.price)}\nОплата в ЮKassa. Чек придёт на подтверждённую почту. Перед оплатой проверьте сумму."
            payload.put("package_id", action.pack.id)
            "/wallet/purchases"
        }
        CoinAction.Bonus -> {
            description = "Бонус 5 монет доступен один раз в сутки по UTC."
            "/wallet/daily-bonus"
        }
        CoinAction.Clear -> {
            description = "Скрыть все проведённые операции? Восстановить список не получится. Баланс, учётные записи операций и история покупок за рубли сохранятся."
            "/wallet/history/clear"
        }
    }
    val plan = CoinReview(owner, path, payload.toString(), description, amount)
    val retry = plan.needsKey && coinAttempts(owner).pending(plan.operation) != null
    if (amount == 0L) return plan.copy(retry = retry)
    val page = coinPage(get("$wallet?limit=50"))
    if (!retry) verifyCoin(page.balance >= amount && page.debt == 0L, "Недостаточно доступных монет. Проверьте баланс и долг.")
    return plan.copy(details = description + "\nК списанию · $amount монет" +
        if (memo.isNotBlank()) "\nКомментарий · ${memo.trim()}" else "",
        warnings = if (action.isTransfer) transferWarnings(page, amount) else emptyList(), retry = retry)
}

internal fun coinError(e: Exception, bonus: Boolean = false): String = when (e) {
    is CoinNotice -> e.text
    is ApiFailure -> when (e.status) {
        401 -> "Аккаунт изменился. Откройте раздел заново."
        402 -> "Недостаточно монет."
        403 -> "Проверьте права доступа и подтверждение почты."
        404 -> "Получатель или предложение недоступны."
        409 -> if (bonus) "Сегодня бонус уже получен." else "Условия изменились. Проверьте баланс, долг и доступ к материалу."
        422 -> "Проверьте данные и актуальность предложения."
        429 -> "Достигнут лимит операций. Попробуйте позже."
        else -> "Ответ не получен. Перед повтором проверьте историю."
    }
    else -> "Не удалось подтвердить результат. Перед повтором проверьте историю."
}

private suspend fun SocialnetApi.submit(
    action: CoinAction, plan: CoinReview, allowed: () -> Boolean
): String {
    val attempts = coinAttempts(plan.owner)
    val key = if (plan.needsKey) withContext(Dispatchers.IO) { attempts.start(plan.operation) } else null
    val response = walletWrite(plan.owner, plan.path, plan.body(key), allowed = allowed)
    val message = when (action) {
        is CoinAction.Pass -> "Доступ к материалам подтверждён."
        CoinAction.Clear -> "История скрыта."
        is CoinAction.Plus -> {
            val status = plusDetails(response)
            if (status.active && status.expiry != null) "Плюс действует до ${coinDate(status.expiry)}."
            else "Проверьте срок подписки в разделе «Плюс»."
        }
        is CoinAction.Package -> {
            val payment = coinPayment(response)
            require(payment.pack == action.pack)
            withContext(Dispatchers.IO) { attempts.track(payment, requireNotNull(key)) }
            "Заказ №${payment.id} · ${payment.label}. Проверьте его в списке покупок."
        }
        else -> {
            val tx = response.getLong("transaction_id")
            require(tx > 0 && (action == CoinAction.Bonus || plan.amount == response.getLong("amount")))
            val note = if (response.optBoolean("replayed")) "Повторного списания нет." else "Готово."
            "$note Операция №$tx · ${response.getLong("amount")} монет."
        }
    }
    if (action !is CoinAction.Package && key != null) withContext(Dispatchers.IO) { attempts.complete(plan.operation, key) }
    return message
}

@Composable
internal fun CoinReceipt(title: String, details: String) {
    var open by remember(title, details) { mutableStateOf(false) }
    TextButton({ open = true }) { Text("Квитанция") }
    if (open) AlertDialog(onDismissRequest = { open = false },
        title = { Text(title) }, text = { Text("$details\n\nСправочная квитанция SocialNet. Не заменяет кассовый чек.") },
        confirmButton = { TextButton({ open = false }) { Text("Закрыть") } })
}

@Composable
internal fun CoinActionButton(
    api: SocialnetApi, action: CoinAction, enabled: Boolean = true, onSuccess: () -> Unit = {}
) {
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val scope = rememberCoroutineScope()
    val sync = MobileSync.get(LocalContext.current)
    var open by remember(api, action) { mutableStateOf(false) }
    var notice by remember(api, action) { mutableStateOf("") }
    var owner by remember(api, action) { mutableLongStateOf(0L) }
    var username by remember(api, action) { mutableStateOf((action as? CoinAction.Person)?.username.orEmpty()) }
    var quantity by remember(api, action) { mutableStateOf("") }
    var memo by remember(api, action) { mutableStateOf("") }
    var anonymous by remember(api, action) { mutableStateOf(false) }
    var review by remember(api, action) { mutableStateOf<CoinReview?>(null) }
    var busy by remember(api, action) { mutableStateOf(false) }
    var error by remember(api, action) { mutableStateOf("") }
    fun close() {
        open = false
        review = null
        owner = 0
        quantity = ""
        memo = ""
        username = (action as? CoinAction.Person)?.username.orEmpty()
        error = ""
    }
    fun active() = open && sync.api === api && api.hasSession()
    if (open || notice.isNotBlank()) DisposableEffect(lifecycle, api, action) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_PAUSE) { close(); notice = "" }
        }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }
    fun next(approved: CoinReview?) {
        if (busy || !active()) return
        busy = true
        error = ""
        scope.launch {
            try {
                if (owner == 0L) {
                    val account = api.request("/users/me", allowOffline = false).getLong("id")
                    if (!active()) return@launch
                    owner = account
                    anonymous = api.app.getSharedPreferences("wallet-defaults", Context.MODE_PRIVATE)
                        .getBoolean("anonymous:$account", false)
                    if (action.isTransfer) return@launch
                }
                val current = api.review(action, owner, username, quantity, memo, anonymous)
                if (!active()) return@launch
                if (approved == null || current != approved) {
                    review = current
                    if (approved != null) error = "Данные изменились. Проверьте их ещё раз."
                    return@launch
                }
                val result = api.submit(action, approved) { active() }
                if (active()) {
                    notice = result
                    close()
                    onSuccess()
                }
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) {
                if (active()) {
                    review = null
                    error = coinError(e, action == CoinAction.Bonus)
                }
            } finally { busy = false }
        }
    }
    OutlinedButton({
        if (!busy && !open) {
            notice = ""
            open = true
            next(null)
        }
    }, enabled = enabled && !busy && !open, modifier = Modifier.fillMaxWidth()) { Text(action.label) }
    if (notice.isNotBlank()) Text(notice, style = MaterialTheme.typography.bodyMedium)
    if (!open) return
    val plan = review
    AlertDialog(
        onDismissRequest = { if (!busy) close() }, title = { Text(action.label) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (plan != null) {
                    Text(plan.details)
                    if (plan.retry) Text("Результат прошлого запроса неизвестен. Повторим его с прежним ключом, без повторного списания.",
                        color = MaterialTheme.colorScheme.primary)
                    plan.warnings.forEach { Text(it, color = MaterialTheme.colorScheme.error) }
                    if (action.isTransfer) {
                        Text("Проверьте получателя. Если у вас просят код или торопят с переводом, отмените его.")
                    }
                } else if (action.isTransfer && owner > 0) {
                    if (action is CoinAction.Payout) {
                        PayoutRecipients(api, action.id, owner, username, !busy) { username = it }
                    } else if (action is CoinAction.Person && action.id == null) {
                        OutlinedTextField(username, { username = it.take(65) }, singleLine = true,
                            enabled = !busy, label = { Text("Получатель @username") })
                    } else if (action is CoinAction.Person) Text("@$username")
                    OutlinedTextField(quantity, { quantity = it }, singleLine = true,
                        label = { Text("Сумма в монетах") }, enabled = !busy,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
                    OutlinedTextField(memo, { if (it.length <= 200) memo = it },
                        enabled = !busy, label = { Text("Комментарий до 200 знаков") }, maxLines = 5)
                    if (action is CoinAction.Fund) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Switch(anonymous, { anonymous = it }, enabled = !busy)
                            Text("Без имени", Modifier.padding(start = 8.dp))
                        }
                        TextButton({
                            api.app.getSharedPreferences("wallet-defaults", Context.MODE_PRIVATE)
                                .edit().putBoolean("anonymous:$owner", anonymous).apply()
                        }, enabled = !busy) { Text("Запомнить выбор для сборов") }
                    }
                }
                if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
            }
        },
        confirmButton = {
            TextButton({ next(plan) }, enabled = !busy && enabled) {
                Text(when {
                    plan == null -> "Проверить"
                    action is CoinAction.Package -> "Создать заказ"
                    action == CoinAction.Clear -> "Скрыть операции"
                    plan.amount > 0L -> "Списать ${plan.amount}"
                    else -> "Подтвердить"
                })
            }
        },
        dismissButton = { TextButton({ close() }, enabled = !busy) { Text("Отмена") } }
    )
}
