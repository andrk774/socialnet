package com.socialnet.mobile

import android.app.DatePickerDialog
import android.content.Intent
import android.net.Uri
import android.provider.CalendarContract
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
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
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.net.URI
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject

private val ticketHost = Regex("""([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,63}|xn--[a-z0-9-]{1,59})""")

// Validate independently of the server. Never pass arbitrary uploader text to an intent.
internal fun concertTicket(raw: String): URI? {
    if (raw.isEmpty() || raw.length > 2048 || raw.toByteArray().size > 2048 ||
        raw.any { it.isWhitespace() || it.isISOControl() || it.category == CharCategory.FORMAT }) return null
    val uri = runCatching { URI(raw) }.getOrNull() ?: return null
    val domain = uri.host?.lowercase(Locale.ROOT) ?: return null
    if (!uri.scheme.equals("https", true) || uri.rawUserInfo != null ||
        (uri.rawAuthority != uri.host && uri.rawAuthority != "${uri.host}:443") ||
        domain.length > 253 || !ticketHost.matches(domain) ||
        listOf(".localhost", ".local", ".internal").any { domain.endsWith(it) }) return null
    return uri
}

internal data class TrackConcert(val day: LocalDate, val place: String, val venue: String, val ticketUrl: String = "") {
    fun payload() = JSONObject().put("date",day.toString()).put("place",place).put("venue",venue).put("ticket_url",ticketUrl)

    // Let the calendar app show its editor. No calendar access or automatic insertion.
    fun calendarIntent(artist: String, title: String = "Концерт"): Intent {
        val start = day.atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli()
        return Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI)
            .putExtra(CalendarContract.Events.TITLE, "$title · $artist")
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
    val url = (item.opt("ticket_url") as? String).orEmpty()
    return TrackConcert(day,place,venue,if (concertTicket(url) != null) url else "")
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
    var failure by remember(concert) { mutableStateOf("") }
    val link = remember(concert) { concertTicket(concert.ticketUrl) }
    val locale = LocalConfiguration.current.locales[0]
    val date = concert.day.format(DateTimeFormatter.ofPattern("d MMMM", locale))
    val headline = stringResource(R.string.concert_headline, date, concert.place)
    Surface(modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 5.dp),
        color = MaterialTheme.colorScheme.surfaceContainerHigh, shape = RoundedCornerShape(30.dp)) {
        Row(Modifier.clickable(onClickLabel = stringResource(R.string.concert_open)) { open = true }
            .heightIn(min = 48.dp).padding(horizontal = 15.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Icon(Icons.Default.ConfirmationNumber, null, Modifier.size(25.dp).rotate(-42f))
            Text(headline,Modifier.weight(1f),fontSize = 16.sp,lineHeight = 20.sp,fontWeight = FontWeight.SemiBold,
                maxLines = 2, overflow = TextOverflow.Ellipsis)
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight,null,tint = LocalContentColor.current.copy(alpha = .4f))
        }
    }
    if (open) AlertDialog(onDismissRequest = { open = false },
        title = { Text(headline) },
        text = { Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(artist, fontWeight = FontWeight.Bold)
            Text(concert.day.format(DateTimeFormatter.ofPattern("dd.MM.yyyy")))
            Text(concert.venue)
            if (link == null) Text(stringResource(R.string.concert_author),style = MaterialTheme.typography.bodySmall)
            link?.let { ticket ->
                HorizontalDivider()
                Text(stringResource(R.string.concert_external), style = MaterialTheme.typography.labelLarge)
                Text(ticket.host, fontWeight = FontWeight.SemiBold)
                Text(stringResource(R.string.concert_warning), style = MaterialTheme.typography.bodySmall)
                Button(modifier = Modifier.fillMaxWidth(), onClick = {
                    try {
                        failure = ""
                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(ticket.toASCIIString()).normalizeScheme())
                            .addCategory(Intent.CATEGORY_BROWSABLE))
                    } catch (_: Exception) { failure = context.getString(R.string.concert_link_error) }
                }) { Text(stringResource(R.string.concert_buy)) }
            }
            if (failure.isNotEmpty()) Text(failure,color = MaterialTheme.colorScheme.error)
        } },
        confirmButton = { TextButton(onClick = {
            try { failure = ""; context.startActivity(concert.calendarIntent(artist, context.getString(R.string.concert_title))) } catch (_: Exception) { failure = context.getString(R.string.concert_calendar_error) }
        }) { Text(stringResource(R.string.concert_calendar)) } },
        dismissButton = { TextButton(onClick = { open = false }) { Text(stringResource(R.string.concert_close)) } })
}

@Composable internal fun ConcertEditor(api: SocialnetApi, track: JSONObject, close: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val path = concertPath(track.getString("id"))
    var day by remember { mutableStateOf<LocalDate?>(null) }
    var place by remember { mutableStateOf("") }
    var venue by remember { mutableStateOf("") }
    var ticket by remember { mutableStateOf("") }
    var previousTicket by remember { mutableStateOf("") }
    val validTicket = ticket.isBlank() || concertTicket(ticket.trim()) != null
    var published by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf(false) }
    LaunchedEffect(path) {
        try {
            upcomingConcert(api.request(path,allowOffline = false))?.let {
                day = it.day; place = it.place; venue = it.venue; published = true
                previousTicket = it.ticketUrl
                ticket = it.ticketUrl
            }
            busy = false
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { error = context.getString(R.string.concert_load_error) }
    }
    fun submit(remove: Boolean) {
        if (busy) return
        val value = day ?: return
        busy = true
        scope.launch {
            try {
                if (remove) api.update(path,JSONObject(),"DELETE")
                else {
                    val data = TrackConcert(value,place.trim(),venue.trim(),ticket.trim()).payload()
                    // Earlier servers strictly reject unknown fields. Omit an unused link.
                    if (previousTicket.isEmpty() && ticket.isBlank()) data.remove("ticket_url")
                    api.update(path, data)
                }
                concertChanges.intValue++
                close()
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) { error = context.getString(R.string.concert_edit_error) }
            finally { busy = false }
        }
    }
    AlertDialog(onDismissRequest = close,title = { Text(stringResource(R.string.concert_title)) },text = {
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
            }) { Text(day?.format(DateTimeFormatter.ofPattern("dd.MM.yyyy")) ?: stringResource(R.string.concert_date)) }
            OutlinedTextField(value = place,onValueChange = { if(it.length<=80) place=it },label = { Text(stringResource(R.string.concert_where)) },
                placeholder = { Text(stringResource(R.string.concert_city)) },singleLine = true,enabled = !busy)
            OutlinedTextField(value = venue,onValueChange = { if(it.length<=160) venue=it },label = { Text(stringResource(R.string.concert_venue)) },
                singleLine = true,enabled = !busy)
            OutlinedTextField(value = ticket, onValueChange = { ticket = it },
                label = { Text(stringResource(R.string.concert_link)) }, placeholder = { Text("https://…") },
                singleLine = true, enabled = !busy, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                isError = !validTicket, supportingText = {
                    Text(if (validTicket) stringResource(R.string.concert_optional)
                         else stringResource(R.string.concert_invalid))
                })
            if (published) TextButton(enabled = !busy,onClick = { confirm = true }) { Text(stringResource(R.string.concert_unpublish)) }
        }
    },confirmButton = { TextButton(enabled = !busy && day?.isBefore(LocalDate.now())==false && place.isNotBlank() && venue.isNotBlank() && validTicket,
        onClick = { submit(false) }) { Text(if (published) stringResource(R.string.concert_save) else stringResource(R.string.concert_publish)) } },
        dismissButton = { TextButton(onClick = close) { Text(stringResource(R.string.concert_cancel)) } })
    if (confirm) AlertDialog(onDismissRequest = { confirm = false }, title = { Text(stringResource(R.string.concert_confirm)) },
        confirmButton = { TextButton(onClick = { confirm = false;submit(true) }) { Text(stringResource(R.string.concert_remove)) } },
        dismissButton = { TextButton(onClick = { confirm = false }) { Text(stringResource(R.string.concert_cancel)) } })
}
