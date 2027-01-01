package com.socialnet.mobile

import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import androidx.compose.ui.platform.LocalContext
import java.math.BigDecimal
import java.util.Locale

internal fun counterAddress(kind: String, target: String): String? {
    val code = target.trim().lowercase()
    val valid = when (kind) {
        "post" -> code.matches(Regex("[1-9][0-9]{0,18}")) && code.toLongOrNull() != null
        "video", "clip" -> businessUUID.matches(code)
        else -> false
    }
    return if (valid) "/admin/view-counts/$kind/$code" else null
}

@Composable
internal fun StaffCounters(desk: Desk) {
    var kind by remember { mutableStateOf("post") }
    var target by remember { mutableStateOf("") }
    var path by remember { mutableStateOf<String?>(null) }
    val options = mapOf("post" to "Публикация", "video" to "Видео", "clip" to "Клип")
    DeskColumn {
        Text("Корректировка меняет только видимый счётчик. Реальные просмотры сохраняются для аналитики и рекомендаций.")
        DeskChoices(options, kind) { kind = it; path = null; target = "" }
        DeskInput(if (kind == "post") "Номер публикации" else "UUID видео", target, 36) { target = it; path = null }
        TextButton({ path = counterAddress(kind, target) }, enabled = counterAddress(kind, target) != null) { Text("Открыть счётчик") }
        path?.let { address ->
            DeskLoad(desk, address) { counter ->
                val previous = counter.optLong("adjustment")
                DeskFields(counter, "actual" to "Реальные", "adjustment" to "Корректировка", "displayed" to "Показывается")
                var input by remember { mutableStateOf(previous.toString()) }
                var reason by remember { mutableStateOf("") }
                val offset = input.toLongOrNull()
                DeskInput("Итоговая корректировка ±1 млрд", input, 11) { input = it }
                TextButton({ input = "0" }) { Text("Сбросить корректировку") }
                DeskInput("Основание от 10 символов", reason, 1000, 4) { reason = it }
                val finalValue = (counter.optLong("actual") + (offset ?: 0L)).coerceAtLeast(0)
                if (offset != null) Text("После сохранения · $finalValue")
                Button({
                    if (offset != null) desk.ask("Изменить отображаемые просмотры до $finalValue для «" + options[kind] +
                        "» $target?\n" + reason.trim(), "system.manage", address, deskBody("adjustment" to offset,
                        "revision" to counter.optLong("revision"), "reason" to reason.trim()), "PUT")
                }, enabled = offset != null && offset in -1_000_000_000L..1_000_000_000L && offset != previous &&
                    reason.trim().length >= 10) { Text("Сохранить в журнале") }
            }
        }
    }
}

private val indicators = mapOf("arpu" to "ARPU, ₽", "arppu" to "ARPPU, ₽", "conversion" to "Первый платёж, %",
    "paying" to "Доля платящих, %", "ltv" to "Накопленный доход на пользователя, ₽", "roi" to "ROI, %")
private val planDays = mapOf(7 to "7 дней", 30 to "30 дней", 90 to "90 дней")
private val planStates = mapOf("backlog" to "Идея", "planned" to "Запланировано", "running" to "В работе",
    "review" to "Анализ", "done" to "Завершено", "stopped" to "Остановлено")
private val segments = mapOf("all" to "Все", "new" to "Новые", "returning" to "Вернувшиеся", "paying" to "Плательщики",
    "whales" to "Крупные плательщики")

internal fun monetizationRatio(numerator: Double, denominator: Double): Double? =
    if (denominator > 0 && numerator.isFinite() && denominator.isFinite()) numerator / denominator else null

@Composable
internal fun MonetizationPanel(desk: Desk) {
    var days by remember { mutableIntStateOf(30) }
    val context = LocalContext.current
    DeskChoices(planDays, days) { days = it }
    DeskLoad(desk, "/admin/monetization?days=$days") { data ->
        val metrics = data.optJSONObject("metrics") ?: return@DeskLoad
        val plan = data.optJSONObject("plan") ?: return@DeskLoad
        var page by remember { mutableStateOf("stats") }
        val targets = plan.optJSONObject("targets") ?: JSONObject()
        DeskChoices(mapOf("stats" to "Показатели", "daily" to "По дням", "targets" to "Цели", "plan" to "План"), page) {
            page = it
        }
        key(page) {
            DeskColumn {
                when (page) {
                    "daily" -> metrics.objectItems("daily").asReversed().forEach { day ->
                        DeskCard {
                            Text(day.field("day") + " · " + BigDecimal.valueOf(day.optLong("net"), 2) + " ₽")
                            DeskFields(day, "orders" to "Покупок")
                        }
                    }
                    "targets" -> GoalEditor(desk, plan, targets)
                    "plan" -> PlanEditor(desk, plan)
                    else -> {
                        val net = metrics.optLong("net") / 100.0
                        val costs = plan.optDouble("costs", 0.0)
                        val values = mapOf("arpu" to monetizationRatio(net, metrics.optDouble("active")),
                            "arppu" to monetizationRatio(net, metrics.optDouble("payers")),
                            "conversion" to monetizationRatio(100.0 * metrics.optLong("first_paid"), metrics.optDouble("registered")),
                            "paying" to monetizationRatio(100.0 * metrics.optLong("payers"), metrics.optDouble("active")),
                            "ltv" to monetizationRatio(metrics.optLong("lifetime_net") / 100.0, metrics.optDouble("users")),
                            "roi" to if (plan.optInt("cost_days") == days) monetizationRatio(100.0 * (net - costs), costs) else null)
                        DeskCard {
                            Text("После возвратов · " + BigDecimal.valueOf(metrics.optLong("net"), 2) + " ₽",
                                style = MaterialTheme.typography.titleMedium)
                            Text("Оплаты · " + BigDecimal.valueOf(metrics.optLong("gross"), 2) + " ₽")
                            Text("Возвраты · " + BigDecimal.valueOf(metrics.optLong("refunds"), 2) + " ₽")
                            DeskFields(metrics, "active" to "Активные", "payers" to "Плательщики", "orders" to "Покупки",
                                "registered" to "Регистрации", "first_paid" to "Впервые оплатили", "repeat_paid" to "Повторили покупку")
                        }
                        indicators.forEach { (key, label) ->
                            val value = values[key]
                            DeskCard {
                                Text(label, color = MaterialTheme.colorScheme.primary)
                                Text(value?.let { String.format(Locale.forLanguageTag("ru"), "%.2f", it) } ?: "Нет данных",
                                    style = MaterialTheme.typography.titleLarge)
                                if (!targets.isNull(key)) Text("Цель · " + targets.field(key))
                            }
                        }
                        metrics.optJSONObject("segments")?.let { grouped ->
                            DeskFields(grouped, *segments.toList().toTypedArray())
                        }
                        if (desk.can("system.manage")) TextButton({ openSection(context, "admin?tab=yookassa") }) {
                            Text("Настройки ЮKassa")
                        }
                    }
                }
            }
        }
    }
}

private fun goalValue(input: String, percent: Boolean = false): Double? = input.trim().replace(',', '.').toDoubleOrNull()
    ?.takeIf { it.isFinite() && it >= 0 && it <= (if (percent) 100.0 else 1e12) }

@Composable
private fun GoalEditor(desk: Desk, plan: JSONObject, targets: JSONObject) {
    var costs by remember { mutableStateOf(plan.field("costs")) }
    var period by remember { mutableIntStateOf(plan.optInt("cost_days")) }
    var threshold by remember { mutableStateOf(plan.field("whale_rub")) }
    var entries by remember { mutableStateOf(indicators.keys.associateWith { targets.field(it) }) }
    val values = entries.filterValues { it.isNotBlank() }.mapValues { (key, raw) ->
        goalValue(raw, key in setOf("conversion", "paying"))
    }
    indicators.forEach { (key, label) ->
        DeskInput(label, entries.getValue(key), 24) { entries = entries + (key to it) }
    }
    Text("Расходы за период", style = MaterialTheme.typography.titleMedium)
    DeskChoices(planDays, period) { period = it }
    DeskInput("Расходы, ₽", costs, 24) { costs = it }
    DeskInput("Порог крупных платежей, ₽", threshold, 10) { threshold = it.filter(Char::isDigit) }
    val amount = goalValue(costs)
    val thresholdValue = threshold.toLongOrNull() ?: 0L
    Button({
        val changed = JSONObject(plan.toString()).put("costs", amount).put("cost_days", period)
            .put("whale_rub", thresholdValue).put("targets", JSONObject(values))
        desk.ask("Сохранить цели и расходы $costs ₽ за $period дней?", "finance.manage",
            "/admin/monetization/plan", changed, "PUT")
    }, enabled = amount != null && values.values.none { it == null } && period in planDays && thresholdValue in 1L..1_000_000_000L) {
        Text("Сохранить цели")
    }
}

@Composable
private fun PlanEditor(desk: Desk, plan: JSONObject) {
    val projects = plan.objectItems()
    var selected by remember { mutableIntStateOf(-1) }
    if (selected < 0) {
        Button({ selected = projects.size }, enabled = projects.size < 100) { Text("Добавить инициативу") }
        projects.forEachIndexed { index, item ->
            DeskCard {
                Text(item.field("title"), style = MaterialTheme.typography.titleMedium)
                Text(item.field("quarter") + " · " + planStates[item.field("status")].orEmpty())
                TextButton({ selected = index }) { Text("Изменить") }
            }
        }
        return
    }
    val item = projects.getOrNull(selected) ?: JSONObject()
    val fields = mapOf("title" to ("Название" to 160), "quarter" to ("Квартал" to 20), "owner" to ("Ответственный" to 160),
        "hypothesis" to ("Гипотеза" to 3000), "metric" to ("Метрика" to 1000), "guardrail" to ("Ограничения" to 1000),
        "result" to ("Результат" to 5000))
    var form by remember(selected) { mutableStateOf(fields.keys.associateWith { item.field(it) }) }
    var segment by remember(selected) { mutableStateOf(item.field("segment").ifBlank { "all" }) }
    var status by remember(selected) { mutableStateOf(item.field("status").ifBlank { "backlog" }) }
    DeskChoices(planStates, status) { status = it }
    DeskChoices(segments, segment) { segment = it }
    fields.forEach { (key, field) ->
        DeskInput(field.first, form.getValue(key), field.second, if (field.second > 160) 5 else 1) {
            form = form + (key to it)
        }
    }
    val valid = form.getValue("title").isNotBlank() && fields.all { (name, spec) ->
        name == "title" || form.getValue(name).toByteArray().size <= spec.second
    }
    fun save(remove: Boolean) {
        val list = projects.toMutableList()
        val row = JSONObject(form).put("segment", segment).put("status", status)
        if (remove) list.removeAt(selected) else if (selected < list.size) list[selected] = row else list.add(row)
        val label = if (remove) "Удалить" else "Сохранить"
        val name = if (remove) item.field("title") else form.getValue("title")
        desk.ask("$label инициативу «$name»?", "finance.manage", "/admin/monetization/plan",
            JSONObject(plan.toString()).put("items", JSONArray(list)), "PUT")
    }
    Button({ save(false) }, enabled = valid) { Text("Сохранить") }
    if (selected < projects.size) TextButton({ save(true) }) { Text("Удалить", color = MaterialTheme.colorScheme.error) }
    TextButton({ selected = -1 }) { Text("К плану") }
}

@Composable
internal fun CheckoutStatus(desk: Desk) {
    val context = LocalContext.current
    DeskLoad(desk, "/admin/yookassa") { status ->
        DeskColumn {
            DeskFields(status, "enabled" to "Продажи", "shop_active" to "Магазин активен", "is_test" to "Тестовый",
                "receipts_enabled" to "Чеки", "webhook_confirmed" to "Уведомления проверены",
                "operator_ready" to "Реквизиты готовы", "verified_at" to "Проверено")
            TextButton({ openSiteSection(context, "admin?tab=yookassa") }) { Text("Реквизиты и подключение на сайте") }
        }
    }
}
