package com.socialnet.mobile

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import org.json.JSONObject

internal data class VideoCue(val start: Int, val end: Int, val text: String)

private val timing = Regex("""(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})""")
private fun timestamp(value: String): Int? {
    val (hours, minutes, seconds, fraction) = timing.matchEntire(value)?.destructured ?: return null
    val h = hours.ifEmpty { "0" }.toIntOrNull()?.takeIf { it <= 595 } ?: return null
    return ((h * 60 + minutes.toInt()) * 60 + seconds.toInt()) * 1000 + fraction.toInt()
}

private val tags = Regex("""<[^<>\n]{1,256}>""")
internal fun videoCues(content: String): List<VideoCue> {
    if (content.length > 200_000) return emptyList()
    val input = content.removePrefix("\uFEFF").replace("\r\n", "\n").replace('\r', '\n')
    if (input.substringBefore('\n').substringBefore(' ').trim() != "WEBVTT") return emptyList()
    return input.split(Regex("""\n[ \t]*\n""")).drop(1).mapNotNull { block ->
        val lines = block.trim().lines()
        if (lines.first().substringBefore(" ") in setOf("NOTE", "STYLE", "REGION")) return@mapNotNull null
        val index = if ("-->" in lines.first()) 0 else 1
        val times = lines.getOrNull(index)?.split("-->") ?: return@mapNotNull null
        if (times.size != 2) return@mapNotNull null
        val start = timestamp(times[0].trim()) ?: return@mapNotNull null
        val end = timestamp(times[1].trim().substringBefore(' ').substringBefore('\t')) ?: return@mapNotNull null
        val text = tags.replace(lines.drop(index + 1).joinToString("\n"), "").trim()
            .replace("&lt;", "<").replace("&gt;", ">").replace("&#34;", "\"")
            .replace("&quot;", "\"").replace("&#39;", "'").replace("&nbsp;", " ").replace("&amp;", "&")
        if (end > start && text.isNotBlank()) VideoCue(start, end, text) else null
    }.sortedBy { it.start }
}

internal fun List<VideoCue>.captionAt(ms: Int): String =
    asSequence().takeWhile { it.start <= ms }.filter { it.end > ms }.joinToString("\n") { it.text }

@Stable
internal class VideoCaptions(private val prefs: android.content.SharedPreferences) {
    var enabled by mutableStateOf(prefs.getBoolean("show", true))
        private set
    var status by mutableStateOf("")
    var cues by mutableStateOf(emptyList<VideoCue>())
    var retry by mutableStateOf(false)
    var revision by mutableIntStateOf(0)
    var retryRequested by mutableStateOf(false)
    fun restore() { enabled = prefs.getBoolean("show", true) }
    fun toggle(value: Boolean) {
        enabled = value
        prefs.edit().putBoolean("show", value).apply()
    }
}

@Composable internal fun rememberVideoCaptions(api: SocialnetApi, id: String, active: Boolean): VideoCaptions {
    val context = LocalContext.current
    val state = remember(api, id) { VideoCaptions(context.getSharedPreferences("video-captions", 0)) }
    LaunchedEffect(api, id, active, state.revision) {
        if (!active || id.isBlank()) return@LaunchedEffect
        state.restore()
        val path = "/videos/" + android.net.Uri.encode(id)
        try {
            if (state.retryRequested) {
                state.retryRequested = false
                state.retry = false
                state.status = "queued"
                api.request("$path/captions/retry", JSONObject(), allowOffline = false)
            }
            do {
                val reply = api.request("$path/experience", allowOffline = false)
                state.cues = videoCues(reply.optString("captions"))
                state.status = reply.optString("caption_status")
                state.retry = reply.optBoolean("caption_retry") && reply.optBoolean("can_edit")
                if (state.status !in setOf("queued", "processing")) break
                delay(8_000)
            } while (true)
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { state.status = "unavailable" }
    }
    return state
}

@Composable internal fun CaptionOverlay(state: VideoCaptions, position: Int, modifier: Modifier, compact: Boolean = false) {
    if (!state.enabled) return
    val caption = state.cues.captionAt(position)
    if (caption.isNotBlank()) Text(caption, modifier.background(Color.Black.copy(alpha = .74f), RoundedCornerShape(6.dp))
        .padding(horizontal = 8.dp, vertical = 3.dp), color = Color.White, textAlign = TextAlign.Center,
        maxLines = if (compact) 2 else 4,
        style = if (compact) MaterialTheme.typography.labelSmall else MaterialTheme.typography.bodyLarge)
}

@Composable internal fun CaptionSettings(state: VideoCaptions) {
    Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
        Text("Субтитры", Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
        Switch(state.enabled, state::toggle, enabled = state.cues.isNotEmpty())
    }
    Text(when (state.status) {
        "queued" -> "Субтитры в очереди"
        "processing" -> "Распознаём речь…"
        "no_speech" -> "Речь не обнаружена"
        "failed" -> "Не удалось распознать речь"
        "unavailable" -> "Не удалось загрузить субтитры"
        "ready" -> "Автоматические субтитры могут содержать ошибки."
        else -> if (state.cues.isEmpty()) "Субтитров пока нет" else "Субтитры автора"
    }, style = MaterialTheme.typography.bodySmall)
    if (state.retry || state.status == "unavailable") TextButton(onClick = {
        state.retryRequested = state.retry
        state.revision++
    }) { Text(if (state.retry) "Повторить распознавание за счёт квоты ИИ" else "Загрузить снова") }
}
