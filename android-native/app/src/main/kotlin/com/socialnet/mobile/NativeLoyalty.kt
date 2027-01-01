package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.time.Instant

internal data class PromotionTerms(
    val version: String, val start: Instant, val end: Instant, val restriction: String, val amount: Long?
)
internal fun promotionTerms(row: JSONObject, now: Instant = Instant.now()): PromotionTerms {
    val terms = PromotionTerms(row.getString("version"), Instant.parse(row.getString("starts_at")),
        Instant.parse(row.getString("ends_at")), row.getString("restriction"),
        if (row.isNull("amount")) null else row.getLong("amount"))
    require(row.getBoolean("demo") && terms.version.isNotBlank() && terms.restriction.isNotBlank())
    require(now >= terms.start && now < terms.end && (terms.amount == null || terms.amount > 0L))
    return terms
}

@Composable
internal fun NativeLoyalty(api: SocialnetApi, demo: Boolean) {
    val scope = rememberCoroutineScope()
    var promo by remember { mutableStateOf(demo) }
    var revision by remember { mutableIntStateOf(0) }
    var owner by remember { mutableLongStateOf(0L) }
    var data by remember(promo, revision) { mutableStateOf<JSONObject?>(null) }
    var terms by remember(promo, revision) { mutableStateOf<PromotionTerms?>(null) }
    var step by remember(promo, revision) { mutableIntStateOf(0) }
    var confirm by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf("") }
    LaunchedEffect(promo, revision) {
        try {
            owner = api.request("/users/me", allowOffline = false).getLong("id")
            if (promo) terms = promotionTerms(api.request("/coin-promotion", allowOffline = false))
            else data = api.request("/loyalty", allowOffline = false)
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { notice = "Не удалось получить актуальные условия." }
    }
    LaunchedEffect(terms) {
        val offer = terms ?: return@LaunchedEffect
        delay((offer.end.toEpochMilli() - System.currentTimeMillis()).coerceAtLeast(1L))
        terms = null
        notice = "Срок действия предложения истёк."
    }
    val offer = terms
    val points = data?.optLong("points") ?: 0L
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(!promo, { promo = false; notice = "" }, enabled = !busy, label = { Text("Мои баллы") })
                FilterChip(promo, { promo = true; notice = "" }, enabled = !busy, label = { Text("Акция · демо") })
            }
            if (notice.isNotBlank()) Text(notice)
            if (busy || data == null && terms == null && notice.isBlank()) LinearProgressIndicator(Modifier.fillMaxWidth())
            TextButton({ notice = ""; revision++ }, enabled = !busy) { Text("Обновить") }
        }
        if (!promo && data != null) {
            item {
                Text("$points баллов", style = MaterialTheme.typography.headlineMedium)
                Text("Кешбэк ${data?.optLong("cashback_percent")}% за подтверждённые покупки Маркета, до 100 баллов в сутки. Баллы нельзя вывести или перевести.")
                Button({ confirm = true }, enabled = points >= 50L && !busy && data?.optLong("boost_cost") == 50L) {
                    Text("Продвинуть анкету · 50 баллов")
                }
                Text("История бонусов", style = MaterialTheme.typography.titleLarge)
            }
            val rows = data?.objectItems("history").orEmpty()
            if (rows.isEmpty()) item { Text("Здесь появятся начисления и списания") }
            items(rows) { entry ->
                Column {
                    Text("${entry.optString("reason")} · ${entry.optLong("points")}")
                    Text(coinDate(entry.optString("created_at")), style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        if (promo && offer != null) item {
            Text(if (step == 2) "Демонстрация завершена" else "Демо без списаний и начислений", style = MaterialTheme.typography.titleLarge)
            Text("Учебный пример. Ваш баланс не изменится.")
            Text(offer.amount?.let { "Пример начисления · $it монет" } ?: "Для расчёта подтвердите почту.")
            Text("С ${coinDate(offer.start.toString())} до ${coinDate(offer.end.toString())} по местному времени")
            Text(offer.restriction)
            if (step < 2 && offer.amount != null) Button({
                if (!busy) {
                    busy = true
                    scope.launch {
                        try {
                            val fresh = api.request("/coin-promotion/preview", JSONObject().put("version", offer.version))
                            require(promotionTerms(fresh) == offer && terms == offer)
                            step++
                        } catch (e: CancellationException) { throw e }
                        catch (_: Exception) { terms = null; notice = "Условия изменились. Обновите данные." }
                        finally { busy = false }
                    }
                }
            }, enabled = !busy) { Text(if (step == 0) "К подтверждению" else "Подтвердить демо") }
            if (step == 1) TextButton({ step = 0 }, enabled = !busy) { Text("Назад") }
        }
    }
    if (confirm) AlertDialog(onDismissRequest = { confirm = false }, title = { Text("Списать 50 баллов?") },
        text = { Text("Опубликованная анкета знакомств будет выше в выдаче 30 минут.") },
        dismissButton = { TextButton({ confirm = false }) { Text("Отмена") } },
        confirmButton = { Button({
            if (busy) return@Button
            confirm = false
            busy = true
            scope.launch {
                try {
                    val attempts = api.coinAttempts(owner)
                    val path = "/loyalty/redeem"
                    val key = withContext(Dispatchers.IO) { attempts.start(path) }
                    api.walletWrite(owner, path, JSONObject().put("request_key", key)) { MobileSync.get(api.app).api === api }
                    withContext(Dispatchers.IO) { attempts.complete(path, key) }
                    notice = "Операция подтверждена."
                    revision++
                } catch (e: CancellationException) { throw e }
                catch (e: Exception) {
                    notice = if (e is ApiFailure && e.status == 409) "Нужны 50 баллов и опубликованная анкета без активного продвижения." else coinError(e)
                } finally { busy = false }
            }
        }) { Text("Продвинуть") } })
}
