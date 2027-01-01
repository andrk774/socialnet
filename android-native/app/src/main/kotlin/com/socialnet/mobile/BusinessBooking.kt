package com.socialnet.mobile

import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import android.content.Intent
import android.provider.CalendarContract
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.net.URI
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale

internal fun bookingSeriesValid(
    start: Instant, end: Instant, frequency: String, count: Int, zone: ZoneId, now: Instant
): Boolean {
    val duration = Duration.between(start, end)
    if (start <= now || duration < Duration.ofMinutes(15) || duration > Duration.ofHours(8)) return false
    val limit = now.atZone(ZoneOffset.UTC).plusMonths(6).toInstant()
    if (start > limit) return false
    if (frequency.isEmpty()) return count == 1
    if (count !in 2..26 || frequency !in setOf("daily", "weekly")) return false
    val first = start.atZone(zone)
    val days = if (frequency == "daily") 1L else 7L
    return (1 until count).all {
        val next = first.plusDays(days * it)
        next.toInstant() <= limit && next.toLocalTime() == first.toLocalTime()
    }
}

// RFC 5545 lines are folded at a byte boundary without splitting UTF-8 code points.
private fun foldCalendarLine(line: String): String = buildString {
    var bytes = 0
    var offset = 0
    while (offset < line.length) {
        val codePoint = line.codePointAt(offset)
        val length = when {
            codePoint < 0x80 -> 1
            codePoint < 0x800 -> 2
            codePoint < 0x10000 -> 3
            else -> 4
        }
        if (bytes + length > 75) {
            append("\r\n ")
            bytes = 1
        }
        appendCodePoint(codePoint)
        bytes += length
        offset += Character.charCount(codePoint)
    }
}

internal fun bookingCalendar(id: Long, title: String, start: Instant, end: Instant, now: Instant = Instant.now()): String {
    require(id > 0 && end > start)
    val summary = title.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,")
        .replace(Regex("\\r\\n?|\\n")) { "\\n" }.replace(Regex("[\\p{Cntrl}]"), " ")
    val format = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'", Locale.ROOT).withZone(ZoneOffset.UTC)
    val host = URI(BuildConfig.SERVER_URL).host
    val lines = listOf("BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SocialNet//Booking//RU", "BEGIN:VEVENT",
        "UID:booking-$id@$host", "DTSTAMP:" + format.format(now), "DTSTART:" + format.format(start),
        "DTEND:" + format.format(end), "SUMMARY:$summary", "END:VEVENT", "END:VCALENDAR", "")
    return lines.joinToString("\r\n") { foldCalendarLine(it) }
}

@Composable
internal fun BusinessBooking(desk: Desk) {
    var tab by remember { mutableStateOf("slots") }
    var editor by remember { mutableStateOf(false) }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val zone = remember { ZoneId.systemDefault() }
    var calendar by remember { mutableStateOf<String?>(null) }
    val save = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/calendar")) { uri ->
        val entry = calendar
        calendar = null
        if (uri != null && entry != null && uri.scheme == "content") scope.launch {
            try {
                withContext(Dispatchers.IO) {
                    requireNotNull(context.contentResolver.openOutputStream(uri, "wt")).use { it.write(entry.toByteArray()) }
                }
                Toast.makeText(context, "Событие сохранено", Toast.LENGTH_SHORT).show()
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                desk.error = "Не удалось сохранить событие"
            }
        }
    }
    BackHandler(editor) { editor = false }
    if (editor) {
        NewBookingSlot(desk, zone) { editor = false }
        return
    }
    DeskChoices(mapOf("slots" to "Свободное время", "bookings" to "Мои записи", "schedule" to "Моё расписание"), tab) {
        tab = it
        desk.result = ""
        desk.error = ""
    }
    Text("Часовой пояс · " + zone.id, style = MaterialTheme.typography.bodySmall)
    if (tab == "schedule") Button({ editor = true }) { Text("Открыть время для записи") }
    DeskLoad(desk, "/booking") { data ->
        val rows = data.objectItems(tab)
        key(tab) {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(vertical = 12.dp)) {
                if (rows.isEmpty()) item { Text("Пока нет записей") }
                items(rows, key = { it.optLong("id") }) { row ->
                    val id = row.optLong("id")
                    val mine = row.optLong("owner_id") == desk.actor.id
                    val title = row.field("title")
                    val start = runCatching { Instant.parse(row.field("starts_at")) }.getOrNull()
                    val end = runCatching { Instant.parse(row.field("ends_at")) }.getOrNull()
                    val period = feedDate(row.field("starts_at")) + " — " + feedDate(row.field("ends_at"))
                    DeskCard {
                        Text(title, style = MaterialTheme.typography.titleLarge)
                        Text(period, color = MaterialTheme.colorScheme.primary)
                        when (tab) {
                            "slots" -> {
                                Text(if (mine) "Ваш интервал" else "Организатор · @" + row.field("username"))
                                if (!mine && id > 0) {
                                    var opened by remember { mutableStateOf(false) }
                                    var note by remember { mutableStateOf("") }
                                    if (opened) {
                                        DeskInput("Заметка организатору", note, 1000, 3) { note = it }
                                        Button({
                                            desk.ask("Записаться на «$title»?\n$period\n" + note.trim(), "",
                                                "/booking/slots/$id/reserve", deskBody("note" to note.trim())) {
                                                tab = "bookings"
                                                desk.result = "Запись подтверждена"
                                            }
                                        }) { Text("Подтвердить запись") }
                                    }
                                    TextButton({ opened = !opened }) { Text(if (opened) "Свернуть" else "Записаться") }
                                }
                            }
                            "schedule" -> {
                                val closed = row.optBoolean("closed")
                                val booked = !row.isNull("booking_id")
                                Text(if (closed) "Закрыто" else if (booked) "Занято" else "Свободно")
                                if (!closed && id > 0) {
                                    val label = if (booked) "Закрыть интервал и отменить запись" else "Закрыть интервал"
                                    TextButton({
                                        desk.ask("Закрыть интервал «$title» и отменить возможную запись?\n$period",
                                            "", "/booking/slots/$id/close")
                                    }) { Text(label, color = MaterialTheme.colorScheme.error) }
                                }
                            }
                            "bookings" -> {
                                val confirmed = row.field("status") == "booked"
                                Text(if (mine) "Гость · @" + row.field("guest_name") else "Организатор · @" + row.field("owner_name"))
                                if (row.field("note").isNotBlank()) Text(row.field("note"))
                                Text(if (confirmed) "Подтверждена" else "Отменена")
                                if (confirmed && id > 0 && (mine || row.optLong("guest_id") == desk.actor.id)) {
                                    if (start != null && end != null && end > start) {
                                        Row {
                                            TextButton({
                                                val intent = Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI)
                                                    .putExtra(CalendarContract.Events.TITLE, title)
                                                    .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, start.toEpochMilli())
                                                    .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, end.toEpochMilli())
                                                runCatching { context.startActivity(intent) }.onFailure {
                                                    desk.error = "Календарь недоступен. Сохраните файл ICS."
                                                }
                                            }) { Text("В календарь") }
                                            TextButton({
                                                calendar = bookingCalendar(id, title, start, end)
                                                runCatching { save.launch("socialnet-$id.ics") }.onFailure {
                                                    calendar = null
                                                    desk.error = "Выбор файла недоступен"
                                                }
                                            }) { Text("Сохранить ICS") }
                                        }
                                    }
                                    TextButton({ desk.ask("Отменить запись «$title»?\n$period", "", "/booking/$id/cancel") }) {
                                        Text("Отменить запись", color = MaterialTheme.colorScheme.error)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun NewBookingSlot(desk: Desk, zone: ZoneId, close: () -> Unit) = DeskColumn {
    var title by remember { mutableStateOf("") }
    var start by remember { mutableStateOf(Instant.now().truncatedTo(ChronoUnit.MINUTES).plusSeconds(3600)) }
    var end by remember { mutableStateOf(start.plusSeconds(3600)) }
    var frequency by remember { mutableStateOf("") }
    var number by remember { mutableStateOf("4") }
    val count = if (frequency.isBlank()) 1 else number.toIntOrNull() ?: 0
    val valid = bookingSeriesValid(start, end, frequency, count, zone, Instant.now())
    val frequencies = mapOf("" to "Один раз", "daily" to "Ежедневно", "weekly" to "Еженедельно")
    Text("Время для записи", style = MaterialTheme.typography.titleLarge)
    Text("От 15 минут до 8 часов на ближайшие полгода. Часовой пояс · " + zone.id)
    DeskInput("Название", title, 160) { title = it }
    DeskDateTime("Начало", start) {
        val duration = Duration.between(start, end)
        start = it
        end = it.plus(if (duration.isNegative || duration.isZero) Duration.ofHours(1) else duration)
    }
    DeskDateTime("Окончание", end) { end = it }
    DeskChoices(frequencies, frequency) { frequency = it }
    if (frequency.isNotBlank()) DeskInput("Количество дат от 2 до 26", number, 2) { number = it.filter(Char::isDigit) }
    if (!valid) Text("Проверьте время начала, длительность и период повторения.", color = MaterialTheme.colorScheme.error)
    Button({
        if (bookingSeriesValid(start, end, frequency, count, zone, Instant.now())) {
            val payload = deskBody("title" to title.trim(), "starts_at" to start.toString(), "ends_at" to end.toString())
            if (frequency.isNotEmpty()) payload.put("recurrence",
                deskBody("frequency" to frequency, "count" to count, "time_zone" to zone.id))
            desk.ask("Опубликовать «$title»?\n" + feedDate(start.toString()) + " — " + feedDate(end.toString()) +
                "\n" + frequencies[frequency] + " · дат $count", "", "/booking/slots", payload) {
                desk.result = "Открыто интервалов · " + (it.optJSONArray("ids")?.length() ?: count)
                close()
            }
        } else desk.error = "Время начала уже прошло."
    }, enabled = valid && title.isNotBlank()) { Text("Опубликовать") }
    TextButton(close) { Text("Отмена") }
}
