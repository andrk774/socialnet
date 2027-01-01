package com.socialnet.mobile

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.time.YearMonth
import java.time.format.TextStyle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun MusicInsights(api: SocialnetApi, owner: String, session: MusicSession, onFull: () -> Unit) {
    var open by remember(owner) { mutableStateOf(false) }
    val colors = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
            .background(Brush.horizontalGradient(listOf(colors.primaryContainer, colors.tertiaryContainer)))
            .clickable { open = true }.padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Icon(Icons.Default.BarChart, null, Modifier.size(30.dp), tint = colors.onPrimaryContainer)
        Column(Modifier.weight(1f)) {
            Text(stringResource(R.string.music_insights), style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold, color = colors.onPrimaryContainer)
            Text(stringResource(R.string.music_insights_subtitle), style = MaterialTheme.typography.bodySmall,
                color = colors.onPrimaryContainer)
        }
        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = colors.onTertiaryContainer)
    }
    if (open) {
        ModalBottomSheet(onDismissRequest = { open = false },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
            MusicInsightsSheet(api) { track, source ->
                open = false
                session.start(listOf(track), 0, source = source)
                onFull()
            }
        }
    }
}

@Composable
private fun MusicInsightsSheet(api: SocialnetApi, play: (JSONObject, String) -> Unit) {
    var period by remember { mutableStateOf("30") }
    var selectedYear by remember { mutableStateOf<Int?>(null) }
    var years by remember { mutableStateOf(emptyList<Int>()) }
    var retry by remember { mutableIntStateOf(0) }
    var summary by remember(period, selectedYear, retry) { mutableStateOf<JSONObject?>(null) }
    var error by remember(period, selectedYear, retry) { mutableStateOf("") }
    LaunchedEffect(period, selectedYear, retry) {
        try {
            val suffix = selectedYear?.let { "&year=$it" }.orEmpty()
            val data = api.request("/music/stats?period=$period$suffix", allowOffline = false)
            val available = data.getJSONArray("years")
            val current = if (selectedYear == null) data.getInt("year") else years.first()
            years = (listOf(current) + (0 until available.length()).map { available.getInt(it) }).distinct()
            summary = data
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = mobileOperationError(e)
        }
    }
    val heading = if (period == "year" && summary != null)
        stringResource(R.string.music_insights_year, summary!!.getInt("year"))
    else stringResource(R.string.music_insights)
    Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp)) {
        Text(heading, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            @Composable fun choice(key: String, label: String, year: Int? = null) {
                FilterChip(selected = key == period && year == selectedYear, label = { Text(label) },
                    onClick = { period = key; selectedYear = year })
            }
            choice("30", stringResource(R.string.music_insights_30))
            choice("90", stringResource(R.string.music_insights_90))
            choice("year", years.firstOrNull()?.toString() ?: stringResource(R.string.music_insights_current_year))
            years.drop(1).forEach { choice("year", it.toString(), it) }
            choice("all", stringResource(R.string.music_insights_all))
        }
        if (error.isNotBlank()) {
            Text(error, color = MaterialTheme.colorScheme.error)
            TextButton(onClick = { retry++ }) { Text(stringResource(R.string.library_retry)) }
        } else if (summary == null) {
            LinearProgressIndicator(Modifier.fillMaxWidth().padding(vertical = 24.dp))
        } else {
            key(period, selectedYear) { ListeningSummary(api, summary!!, heading, play) }
        }
    }
}

@Composable
private fun ListeningSummary(api: SocialnetApi, data: JSONObject, heading: String, play: (JSONObject, String) -> Unit) {
    val colors = MaterialTheme.colorScheme
    val scope = rememberCoroutineScope()
    var loading by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf("") }
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (data.optInt("days") == 0) {
            Text(stringResource(R.string.music_insights_empty))
        } else {
            MusicRecapCard(data)
            Row(Modifier.fillMaxWidth().background(colors.secondaryContainer, RoundedCornerShape(18.dp))
                .padding(horizontal = 12.dp, vertical = 16.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("days" to R.string.music_insights_days, "tracks" to R.string.music_insights_tracks,
                    "artists" to R.string.music_insights_artists).forEach { (field, label) ->
                    Column(Modifier.weight(1f)) {
                        Text(data.getInt(field).toString(), style = MaterialTheme.typography.headlineSmall,
                            fontWeight = FontWeight.Bold, color = colors.onSecondaryContainer)
                        Text(stringResource(label), style = MaterialTheme.typography.labelMedium,
                            color = colors.onSecondaryContainer)
                    }
                }
            }
        }
        Text(stringResource(R.string.music_insights_note), style = MaterialTheme.typography.bodySmall,
            color = colors.onSurfaceVariant)
        if (data.optInt("days") > 0) {
            Text("Достижения за период", style = MaterialTheme.typography.titleMedium)
            listOf(Triple("Неделя с музыкой", "days", 7), Triple("Месяц с музыкой", "days", 30),
                Triple("Сотня разных треков", "tracks", 100)).forEach { (label, field, target) ->
                val progress = data.optInt(field).coerceAtMost(target)
                Text((if (progress == target) "✓ " else "") + "$label · $progress/$target")
            }
        }
        val months = data.objectItems("months")
        if (months.isNotEmpty()) MusicMonthChart(months)
        val tracks = data.objectItems("top_tracks")
        if (tracks.isNotEmpty()) Text(stringResource(R.string.music_insights_top_tracks),
            style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        if (error.isNotBlank()) Text(error, color = colors.error)
        tracks.forEachIndexed { index, track ->
            val id = track.getString("id")
            Row(Modifier.fillMaxWidth().clickable(enabled = loading == null) {
                loading = id
                error = ""
                scope.launch {
                    try {
                        // Resolve the track again, including its current availability and playback URL.
                        play(api.request("/tracks/$id", allowOffline = false), heading)
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        error = mobileOperationError(e)
                    } finally {
                        loading = null
                    }
                }
            }.heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text((index + 1).toString(), color = colors.primary)
                Column(Modifier.weight(1f)) {
                    Text(track.optString("title"), maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text(track.optString("artist"), style = MaterialTheme.typography.bodySmall,
                        color = colors.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                Text(stringResource(R.string.music_insights_day_count, track.getInt("days")))
                if (loading == id) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
                else Icon(Icons.Default.PlayArrow, stringResource(R.string.player_play), tint = colors.primary)
            }
        }
        val artists = data.objectItems("top_artists")
        if (artists.isNotEmpty()) Text(stringResource(R.string.music_insights_top_artists),
            style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        artists.forEachIndexed { index, artist ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text((index + 1).toString(), color = colors.primary)
                Text(artist.optString("artist"), Modifier.weight(1f))
                Text(stringResource(R.string.music_insights_day_count, artist.getInt("days")))
            }
        }
    }
}

@Composable
private fun MusicMonthChart(months: List<JSONObject>) {
    val locale = LocalConfiguration.current.locales[0]
    val peak = months.maxOf { it.getInt("days") }.coerceAtLeast(1)
    Text(stringResource(R.string.music_insights_months), style = MaterialTheme.typography.titleMedium,
        fontWeight = FontWeight.Bold)
    months.forEach { row ->
        val days = row.getInt("days")
        val month = YearMonth.parse(row.getString("month")).month
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(month.getDisplayName(TextStyle.SHORT_STANDALONE, locale), Modifier.widthIn(min = 56.dp),
                style = MaterialTheme.typography.labelLarge)
            Box(Modifier.weight(1f)) {
                Box(Modifier.fillMaxWidth(days / 31f).height(10.dp)
                    .background(if (days == peak) MaterialTheme.colorScheme.primary else
                        MaterialTheme.colorScheme.tertiary, RoundedCornerShape(6.dp)))
            }
            Text(days.toString(), style = MaterialTheme.typography.labelLarge)
        }
    }
}

/** Only fields shown on the card may enter the user's Android share sheet. */
internal fun musicRecapText(data: JSONObject): String {
    if (data.optInt("days") <= 0) return ""
    val period = when (data.optString("period")) {
        "year" -> data.optInt("year").toString()
        "30" -> "30 дней"
        "90" -> "90 дней"
        else -> "Всё время"
    }
    val track = data.objectItems("top_tracks").firstOrNull()
    val artist = data.objectItems("top_artists").firstOrNull()?.optString("artist").orEmpty()
    fun clean(s: String) = s.replace(Regex("[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}]+"), " ").trim().take(120)
    return buildList {
        add("Моя музыка · $period")
        add("Дней с музыкой — ${data.optInt("days")} · Треков — ${data.optInt("tracks")}")
        if (artist.isNotBlank()) add("Артист № 1 — ${clean(artist)}")
        if (track != null) {
            val label = listOf("artist","title").map { clean(track.optString(it)) }.filter(String::isNotBlank)
            if (label.isNotEmpty()) add("Трек № 1 — ${label.joinToString(" — ")}")
        }
    }.joinToString("\n")
}

@Composable
internal fun MusicRecapCard(data: JSONObject) {
    val recap = remember(data) { musicRecapText(data) }
    if (recap.isBlank()) return
    val lines = recap.lines()
    val context = androidx.compose.ui.platform.LocalContext.current
    val colors = MaterialTheme.colorScheme
    val tracks = data.objectItems("top_tracks")
    val peak = tracks.maxOfOrNull { it.optInt("days") }?.coerceAtLeast(1) ?: 1
    var preview by remember(data) { mutableStateOf(false) }
    var failed by remember(data) { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(
        Brush.linearGradient(listOf(colors.primaryContainer,colors.tertiaryContainer)))
        .padding(18.dp),verticalArrangement=Arrangement.spacedBy(10.dp)) {
        Text(lines.first(),style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold,color=colors.onPrimaryContainer)
        if (tracks.isNotEmpty()) {
            Row(Modifier.fillMaxWidth().height(54.dp),horizontalArrangement=Arrangement.spacedBy(5.dp),
                verticalAlignment=Alignment.Bottom) {
                tracks.forEachIndexed { index, track ->
                    val fraction = (track.optInt("days").toFloat()/peak).coerceIn(.05f,1f)
                    Box(Modifier.weight(1f).fillMaxHeight(fraction)
                        .background(if(index==0)colors.primary else colors.tertiary.copy(alpha=.65f),RoundedCornerShape(6.dp)))
                }
            }
            Text("Любимые треки по дням прослушивания",style=MaterialTheme.typography.labelMedium,color=colors.onPrimaryContainer)
        }
        for (line in lines.drop(2)) Text(line,style=MaterialTheme.typography.titleMedium,
            maxLines=2,overflow=TextOverflow.Ellipsis,color=colors.onPrimaryContainer)
        Button(onClick={preview=true;failed=false}) { Text("Поделиться итогами") }
    }
    if (preview) AlertDialog(onDismissRequest={preview=false},
        title={Text("Ваши итоги")},
        text={Column(Modifier.verticalScroll(rememberScrollState())){
            Text(recap)
            if(failed) Text("Не удалось открыть меню отправки",color=colors.error)
        }},
        confirmButton={TextButton(onClick={
            val send = android.content.Intent(android.content.Intent.ACTION_SEND)
                .setType("text/plain").putExtra(android.content.Intent.EXTRA_TEXT,recap)
            try {
                context.startActivity(android.content.Intent.createChooser(send,"Поделиться итогами"))
                preview=false
            } catch (_: android.content.ActivityNotFoundException) { failed=true }
        }) {Text("Выбрать приложение")}},
        dismissButton={TextButton(onClick={preview=false}) {Text("Отмена")}})
}
