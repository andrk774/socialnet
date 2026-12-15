package com.socialnet.mobile

import android.app.DatePickerDialog
import android.content.Intent
import android.provider.CalendarContract
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ConfirmationNumber
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject

internal data class TrackConcert(val day: LocalDate, val place: String, val venue: String) {
    val headline: String get() = "Концерт " + day.format(DateTimeFormatter.ofPattern("d MMMM", Locale.forLanguageTag("ru"))) + " " + place
    fun payload() = JSONObject().put("date",day.toString()).put("place",place).put("venue",venue)

    // Let the calendar app show its editor. No calendar access or automatic insertion.
    fun calendarIntent(artist: String): Intent {
        val start = day.atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli()
        return Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI)
            .putExtra(CalendarContract.Events.TITLE, "Концерт · $artist")
            .putExtra(CalendarContract.Events.EVENT_LOCATION, venue)
            .putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, true)
            .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, start)
            .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, start + 86_400_000L)
    }
}

internal fun upcomingConcert(data: JSONObject, today: LocalDate = LocalDate.now()): TrackConcert? {
    val item = data.optJSONObject("concert") ?: return null
    val day = runCatching { LocalDate.parse(item.getString("date")) }.getOrNull() ?: return null
    val place = (item.opt("place") as? String)?.trim() ?: return null
    val venue = (item.opt("venue") as? String)?.trim() ?: return null
    if (day < today || place.length !in 1..80 || venue.length !in 1..160) return null
    return TrackConcert(day,place,venue)
}

private fun concertPath(id: String) = "/tracks/${android.net.Uri.encode(id)}/concert"
private val concertChanges = mutableIntStateOf(0)

@Composable internal fun TrackConcertBanner(api: SocialnetApi, track: JSONObject) {
    val id = track.optString("id")
    if (id.isBlank()) return
    key(id, concertChanges.intValue) {
        var event by remember { mutableStateOf<TrackConcert?>(null) }
        LaunchedEffect(api) {
            // Avoid starting requests for tracks skipped in rapid succession.
            delay(450)
            while (true) {
                event = try { upcomingConcert(api.request(concertPath(id), allowOffline = false)) }
                catch (e: CancellationException) { throw e }
                catch (_: Exception) { null }
                delay(15 * 60_000L)
            }
        }
        val artist = track.optString("artist").trim()
        event?.let { ConcertPill(it,artist) }
    }
}

@Composable internal fun ConcertPill(concert: TrackConcert, artist: String) {
    val context = LocalContext.current
    var open by remember(concert) { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    Surface(modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 5.dp),
        color = MaterialTheme.colorScheme.surfaceContainerHigh, shape = RoundedCornerShape(30.dp)) {
        Row(Modifier.clickable(onClickLabel = "Открыть концерт") { open = true }
            .heightIn(min = 48.dp).padding(horizontal = 15.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Icon(Icons.Default.ConfirmationNumber, null, Modifier.size(25.dp).rotate(-42f))
            Text(concert.headline,Modifier.weight(1f),fontSize = 16.sp,lineHeight = 20.sp,fontWeight = FontWeight.SemiBold,
                maxLines = 2, overflow = TextOverflow.Ellipsis)
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight,null,tint = LocalContentColor.current.copy(alpha = .4f))
        }
    }
    if (open) AlertDialog(onDismissRequest = { open = false },
        title = { Text(concert.headline) },
        text = { Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(artist, fontWeight = FontWeight.Bold)
            Text(concert.day.format(DateTimeFormatter.ofPattern("dd.MM.yyyy")))
            Text(concert.venue)
            Text("Анонс разместил автор загрузки.",style = MaterialTheme.typography.bodySmall)
            if (failed) Text("Не удалось открыть календарь.",color = MaterialTheme.colorScheme.error)
        } },
        confirmButton = { TextButton(onClick = {
            try { context.startActivity(concert.calendarIntent(artist)) } catch (_: Exception) { failed = true }
        }) { Text("В календарь") } },
        dismissButton = { TextButton(onClick = { open = false }) { Text("Закрыть") } })
}

@Composable internal fun ConcertEditor(api: SocialnetApi, track: JSONObject, close: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val path = concertPath(track.getString("id"))
    var day by remember { mutableStateOf<LocalDate?>(null) }
    var place by remember { mutableStateOf("") }
    var venue by remember { mutableStateOf("") }
    var published by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf(false) }
    LaunchedEffect(path) {
        try {
            upcomingConcert(api.request(path,allowOffline = false))?.let {
                day = it.day; place = it.place; venue = it.venue; published = true
            }
            busy = false
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { error = "Не удалось получить анонс. Проверьте подключение и версию сервера." }
    }
    fun submit(remove: Boolean) {
        if (busy) return
        val value = day ?: return
        busy = true
        scope.launch {
            try {
                if (remove) api.update(path,JSONObject(),"DELETE")
                else api.update(path,TrackConcert(value,place.trim(),venue.trim()).payload())
                concertChanges.intValue++
                close()
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) { error = "Изменения не сохранены. Проверьте данные и подключение." }
            finally { busy = false }
        }
    }
    AlertDialog(onDismissRequest = close,title = { Text("Концерт") },text = {
        Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(track.optString("title"),maxLines = 2,overflow = TextOverflow.Ellipsis)
            if (error.isNotBlank()) Text(error,color = MaterialTheme.colorScheme.error)
            if (busy && error.isEmpty()) LinearProgressIndicator(Modifier.fillMaxWidth())
            OutlinedButton(enabled = !busy,onClick = {
                val selected = day ?: LocalDate.now()
                DatePickerDialog(context,{ _,y,m,d -> day = LocalDate.of(y,m+1,d) },
                    selected.year,selected.monthValue-1,selected.dayOfMonth).apply {
                    datePicker.minDate = System.currentTimeMillis()
                    show()
                }
            }) { Text(day?.format(DateTimeFormatter.ofPattern("dd.MM.yyyy")) ?: "Выбрать дату") }
            OutlinedTextField(value = place,onValueChange = { if(it.length<=80) place=it },label = { Text("Где") },
                placeholder = { Text("в Челябинске") },singleLine = true,enabled = !busy)
            OutlinedTextField(value = venue,onValueChange = { if(it.length<=160) venue=it },label = { Text("Площадка и адрес") },
                singleLine = true,enabled = !busy)
            if (published) TextButton(enabled = !busy,onClick = { confirm = true }) { Text("Снять анонс") }
        }
    },confirmButton = { TextButton(enabled = !busy && day?.isBefore(LocalDate.now())==false && place.isNotBlank() && venue.isNotBlank(),
        onClick = { submit(false) }) { Text(if (published) "Сохранить" else "Опубликовать") } },
        dismissButton = { TextButton(onClick = close) { Text("Отмена") } })
    if (confirm) AlertDialog(onDismissRequest = { confirm = false }, title = { Text("Снять анонс концерта?") },
        confirmButton = { TextButton(onClick = { confirm = false;submit(true) }) { Text("Снять") } },
        dismissButton = { TextButton(onClick = { confirm = false }) { Text("Отмена") } })
}
