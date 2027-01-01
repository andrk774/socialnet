package com.socialnet.mobile

import android.app.DatePickerDialog
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale
import kotlin.math.roundToInt

internal data class InsightPeriod(val first: LocalDate, val last: LocalDate) {
    init { require(ChronoUnit.DAYS.between(first, last) in 0L..366L) }
    fun query() = "start=$first&end=$last"
}

internal data class InsightEntry(
    val id: Long, val kind: String, val description: String, val date: Instant, val archived: Boolean,
    val likes: Long, val comments: Long, val viewers: Long
) {
    val score get() = if (kind == "story") viewers else likes + comments
    fun matches(type: String, state: String) = kind == type && (kind == "post" || state == "all" ||
        state == "active" && !archived || state == "archive" && archived)
}

internal fun insightsRows(result: JSONObject) = result.objectItems().take(1000).map { entry ->
    InsightEntry(entry.getLong("id"), entry.getString("kind"), entry.optString("text"),
        Instant.parse(entry.getString("created_at")), entry.getBoolean("archived"),
        entry.getLong("likes"), entry.getLong("comments"), entry.getLong("viewers"))
}

private fun insightCsvCell(text: String): String {
    // Also guard spreadsheet formulas hidden behind leading whitespace or a BOM.
    val first = text.dropWhile { it.isWhitespace() || it == '\uFEFF' }.firstOrNull()
    val safe = if (first in setOf('=', '+', '-', '@') || text.startsWith('\t') || text.startsWith('\r')) "'$text" else text
    return "\"" + safe.replace("\"", "\"\"") + "\""
}

internal fun insightsCsv(rows: List<InsightEntry>): String = buildString {
    append('\uFEFF')
    fun line(vararg cells: String) { append(cells.joinToString(";", transform = ::insightCsvCell)).append("\r\n") }
    line("Тип", "ID", "Описание", "Дата публикации UTC", "Реакции за период", "Комментарии за период", "Уникальные просмотры истории за период")
    rows.forEach { row ->
        val post = row.kind == "post"
        line(row.kind, row.id.toString(), row.description, row.date.toString(),
            if (post) row.likes.toString() else "", if (post) row.comments.toString() else "",
            if (post) "" else row.viewers.toString())
    }
}

internal fun insightGroups(response: JSONObject) = response.objectItems("groups").filter {
    it.optLong("count") >= 10 && it.optString("label").isNotBlank()
}

private val insightDate: DateTimeFormatter = DateTimeFormatter.ofPattern("dd.MM.yyyy")

@Composable
internal fun NativeInsights(api: SocialnetApi, section: String, onBack: () -> Unit) {
    val personal = section.substringBefore('?') == "statistics"
    var version by remember { mutableIntStateOf(0) }
    DiscoveryFrame(if (personal) "Моя статистика" else "Аудитория и публикации", onBack, { version++ }, false) {
        if (personal) key(api) { PersonalInsights(api, version) }
        else key(api, version) { CreatorStudio(api, detailed = section.startsWith("studio/insights")) }
    }
}

private class InsightExport(val owner: Long, val rows: List<InsightEntry>)

@Composable
private fun PersonalInsights(api: SocialnetApi, version: Int) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val today = remember { LocalDate.now(ZoneOffset.UTC) }
    var first by rememberSaveable { mutableStateOf(today.minusDays(6).toString()) }
    var last by rememberSaveable { mutableStateOf(today.toString()) }
    var period by remember { mutableStateOf(InsightPeriod(today.minusDays(6), today)) }
    var type by rememberSaveable { mutableStateOf("post") }
    var view by rememberSaveable { mutableStateOf("overview") }
    var state by rememberSaveable { mutableStateOf("all") }
    var entries by remember(period, version) { mutableStateOf<List<InsightEntry>?>(null) }
    var limited by remember(period, version) { mutableStateOf(false) }
    var owner by remember(period, version) { mutableLongStateOf(0L) }
    var error by remember(period, version) { mutableStateOf("") }
    var transfer by remember { mutableStateOf<InsightExport?>(null) }
    var status by remember { mutableStateOf("") }
    val rows = remember(entries, type, state) { entries.orEmpty().filter { it.matches(type, state) } }
    val selected = remember(first, last) {
        runCatching { InsightPeriod(LocalDate.parse(first), LocalDate.parse(last)) }.getOrNull()
    }
    val columns = if (type == "story") "Истории" else "Публикации"
    val export = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/csv")) { uri ->
        val snapshot = transfer
        transfer = null
        if (uri != null && snapshot != null) scope.launch {
            status = try {
                val sync = MobileSync.get(context)
                require(sync.api === api && api.hasSession() && api.fresh("/users/me").getLong("id") == snapshot.owner)
                withContext(Dispatchers.IO) {
                    val csv = insightsCsv(snapshot.rows)
                    require(sync.api === api && api.hasSession() && uri.scheme == "content")
                    requireNotNull(context.contentResolver.openOutputStream(uri, "wt")).use { stream ->
                        stream.write(csv.toByteArray(Charsets.UTF_8))
                    }
                }
                "CSV сохранён · строк ${snapshot.rows.size}"
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) { "Не удалось сохранить файл. Проверьте аккаунт и доступ к папке." }
        }
    }
    LaunchedEffect(period, version) {
        try {
            val me = api.fresh("/users/me").getLong("id")
            val response = api.fresh("/users/me/statistics?${period.query()}")
            require(me > 0L && MobileSync.get(context).api === api)
            owner = me
            limited = response.optBoolean("truncated")
            entries = insightsRows(response)
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = discoveryFailure(e) }
    }
    fun choose(start: Boolean) {
        val date = LocalDate.parse(if (start) first else last)
        DatePickerDialog(context, { _, year, month, day ->
            val value = LocalDate.of(year, month + 1, day).toString()
            if (start) first = value else last = value
        }, date.year, date.monthValue - 1, date.dayOfMonth).show()
    }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            TextButton({ openSection(context, "studio/insights") }) { Text("Аналитика автора и клипов") }
            Text("Только ваши публикации. Даты указаны по UTC.", style = MaterialTheme.typography.bodyMedium)
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton({ choose(true) }) { Text("С ${LocalDate.parse(first).format(insightDate)}") }
                OutlinedButton({ choose(false) }) { Text("По ${LocalDate.parse(last).format(insightDate)}") }
            }
            if (selected == null) Text("Выберите начало и конец периода до 367 дней включительно.", color = MaterialTheme.colorScheme.error)
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Button({ selected?.let { period = it; status = "" } }, enabled = selected != null && selected != period) { Text("Применить") }
                OutlinedButton({
                    transfer = InsightExport(owner, rows)
                    try { export.launch("socialnet-$type-${period.first}-${period.last}.csv") }
                    catch (_: Exception) { transfer = null; status = "Не удалось открыть выбор файла." }
                }, enabled = entries != null && selected == period && transfer == null) { Text("Экспорт CSV") }
            }
            if (status.isNotBlank()) Text(status)
            Text("Период отчёта · ${period.first.format(insightDate)} — ${period.last.format(insightDate)}")
            DiscoveryChips(listOf("post" to "Посты", "story" to "Истории"), type) { type = it; status = "" }
            DiscoveryChips(listOf("overview" to "Общее", "content" to "Контент", "audience" to "Аудитория"), view) { view = it }
            if (type == "story" && view != "audience") DiscoveryChips(
                listOf("all" to "Все", "active" to "Активные", "archive" to "Архив"), state
            ) { state = it; status = "" }
            if (limited) Text("Итоги публикаций и CSV охватывают только последние 1 000 записей.", color = MaterialTheme.colorScheme.primary)
            if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
            else if (entries == null) LinearProgressIndicator(Modifier.fillMaxWidth())
        }
        if (entries != null && view == "audience") item {
            key(api, owner, period, type, version) { InsightsAudience(api, period, type) }
        } else if (entries != null) {
            if (view == "overview") item {
                ElevatedCard(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("$columns до конца периода · ${rows.size}", style = MaterialTheme.typography.titleMedium)
                        if (type == "post") {
                            Text("Реакции · ${rows.sumOf { it.likes }}")
                            Text("Комментарии · ${rows.sumOf { it.comments }}")
                            Text("За период учитываются сохранённые реакции и комментарии, в том числе к старым постам. Охват не учитывается.")
                        } else {
                            Text("Сумма уникальных просмотров · ${rows.sumOf { it.viewers }}")
                            Text("Зритель учитывается один раз для каждой истории. Ваши просмотры исключены.")
                        }
                    }
                }
            }
            if (rows.isEmpty()) item { Text("Нет данных для выбранного периода и фильтра.") }
            if (view == "overview" && rows.isNotEmpty()) item {
                val best = rows.sortedByDescending { it.score }.take(10)
                val max = best.first().score.coerceAtLeast(1)
                Text(if (type == "post") "По числу взаимодействий" else "По числу зрителей",
                    style = MaterialTheme.typography.titleLarge)
                best.forEach { entry ->
                    Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(entry.description.ifBlank { "№${entry.id}" }, Modifier.weight(1f), maxLines = 1,
                            overflow = TextOverflow.Ellipsis)
                        Text(entry.score.toString(), Modifier.padding(start = 8.dp))
                    }
                    LinearProgressIndicator(progress = { entry.score.toFloat() / max }, modifier = Modifier.fillMaxWidth())
                }
            }
            items(rows, key = { "${it.kind}-${it.id}" }) { entry ->
                HorizontalDivider()
                Text(entry.description.ifBlank { "№${entry.id}" }, style = MaterialTheme.typography.titleMedium)
                Text(entry.date.atOffset(ZoneOffset.UTC).format(insightDate), style = MaterialTheme.typography.bodySmall)
                if (entry.kind == "post") {
                    Text("Реакции · ${entry.likes}    Комментарии · ${entry.comments}")
                    TextButton({ openSection(context, "p/${entry.id}") }) { Text("Открыть запись") }
                } else {
                    Text("Зрители · ${entry.viewers}    " + if (entry.archived) "В архиве" else "Активна")
                }
            }
        }
    }
}

@Composable
private fun InsightsAudience(api: SocialnetApi, period: InsightPeriod, kind: String) {
    var groups by remember { mutableStateOf<List<JSONObject>?>(null) }
    var error by remember { mutableStateOf("") }
    LaunchedEffect(api, period, kind) {
        try { groups = insightGroups(api.fresh("/users/me/statistics/audience?${period.query()}&kind=$kind")) }
        catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = discoveryFailure(e) }
    }
    Text(if (kind == "post") "Читатели с реакциями и комментариями" else "Зрители всех историй",
        style = MaterialTheme.typography.titleLarge)
    Text("Учитываются открытые профили, по одному разу в каждой категории. Группы меньше 10 человек скрыты.")
    if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
    else if (groups == null) LinearProgressIndicator(Modifier.fillMaxWidth())
    else if (groups.orEmpty().isEmpty()) Text("За этот период недостаточно данных.")
    groups.orEmpty().forEach { group ->
        ListItem(headlineContent = { Text(group.getString("label")) },
            supportingContent = { Text(if (group.optString("kind") == "gender") "Пол" else "Возраст") },
            trailingContent = { Text(group.getLong("count").toString(), style = MaterialTheme.typography.titleLarge) })
    }
}

internal fun insightsRate(posts: List<JSONObject>): Double? {
    val views = posts.sumOf { it.optLong("reach") }
    if (views <= 0L) return null
    val interactions = posts.sumOf { it.optLong("likes") + it.optLong("comments") + it.optLong("shares") }
    return interactions * 100.0 / views
}

private fun trialRate(rows: List<JSONObject>) =
    insightsRate(rows)?.let { String.format(Locale.forLanguageTag("ru"), "%.1f", it) } ?: "—"

@Composable
internal fun TrialComparison(rows: List<JSONObject>) {
    val trials = rows.filter { it.optBoolean("trial") }
    if (trials.isEmpty()) return
    val published = rows.filter { !it.optBoolean("trial") && it.objectItems("clips").isNotEmpty() }
    val context = LocalContext.current
    OutlinedCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Пробные показы", style = MaterialTheme.typography.titleLarge)
            Text("Реакции, комментарии и пересылки на 100 просмотров. Возраст клипов не учитывается.")
            Text("Опубликованные клипы · ${trialRate(published)} по ${published.size} записям")
            trials.forEach { post ->
                val id = post.getLong("id")
                TextButton({ openSection(context, "p/$id") }) { Text(post.optString("title").ifBlank { "Клип №$id" }) }
                Text("${trialRate(listOf(post))} на 100 просмотров · всего просмотров ${post.optLong("reach")}")
            }
            Text("Через 24 часа клип попадёт в основную ленту. Завершить пробу раньше можно в карточке клипа.")
        }
    }
}

internal data class InsightDrop(val second: Int, val window: Int, val points: Int)

internal fun strongestClipDrop(seconds: List<Int>, measured: Int): InsightDrop? {
    if (measured < 10 || seconds.size < 6) return null
    val width = minOf(5, seconds.size / 3)
    fun mean(start: Int) = (start until start + width).sumOf { seconds[it].toDouble() } / width
    var best = 0.0
    var index = 0
    for (i in width..seconds.size - width) {
        val delta = mean(i - width) - mean(i)
        if (delta > best) { index = i; best = delta }
    }
    if (best / measured < 0.15) return null
    return InsightDrop(index + 1, width, (100 * best / measured).roundToInt())
}

internal fun clipPercent(value: Long, total: Long): Int =
    if (total <= 0L) 0 else (100.0 * value.coerceIn(0L, total) / total).roundToInt()

private fun clipAdvice(video: JSONObject, seconds: List<Int>): String {
    val plays = video.optLong("plays")
    if (plays < 10) return "Для подсказки нужно хотя бы 10 зрителей."
    val drop = strongestClipDrop(seconds, video.optInt("measured"))
    if (drop != null) return "На ${drop.second}-й секунде доля зрителей в среднем на ${drop.points} п. п. ниже, чем за предыдущие ${drop.window} с. Проверьте переход и паузу перед ним."
    val first = video.optLong("quarter")
    val end = video.optLong("finish")
    return when {
        first.toDouble() / plays < .6 -> "Первую четверть увидели ${clipPercent(first, plays)}% зрителей. Попробуйте сократить вступление."
        end.toDouble() / plays < .4 -> "Досмотрели ${clipPercent(end, plays)}% зрителей. Сравните с более коротким монтажом."
        video.optLong("converted") == 0L -> "Новых подписок пока нет. Расскажите в финале, когда выйдет продолжение."
        else -> "Досмотрели ${clipPercent(end, plays)}% зрителей. Сравните с клипом той же длины, изменив первые кадры."
    }
}

@Composable
internal fun ClipInsights(video: JSONObject) {
    val measured = video.optInt("measured")
    val seconds = remember(video) {
        val values = video.optJSONArray("seconds")
        if (values == null) emptyList() else List(values.length()) { values.optInt(it).coerceIn(0, measured.coerceAtLeast(0)) }
    }
    var expanded by remember(video) { mutableStateOf(false) }
    var selected by remember(video) { mutableIntStateOf(0) }
    if (measured > 0 && seconds.isNotEmpty()) {
        TextButton({ expanded = !expanded }) { Text(if (expanded) "Скрыть график" else "Удержание по секундам") }
        if (expanded) {
            Text("Зрителей с данными · $measured. Повторы в одну секунду учитываются один раз.")
            val accent = MaterialTheme.colorScheme.primary
            val bars = MaterialTheme.colorScheme.secondaryContainer
            val label = "${selected + 1} с · зрителей ${seconds[selected]} · ${clipPercent(seconds[selected].toLong(), measured.toLong())}%"
            Canvas(Modifier.fillMaxWidth().height(116.dp).pointerInput(seconds) {
                detectTapGestures { position ->
                    selected = (position.x * seconds.size / size.width.coerceAtLeast(1)).toInt().coerceIn(seconds.indices)
                }
            }) {
                val width = size.width / seconds.size
                seconds.forEachIndexed { index, count ->
                    val height = (count.toFloat() / measured * size.height).coerceAtLeast(2f)
                    drawRect(if (selected == index) accent else bars, Offset(index * width, size.height - height),
                        Size((width - 1f).coerceAtLeast(1f), height))
                }
            }
            if (seconds.size > 1) Slider(selected.toFloat(), { selected = it.roundToInt().coerceIn(seconds.indices) },
                valueRange = 0f..seconds.lastIndex.toFloat(), modifier = Modifier.semantics { contentDescription = "Секунда клипа" })
            Text(label, style = MaterialTheme.typography.titleMedium)
        }
    }
    Text(clipAdvice(video, seconds), style = MaterialTheme.typography.bodyMedium)
}
