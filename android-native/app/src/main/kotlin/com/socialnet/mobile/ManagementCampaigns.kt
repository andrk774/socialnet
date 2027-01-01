package com.socialnet.mobile

import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import android.app.DatePickerDialog
import android.app.TimePickerDialog
import androidx.activity.compose.BackHandler
import androidx.compose.ui.platform.LocalContext
import java.math.BigDecimal
import java.net.URI
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

internal fun campaignAmount(raw: String, upper: Long = 1_000_000_000, allowZero: Boolean = false): Long? {
    val value = raw.trim().replace(',', '.')
    if (!Regex("[0-9]{1,8}([.][0-9]{1,2})?").matches(value)) return null
    return BigDecimal(value).movePointRight(2).longValueExact().takeIf { it <= upper && (allowZero || it > 0) }
}

internal fun campaignLink(raw: String): Boolean = runCatching {
    val url = URI(raw.trim())
    url.scheme == "https" && !url.host.isNullOrBlank() && url.userInfo == null &&
        raw.trim().toByteArray().size <= 2048 && url.port in -1..65535
}.getOrDefault(false)

internal fun campaignActions(
    actor: DeskPrincipal, staff: Boolean, ad: JSONObject, rate: Long, now: Instant = Instant.now()
): Set<String> {
    val owner = ad.optLong("owner_id")
    val own = actor.id == owner
    if (owner <= 0 || actor.id <= 0 || ad.optLong("id") <= 0) return emptySet()
    val status = ad.field("status")
    val valid = runCatching { Instant.parse(ad.field("ends_at")).isAfter(now) }.getOrDefault(false)
    return buildSet {
        if (staff && actor.can("ads.manage") && actor.can("ads.read")) {
            if (!own && status == "pending" && valid && ad.optLong("cpm_kopecks") > 0) add("approve")
            if (status in setOf("pending", "active", "paused")) add("reject")
        } else if (!staff && own) {
            if (status in setOf("draft", "rejected")) add("edit")
            if (status == "draft" && rate > 0 && valid) add("submit")
            if (status == "active") add("pause")
            if (status == "paused" && valid) add("resume")
        }
    }
}

private fun rubles(amount: Long, scale: Int = 2) = BigDecimal.valueOf(amount, scale).toPlainString().replace('.', ',')
private val campaignStates = mapOf("draft" to "Черновик", "pending" to "На проверке", "active" to "Активна",
    "rejected" to "Отклонена", "paused" to "На паузе")
private val campaignLabels = mapOf("edit" to "Изменить", "submit" to "Отправить на проверку",
    "approve" to "Одобрить", "reject" to "Отклонить", "pause" to "Приостановить", "resume" to "Возобновить")

@Composable
internal fun Campaigns(desk: Desk, staff: Boolean) {
    val context = LocalContext.current
    val path = if (staff) "/admin/ads/settings" else "/ads/settings"
    DeskLoad(desk, path) { settings ->
        if (settings.field("mode") != "test" || settings.optBoolean("billing_enabled", true)) {
            Text("Для этого режима рекламы откройте кабинет на сайте.")
            return@DeskLoad
        }
        val rate = settings.getLong("cpm_kopecks")
        val enabled = settings.getBoolean("enabled")
        var editor by remember { mutableStateOf<JSONObject?>(null) }
        var tariff by remember { mutableStateOf(false) }
        BackHandler(editor != null || tariff) { editor = null; tariff = false }
        val draft = editor
        when {
            draft != null -> CampaignEditor(desk, draft) { editor = null }
            tariff -> DeskColumn {
                var state by remember { mutableStateOf(enabled) }
                var text by remember { mutableStateOf(rubles(rate)) }
                val cpm = campaignAmount(text, 10_000_000, !state)
                DeskToggle("Показывать тестовые объявления", state) { state = it }
                DeskInput("За 1000 показов, ₽", text, 10) { text = it }
                Text("При включённых показах тариф должен быть больше нуля. Максимум 100 000 ₽.")
                Button({
                    if (cpm != null) desk.ask("Изменить тестовый тариф на " + rubles(cpm) + " ₽ и " +
                        (if (state) "включить" else "выключить") + " показы?", "ads.manage", path,
                        deskBody("enabled" to state, "cpm_kopecks" to cpm), "PUT")
                }, enabled = cpm != null && (rate != cpm || state != enabled)) { Text("Сохранить") }
                TextButton({ tariff = false }) { Text("Отмена") }
            }
            else -> {
                Text("Тестовый режим без списаний · " + rubles(rate) + " ₽ за 1000 показов",
                    style = MaterialTheme.typography.bodyMedium)
                if (!enabled) Text("Показы выключены", color = MaterialTheme.colorScheme.onSurfaceVariant)
                if (!staff) Button({ editor = JSONObject() }) { Text("Создать кампанию") }
                else if (desk.can("ads.manage")) TextButton({ tariff = true }) { Text("Тариф и показы") }
                DeskPage(desk, if (staff) "/mod/ads/campaigns" else "/ads/campaigns") { row ->
                    val title = row.field("title")
                    val id = row.optLong("id")
                    val status = row.field("status")
                    val actions = campaignActions(desk.actor, staff, row, rate)
                    Text(campaignStates[status] ?: status, color = MaterialTheme.colorScheme.primary)
                    Text(title, style = MaterialTheme.typography.titleLarge)
                    Text(row.field("body"))
                    val target = row.field("target_url")
                    Text(target, style = MaterialTheme.typography.bodySmall)
                    if (campaignLink(target)) TextButton({ openCheckedLink(context, target) }) { Text("Открыть ссылку") }
                    if (!staff && id > 0) TextButton({ openSection(context, "forms?ad=$id") }) { Text("Вопрос по кампании") }
                    DeskFields(row, "advertiser" to "Рекламодатель", "target_city" to "Город", "starts_at" to "Начало",
                        "ends_at" to "Окончание", "impressions" to "Показы", "clicks" to "Переходы")
                    if (row.optLong("impressions") > 0) {
                        Text(String.format(Locale.forLanguageTag("ru"), "CTR %.2f %%", row.optLong("clicks") * 100.0 / row.optLong("impressions")))
                    }
                    Text("Расход " + rubles(row.optLong("spent_milli_kopecks"), 5) +
                        " из " + rubles(row.optLong("budget_kopecks")) + " ₽")
                    if (row.optLong("cpm_kopecks") > 0) Text("Тариф " + rubles(row.optLong("cpm_kopecks")) + " ₽")
                    if (row.field("review_note").isNotBlank()) Text(row.field("review_note"))
                    var note by remember(id) { mutableStateOf("") }
                    if (staff && actions.isNotEmpty()) DeskInput("Комментарий модератора", note, 1000, 4) { note = it }
                    if (!staff && status == "draft" && rate == 0L) Text("Для отправки на проверку нужен активный тариф.")
                    actions.forEach { action ->
                        val label = campaignLabels.getValue(action)
                        TextButton({
                            if (action == "edit") editor = row
                            else desk.ask("$label кампанию «$title» №$id?\n" + note.trim(),
                                if (staff) "ads.manage" else "", (if (staff) "/mod" else "") + "/ads/campaigns/$id/action",
                                deskBody("action" to action, "note" to note.trim()))
                        }, enabled = action != "reject" || note.isNotBlank()) { Text(label) }
                    }
                }
            }
        }
    }
}

@Composable
internal fun DeskDateTime(label: String, time: Instant, change: (Instant) -> Unit) {
    val context = LocalContext.current
    val date = time.atZone(ZoneId.systemDefault())
    OutlinedButton({
        DatePickerDialog(context, { _, year, month, day ->
            TimePickerDialog(context, { _, hour, minute ->
                change(java.time.LocalDateTime.of(year, month + 1, day, hour, minute).atZone(date.zone).toInstant())
            }, date.hour, date.minute, true).show()
        }, date.year, date.monthValue - 1, date.dayOfMonth).show()
    }, Modifier.fillMaxWidth()) { Text(label + " · " + date.format(DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm"))) }
}

@Composable
private fun CampaignEditor(desk: Desk, draft: JSONObject, cancel: () -> Unit) = DeskColumn {
    val id = draft.optLong("id")
    var title by remember { mutableStateOf(draft.field("title")) }
    var body by remember { mutableStateOf(draft.field("body")) }
    var advertiser by remember { mutableStateOf(draft.field("advertiser")) }
    var url by remember { mutableStateOf(draft.field("target_url")) }
    var city by remember { mutableStateOf(draft.field("target_city")) }
    var cost by remember { mutableStateOf(if (id > 0) rubles(draft.optLong("budget_kopecks")) else "") }
    var start by remember { mutableStateOf(runCatching { Instant.parse(draft.field("starts_at")) }.getOrDefault(Instant.now())) }
    var end by remember { mutableStateOf(runCatching { Instant.parse(draft.field("ends_at")) }.getOrDefault(start.plus(Duration.ofDays(7)))) }
    val budget = campaignAmount(cost)
    val allowed = end > start && end > Instant.now() && Duration.between(start, end) <= Duration.ofDays(180)
    Text("Тестовое объявление", style = MaterialTheme.typography.titleLarge)
    DeskInput("Заголовок", title, 80) { title = it }
    DeskInput("Текст", body, 500, 6) { body = it }
    DeskInput("Рекламодатель", advertiser, 120) { advertiser = it }
    DeskInput("HTTPS-ссылка", url, 2048) { url = it }
    DeskInput("Город (необязательно)", city, 100) { city = it }
    DeskInput("Бюджет, ₽", cost, 11) { cost = it }
    if (cost.isNotBlank() && budget == null) Text("От 0,01 до 10 000 000 ₽", color = MaterialTheme.colorScheme.error)
    DeskDateTime("Начало", start) { start = it }
    DeskDateTime("Окончание", end) { end = it }
    if (!allowed) Text("Выберите будущую дату окончания. Срок кампании до 180 дней.", color = MaterialTheme.colorScheme.error)
    Button({
        if (budget != null) desk.ask("Сохранить «$title» с тестовым бюджетом $cost ₽ как черновик?", "",
            if (id > 0) "/ads/campaigns/$id" else "/ads/campaigns",
            deskBody("title" to title.trim(), "body" to body.trim(), "advertiser" to advertiser.trim(),
                "target_url" to url.trim(), "target_city" to city.trim(), "budget_kopecks" to budget,
                "starts_at" to start.toString(), "ends_at" to end.toString()), if (id > 0) "PUT" else "POST")
    }, enabled = title.isNotBlank() && body.isNotBlank() && advertiser.isNotBlank() &&
        campaignLink(url) && budget != null && allowed) { Text("Сохранить черновик") }
    TextButton(cancel) { Text("Отмена") }
}
