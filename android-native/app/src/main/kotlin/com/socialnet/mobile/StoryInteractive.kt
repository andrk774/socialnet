package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import kotlinx.coroutines.*
import org.json.JSONArray
import org.json.JSONObject

internal fun storyFields(caption: String, options: List<String>?, music: DraftMedia?, video: Boolean): JSONObject {
    require(caption.postLength() <= 200) { "Сократите текст до 200 символов" }
    val fields = JSONObject().put("caption", caption.trim())
    if (options != null) {
        val choices = options.map(String::trim)
        require(caption.isNotBlank()) { "Введите вопрос опроса" }
        require(choices.size in 2..5 && choices.all { it.postLength() in 1..60 }) {
            "Укажите от 2 до 5 вариантов ответа длиной до 60 символов"
        }
        require(choices.distinctBy { it.lowercase() }.size == choices.size) { "Варианты ответа должны отличаться" }
        fields.put("options", JSONArray(choices))
    }
    if (!video && music != null) fields.put("music_id", music.id)
    return fields
}

@Composable
internal fun StoryPollEditor(options: List<String>?, enabled: Boolean, change: (List<String>?) -> Unit) {
    if (options == null) {
        OutlinedButton(enabled = enabled, onClick = { change(listOf("", "")) }) {
            Icon(Icons.Default.Poll, null)
            Spacer(Modifier.width(8.dp))
            Text("Добавить опрос")
        }
        return
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Варианты ответа", style = MaterialTheme.typography.titleMedium)
        Text("От двух до пяти разных ответов. В истории видны только итоги.",
            style = MaterialTheme.typography.bodySmall, color = Color.LightGray)
        options.forEachIndexed { index, value ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                SocialTextField(value, { answer ->
                    if (answer.postLength() <= 60) change(options.toMutableList().apply { set(index, answer) })
                }, Modifier.weight(1f), enabled = enabled, singleLine = true,
                    label = { Text("Вариант ${index + 1}") })
                if (options.size > 2) IconButton(enabled = enabled,
                    onClick = { change(options.filterIndexed { i, _ -> i != index }) }) {
                    Icon(Icons.Default.Close, "Убрать вариант ${index + 1}")
                }
            }
        }
        if (options.size < 5) TextButton(enabled = enabled, onClick = { change(options + "") }) {
            Icon(Icons.Default.Add, null)
            Text("Ещё вариант")
        }
        TextButton(enabled = enabled, onClick = { change(null) }) { Text("Убрать опрос") }
    }
}

@Composable
internal fun StoryTrackPicker(api: SocialnetApi, music: DraftMedia?, enabled: Boolean, choose: (DraftMedia?) -> Unit) {
    var picking by remember { mutableStateOf(false) }
    Row(verticalAlignment = Alignment.CenterVertically) {
        OutlinedButton(enabled = enabled, onClick = { picking = true }, modifier = Modifier.weight(1f)) {
            Icon(Icons.Default.MusicNote, null)
            Spacer(Modifier.width(8.dp))
            Text(music?.title ?: "Добавить музыку к фото", maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        if (music != null) IconButton(enabled = enabled, onClick = { choose(null) }) {
            Icon(Icons.Default.Close, "Убрать музыку")
        }
    }
    if (picking) PostMediaPicker(api, video = false, owner = 0, selected = listOfNotNull(music),
        choose = { choose(it); picking = false }, close = { picking = false })
}

internal data class StoryBallot(val choice: Int, val counts: List<Long>) {
    fun canVote(own: Boolean, answer: Int) = !own && answer in 1..counts.size && answer != choice
}

internal fun storyBallot(data: JSONObject, size: Int): StoryBallot {
    val counts = data.optJSONArray("tallies")
    return StoryBallot(data.optInt("choice").takeIf { it in 1..size } ?: 0,
        List(size) { (counts?.optLong(it) ?: 0L).coerceAtLeast(0L) })
}

// The story endpoint provides a first-party MP3 path, never an arbitrary player URL.
internal fun storyTrackPath(track: JSONObject): String? {
    val id = track.optString("id")
    if (!id.matches(Regex("[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}"))) return null
    return track.optString("url").takeIf { it == "/audio/$id.mp3" }
}

@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
@Composable
private fun StoryTrack(api: SocialnetApi, track: JSONObject, foreground: Boolean, paused: Boolean, pause: () -> Unit) {
    val context = LocalContext.current
    val path = remember(track) { storyTrackPath(track) }
    var requested by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(false) }
    var position by remember { mutableLongStateOf(0L) }
    // No media request, authorization header or player until a deliberate tap.
    LaunchedEffect(requested, foreground, paused, path, api) {
        if (!foreground || !paused) requested = false
        if (!requested || path == null) return@LaunchedEffect
        loading = true
        var player: ExoPlayer? = null
        var ended = false
        try {
            val headers = api.mediaHeaders(path)
            ensureActive()
            val source = OkHttpDataSource.Factory(api.networkClient()).setDefaultRequestProperties(headers)
            val engine = ExoPlayer.Builder(context).setMediaSourceFactory(DefaultMediaSourceFactory(source))
                .setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA)
                    .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true)
                .setHandleAudioBecomingNoisy(true).build()
            player = engine
            engine.addListener(object : Player.Listener {
                override fun onPlaybackStateChanged(state: Int) {
                    loading = state == Player.STATE_BUFFERING
                    if (state == Player.STATE_ENDED) { ended = true; requested = false }
                }
                override fun onPlayerError(error: PlaybackException) { failed = true; requested = false }
                override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
                    if (!playWhenReady) requested = false
                }
            })
            MusicSession.get(context).pause()
            engine.setMediaItem(MediaItem.fromUri(BuildConfig.SERVER_URL.trimEnd('/') + path), position)
            engine.prepare()
            engine.play()
            awaitCancellation()
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { failed = true; requested = false }
        finally {
            player?.let {
                position = if (ended || failed) 0L else it.currentPosition.coerceAtLeast(0L)
                it.release()
            }
            loading = false
        }
    }
    Row(verticalAlignment = Alignment.CenterVertically) {
        IconButton(enabled = path != null && foreground, onClick = {
            failed = false
            if (!requested) pause()
            requested = !requested
        }) {
            Icon(if (requested) Icons.Default.Pause else Icons.Default.PlayArrow,
                if (requested) "Приостановить музыку" else "Включить музыку")
        }
        Text(listOf(track.optString("artist"), track.optString("title")).filter(String::isNotBlank)
            .joinToString(" — ").ifBlank { "Музыка" }, Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis)
        if (loading) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
    }
    if (failed || path == null) Text("Трек недоступен", color = MaterialTheme.colorScheme.error)
}

@Composable
internal fun StoryInteraction(api: SocialnetApi, story: JSONObject, track: JSONObject?, foreground: Boolean,
                              paused: Boolean, pause: () -> Unit, current: StoryBallot?, saved: (StoryBallot) -> Unit) {
    val raw = story.optJSONArray("options")
    val options = remember(story) {
        if (raw != null && raw.length() in 2..5) List(raw.length()) { raw.optString(it) } else emptyList()
    }
    val ballot = current ?: storyBallot(story, options.size)
    // The API sends views_count only to the author, including when the count is zero.
    val own = !story.isNull("views_count")
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    fun vote(answer: Int) {
        if (busy || !ballot.canVote(own, answer)) return
        pause()
        busy = true
        error = ""
        scope.launch {
            try {
                val result = api.update("/stories/${story.getLong("id")}/vote", JSONObject().put("choice", answer))
                val updated = storyBallot(result, options.size)
                check(updated.choice == answer && result.optJSONArray("tallies")?.length() == options.size)
                saved(updated)
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) {
                error = if (e is ApiFailure && e.status == 404) "Опрос уже недоступен" else mobileOperationError(e)
            } finally { busy = false }
        }
    }
    Surface(color = Color(0xE6151D2B), contentColor = Color.White, shape = RoundedCornerShape(22.dp)) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)) {
            if (track != null) StoryTrack(api, track, foreground, paused, pause)
            story.optString("caption").takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.titleMedium) }
            if (options.isNotEmpty()) {
                options.forEachIndexed { index, option ->
                    val answer = index + 1
                    val chosen = ballot.choice == answer
                    Surface(onClick = { vote(answer) }, enabled = !busy && foreground && ballot.canVote(own, answer),
                        color = if (chosen) Color(0xFF27558A) else Color.White.copy(alpha = .10f), contentColor = Color.White,
                        shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth().semantics { selected = chosen }) {
                        Row(Modifier.heightIn(min = 48.dp).padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (chosen) Icon(Icons.Default.Check, "Ваш выбор", Modifier.size(18.dp))
                            Text(option, Modifier.weight(1f))
                            Text(ballot.counts[index].toString())
                        }
                    }
                }
                if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
                Text("Голосов · ${ballot.counts.sum()}" + when {
                    own -> " · Ваш опрос"
                    ballot.choice > 0 -> " · Выбор можно изменить"
                    else -> ""
                }, style = MaterialTheme.typography.bodySmall, color = Color.LightGray)
            }
        }
    }
}
