package com.socialnet.mobile

import android.os.SystemClock
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs

private const val listenPath = "/music/listen"

private data class ListenSnapshot(
    val ids: List<String>, val index: Int, val ms: Long, val playing: Boolean
) {
    fun body(sharing: Boolean, revision: String?, status: Boolean = false) = JSONObject()
        .apply { if (status) put("profile_status", true) }
        .put("ids", JSONArray(ids)).put("index", index).put("position_ms", ms)
        .put("playing", playing).put("sharing", sharing).put("revision", revision)
}

private fun MusicSession.listenSnapshot(): ListenSnapshot? {
    if (current == null) return null
    val start = maxOf(0, index - 50)
    val ids = queue.subList(start, minOf(start + 200, queue.size)).map { it.getString("id") }
    return ListenSnapshot(ids, index - start, if (loading) elapsed.toLong() else positionMs, playing && !loading)
}

private sealed interface ListenMode {
    val owner: Long
    class Source(override val owner: Long, var revision: String, val sharing: Boolean,
                 var last: ListenSnapshot, var status: Boolean = false, var saved: Long = SystemClock.elapsedRealtime()) : ListenMode
    class Guest(override val owner: Long, val friend: Long, val name: String, var expected: JSONObject) : ListenMode
}

// Only the playback service synchronizes. Opt-ins are deliberately not persisted.
private object Listening {
    var mode by mutableStateOf<ListenMode?>(null)
    var notice by mutableStateOf("")
    val lock = Mutex()
    fun reset(text: String = "") {
        mode = null
        notice = text
    }
}

private fun listenMessage(e: Exception) = when ((e as? ApiFailure)?.status) {
    403 -> "Откройте друзьям профиль и статус онлайн в настройках приватности."
    404 -> "Трек или сеанс больше недоступен."
    409 -> "Синхронизация перешла на другое устройство или была выключена."
    else -> "Не удалось синхронизировать музыку. Проверьте соединение."
}

private fun MusicSession.listenStart(tracks: List<JSONObject>, selected: Int, ms: Int, play: Boolean, label: String) {
    changeShuffle(false)
    setRepeatMode(androidx.media3.common.Player.REPEAT_MODE_OFF)
    start(tracks, selected, source = label, resumeMs = ms, autoplay = play)
}

private fun MusicSession.followFriend(value: JSONObject, first: Boolean) {
    val track = value.getJSONObject("track")
    val play = value.getBoolean("playing")
    val ms = value.getInt("position_ms")
    if (first || current?.optString("id") != track.getString("id")) {
        listenStart(listOf(track), 0, ms, play, "Слушаем вместе")
    } else if (!loading) {
        if (abs(positionMs - ms) > (if (play) 1250L else 200L)) seek(ms)
        if (!play && playRequested) pause()
        if (play && !playRequested) resume()
    }
}

private suspend fun syncSource(api: SocialnetApi, s: MusicSession, mode: ListenMode.Source) {
    val value = s.listenSnapshot() ?: return Listening.reset()
    val age = SystemClock.elapsedRealtime() - mode.saved
    val expected = mode.last.ms + if (mode.last.playing) age else 0L
    if (mode.last.ids == value.ids && mode.last.index == value.index &&
        mode.last.playing == value.playing && abs(expected - value.ms) < 1250L &&
        (age < 6000L || (!mode.sharing && !value.playing))) return
    val start = SystemClock.elapsedRealtime()
    val response = api.update(listenPath, value.body(mode.sharing, mode.revision, mode.status))
    mode.revision = response.getString("revision")
    mode.last = value
    mode.saved = start
}

private suspend fun syncGuest(api: SocialnetApi, s: MusicSession, mode: ListenMode.Guest) {
    val value = api.request("$listenPath/${mode.friend}", allowOffline = false)
    if (Listening.mode !== mode || s.offline?.owner != mode.owner) return
    // Respect a local pause or track change. Never resume after an audio focus loss.
    if (s.current?.optString("id") != mode.expected.getJSONObject("track").getString("id") ||
        (mode.expected.getBoolean("playing") && !s.playRequested && !s.loading &&
            (s.duration <= 0 || s.positionMs + 500 < s.duration))) {
        Listening.reset("Совместное прослушивание остановлено.")
        return
    }
    s.followFriend(value, false)
    mode.expected = value
}

internal fun endListening() = Listening.reset()

// Session identity and owner are checked again after each network suspension.
// A screen rotation, profile activity or task switch must not create another poller.
internal suspend fun observeListening(sync: MobileSync, s: MusicSession) {
    snapshotFlow { Listening.mode }.collectLatest { mode ->
        if (mode == null) return@collectLatest
        val api = sync.api
        fun current() = Listening.mode === mode && mode.owner == s.offline?.owner && sync.api === api
        try {
            while (currentCoroutineContext().isActive && current()) {
                delay(if (mode is ListenMode.Guest) 2500L else 1000L)
                Listening.lock.withLock {
                    if (!current()) return@withLock
                    when (mode) {
                        is ListenMode.Source -> syncSource(api, s, mode)
                        is ListenMode.Guest -> syncGuest(api, s, mode)
                    }
                }
            }
            if (Listening.mode === mode) Listening.reset()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (current()) {
                if (mode is ListenMode.Guest || (e is ApiFailure && e.status == 409)) s.pause()
                Listening.reset(listenMessage(e))
            }
        }
    }
}

@Composable
internal fun ListenControls(api: SocialnetApi, s: MusicSession, profile: Boolean = false) {
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val owner = s.offline?.owner
    val scope = rememberCoroutineScope()
    var open by remember(owner) { mutableStateOf(false) }
    var busy by remember(owner) { mutableStateOf(false) }
    var overview by remember(owner) { mutableStateOf<JSONObject?>(null) }
    var confirm by remember(owner) { mutableStateOf(false) }
    var showStatus by remember(owner) { mutableStateOf(false) }
    val mode = Listening.mode
    val label = when (mode) {
        is ListenMode.Guest -> "Слушаем вместе · ${mode.name}"
        is ListenMode.Source -> when {
            mode.status && mode.sharing -> "В эфире · Статус в профиле"
            mode.status -> "Музыка в профиле"
            mode.sharing -> "В эфире для друзей"
            else -> "Синхронизация включена"
        }
        null -> if (profile) "Музыкальный статус" else "Слушать вместе · Мои устройства"
    }

    fun action(close: Boolean = true, block: suspend (Long) -> Unit) {
        if (busy || owner == null) return
        busy = true
        Listening.notice = ""
        scope.launch {
            try {
                Listening.lock.withLock {
                    if (owner != s.offline?.owner || mode !== Listening.mode) return@withLock
                    block(owner)
                    if (close) open = false
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Listening.reset(listenMessage(e))
            } finally {
                busy = false
            }
        }
    }
    fun refresh() = action(close = false) {
        overview = api.request(listenPath, allowOffline = false)
    }
    fun ready(id: Long) = owner == id && s.offline?.owner == id &&
        lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)
    fun publish(sharing: Boolean) = action { id ->
        val value = requireNotNull(s.listenSnapshot())
        val response = api.update(listenPath, value.body(sharing, null, showStatus))
        if (ready(id) && s.current != null) {
            s.preparePlayback()
            Listening.mode = ListenMode.Source(id, response.getString("revision"), sharing, value, showStatus)
        }
    }
    fun transfer() = action { id ->
        val saved = api.request(listenPath, allowOffline = false).getJSONObject("state")
        val tracks = saved.objectItems("tracks")
        val value = ListenSnapshot(tracks.map { it.getString("id") }, saved.getInt("index"),
            saved.getLong("position_ms"), saved.getBoolean("playing"))
        if (!ready(id)) return@action
        val response = api.update(listenPath, value.body(false, saved.getString("revision")))
        if (ready(id)) {
            s.listenStart(tracks, value.index, value.ms.toInt(), value.playing, "Мои устройства")
            Listening.mode = ListenMode.Source(id, response.getString("revision"), false, value)
        }
    }
    fun join(friend: JSONObject) = action { id ->
        val host = friend.getLong("id")
        val value = api.request("$listenPath/$host", allowOffline = false)
        if (ready(id)) {
            s.followFriend(value, true)
            Listening.mode = ListenMode.Guest(id, host, friend.getString("name"), value)
        }
    }
    fun stop() = action {
        when (mode) {
            is ListenMode.Guest -> s.pause()
            is ListenMode.Source -> s.listenSnapshot()?.let { v ->
                api.update(listenPath, v.copy(playing = false).body(false, mode.revision))
            }
            null -> Unit
        }
        Listening.reset("Синхронизация выключена.")
    }
    Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp)) {
        TextButton(enabled = !busy && owner != null, onClick = {
            overview = null
            showStatus = false
            confirm = false
            open = true
            if (mode == null) refresh()
        }) { Text(label, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        if (!open && Listening.notice.isNotBlank()) Text(Listening.notice, style = MaterialTheme.typography.bodySmall)
    }
    if (!open) return
    AlertDialog(
        onDismissRequest = { if (!busy) open = false },
        title = { Text("Музыка вместе") },
        confirmButton = { TextButton(enabled = !busy, onClick = { open = false }) { Text("Закрыть") } },
        text = {
            Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                if (Listening.notice.isNotBlank()) Text(Listening.notice)
                if (mode != null) {
                    Text(label, style = MaterialTheme.typography.titleMedium)
                    Text(when {
                        mode is ListenMode.Guest -> "Ведущий выбирает треки. Пауза отключит вас от сеанса."
                        mode is ListenMode.Source && mode.sharing -> "Друзья видят текущий трек и могут слушать одновременно с вами."
                        else -> "Очередь и позиция сохраняются только для вас."
                    })
                    if (mode is ListenMode.Source) {
                        StatusConsent(mode.status, !busy) { show ->
                            action(close = false) { id ->
                                val value = requireNotNull(s.listenSnapshot())
                                val reply = api.update(listenPath, value.body(mode.sharing, mode.revision, show))
                                if (s.offline?.owner == id && Listening.mode === mode)
                                    Listening.mode = ListenMode.Source(id, reply.getString("revision"), mode.sharing, value, show)
                            }
                        }
                    }
                    if (mode is ListenMode.Guest) ListenVote(api, mode.friend, s.current?.optString("id"))
                    OutlinedButton(enabled = !busy, onClick = { stop() }) {
                        Text(if (mode is ListenMode.Guest) "Выйти из сеанса" else "Отключить синхронизацию")
                    }
                } else {
                    StatusConsent(showStatus, !busy && s.current != null) { showStatus = it }
                    Text("Мои устройства", style = MaterialTheme.typography.titleMedium)
                    Text("Сохраняйте позицию и до 200 треков, в том числе в фоне. На другом устройстве нажмите «Продолжить здесь».")
                    val saved = overview?.optJSONObject("state")
                    if (saved != null) {
                        val t = saved.objectItems("tracks").getOrNull(saved.optInt("index"))
                        if (t != null) Text(t.optString("artist") + " — " + t.optString("title") + " · " + time(saved.optInt("position_ms")))
                        Button(enabled = !busy, onClick = { transfer() }) { Text("Продолжить здесь") }
                        TextButton(enabled = !busy, onClick = {
                            if (!confirm) confirm = true
                            else action { api.update(listenPath, JSONObject(), "DELETE"); Listening.reset("Сохранённая очередь удалена.") }
                        }) { Text(if (confirm) "Удалить со всех устройств?" else "Удалить сохранение") }
                    }
                    OutlinedButton(enabled = !busy && s.current != null, onClick = { publish(false) }) { Text(if (showStatus) "Показывать статус и сохранять очередь" else "Сохранять с телефона") }
                    HorizontalDivider()
                    Text("Слушать вместе", style = MaterialTheme.typography.titleMedium)
                    Text("Друзья увидят текущий трек и смогут подключиться. Очередь останется личной. Сеанс продолжится в фоне, пока работает плеер.")
                    OutlinedButton(enabled = !busy && s.current != null, onClick = { publish(true) }) { Text(if (showStatus) "Включить сеанс и статус" else "Включить для друзей") }
                    if (s.current == null) Text("Сначала выберите трек в плеере.")
                    val friends = overview?.objectItems("friends")
                    if (friends?.isEmpty() == true) Text("Сейчас никто из друзей не ведёт сеанс.")
                    friends?.forEach { f ->
                        OutlinedButton(enabled = !busy, onClick = { join(f) }) { Text("Слушать с другом · " + f.optString("name")) }
                    }
                    TextButton(enabled = !busy, onClick = { refresh() }) { Text("Обновить") }
                }
            }
        }
    )
}

@Composable
private fun ListenVote(api: SocialnetApi, host: Long, current: String?) {
    val scope = rememberCoroutineScope()
    val path = "$listenPath/$host/votes"
    var poll by remember(host, current) { mutableStateOf<JSONObject?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    suspend fun reload() {
        poll = try {
            api.request(path, allowOffline = false).takeIf { it.optString("track_id") == current }
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { null }
    }
    LaunchedEffect(host, current) { reload() }
    poll?.let { data ->
        Text("Голосование за следующий трек", style = MaterialTheme.typography.titleMedium)
        data.objectItems("options").forEach { item ->
            OutlinedButton(enabled = !busy, onClick = {
                busy = true
                error = ""
                scope.launch {
                    try {
                        api.update(path, JSONObject().put("round", data.getString("round"))
                            .put("track_id", item.getString("id")))
                        reload()
                    } catch (e: CancellationException) { throw e }
                    catch (e: Exception) { error = mobileOperationError(e) }
                    finally { busy = false }
                }
            }) {
                Text((if (item.optBoolean("mine")) "✓ " else "") + item.optString("artist") +
                    " — " + item.optString("title") + " · " + item.optInt("votes"))
            }
        }
        if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
    }
}

@Composable
private fun StatusConsent(show: Boolean, enabled: Boolean, change: (Boolean) -> Unit) {
    Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
        Text("Текущий трек в профиле", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
        Switch(checked = show, onCheckedChange = change, enabled = enabled)
    }
    Text("При воспроизведении название и исполнителя увидят все, кому видны и профиль, и статус онлайн. Отключается при закрытии плеера.",
        style = MaterialTheme.typography.bodySmall)
}
