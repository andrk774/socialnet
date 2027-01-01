package com.socialnet.mobile

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.takeWhile
import org.json.JSONObject

internal fun spokenResume(seconds: Int, duration: Int): Int {
    if (seconds <= 0 || duration <= seconds || seconds > Int.MAX_VALUE / 1000) return 0
    return seconds * 1000
}

private fun spokenTime(seconds: Int) = "${seconds / 60}:${(seconds % 60).toString().padStart(2, '0')}"

// Progress follows the native audio service when the user leaves this screen.
// The flow ends on queue changes and account switches. Only one track is observed at a time.
private object SpokenPlayback {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var reporter: Job? = null
    private var source by mutableStateOf<JSONObject?>(null)
    private var episode by mutableLongStateOf(0)
    var warning by mutableStateOf("")
        private set

    fun selected(music: MusicSession, id: Long) = episode == id && source != null && music.current === source

    fun play(api: SocialnetApi, music: MusicSession, row: JSONObject, track: JSONObject, title: String) {
        val id = row.getLong("id")
        require(id > 0L && track.getString("id") == row.getString("track_id"))
        api.mediaPath(track.getString("url"))
        val start = spokenResume(row.optInt("seconds"), row.optInt("duration_sec"))
        reporter?.cancel()
        warning = ""
        episode = id
        source = track
        music.start(listOf(track), 0, source = title, resumeMs = start)
        reporter = scope.launch {
            var last = start / 1000
            var heard = last
            var played = false
            suspend fun commit() {
                if (!played || heard == last || MobileSync.get(api.app).api !== api || !api.hasSession()) return
                try {
                    api.update("/spoken/episodes/$id/progress", JSONObject().put("seconds", heard), "PUT")
                    warning = ""
                    last = heard
                } catch (e: CancellationException) { throw e }
                catch (_: Exception) { warning = "Не удалось сохранить позицию прослушивания." }
            }
            try {
                snapshotFlow { Triple(music.current === track, music.playing, music.elapsed / 1000) }
                    .conflate().takeWhile { it.first && MobileSync.get(api.app).api === api }
                    .collect { (_, playing, seconds) ->
                        if (playing) played = true
                        heard = seconds.coerceAtLeast(0)
                        if (!playing || kotlin.math.abs(heard - last) >= 10) commit()
                    }
                commit()
            } finally {
                if (source === track) { source = null; episode = 0; warning = "" }
            }
        }
    }
}

@Composable
internal fun NativeSpoken(api: SocialnetApi, onBack: () -> Unit) {
    var query by remember { mutableStateOf("") }
    var kind by remember { mutableStateOf("") }
    var subscribed by remember { mutableStateOf(false) }
    var selected by remember { mutableStateOf<Long?>(null) }
    var creator by remember { mutableStateOf<JSONObject?>(null) }
    var owner by remember { mutableLongStateOf(0) }
    var data by remember(query, kind, subscribed, selected) { mutableStateOf<JSONObject?>(null) }
    var loading by remember { mutableStateOf(false) }
    val actions = rememberDiscoveryActions(api)
    val busy = loading || actions.busy
    val series = selected
    LaunchedEffect(api, actions.revision, query, kind, subscribed, series) {
        loading = true
        actions.error = ""
        try {
            if (query.isNotEmpty()) delay(300)
            if (owner == 0L) owner = api.fresh("/users/me").getLong("id")
            data = api.fresh(if (series != null) "/spoken/$series"
                else "/spoken?kind=$kind&q=${Uri.encode(query.trim())}&subscribed=$subscribed")
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { actions.error = discoveryFailure(e) }
        finally { loading = false }
    }
    fun close() { if (selected != null) selected = null else onBack() }
    BackHandler(enabled = selected != null) { close() }
    DiscoveryFrame(if (series == null) "Подкасты и книги" else "Эпизоды", ::close, { actions.reload() }, busy) {
        if (actions.error.isNotBlank()) Text(actions.error, color = MaterialTheme.colorScheme.error)
        val result = data
        if (series != null) {
            if (result != null) key(series) { EpisodeList(api, owner, result) { actions.reload() } }
        } else {
            DiscoveryChips(listOf("" to "Всё", "podcast" to "Подкасты", "audiobook" to "Аудиокниги"), kind) { kind = it }
            DiscoveryField("Название или тема", query, 100) { query = it }
            val rows = result?.objectItems().orEmpty()
            LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)) {
                item {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        FilterChip(subscribed, { subscribed = !subscribed }, label = { Text("Мои подписки") })
                        TextButton({ creator = JSONObject() }, enabled = !busy) { Text("Создать серию") }
                    }
                    if (!busy && rows.isEmpty()) Text("Серий пока нет. Измените фильтры или создайте свою.")
                }
                items(rows, key = { it.getLong("id") }) { row ->
                    val id = row.getLong("id")
                    val following = row.optBoolean("subscribed")
                    val published = row.optBoolean("published")
                    val book = row.optString("kind") == "audiobook"
                    ElevatedCard(Modifier.fillMaxWidth()) {
                        Surface(Modifier.fillMaxWidth(), color = if (book) MaterialTheme.colorScheme.tertiaryContainer
                            else MaterialTheme.colorScheme.primaryContainer) {
                            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text((if (book) "Аудиокнига" else "Подкаст") + " · ${row.optString("category")}")
                                Text(row.getString("title"), style = MaterialTheme.typography.headlineSmall)
                                Text("${row.optString("author")} · эпизодов ${row.optInt("episodes")}" + if (published) "" else " · скрыто")
                            }
                        }
                        Column(Modifier.padding(16.dp)) {
                            if (row.optString("description").isNotEmpty()) Text(row.optString("description"))
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button({ selected = id }) { Text("Эпизоды") }
                                if (published || following) TextButton({
                                    actions.run { api.request("/spoken/$id/subscribe", JSONObject().put("enabled", !following)) }
                                }, enabled = !busy) { Text(if (following) "Отписаться" else "Подписаться") }
                            }
                            if (row.getLong("owner_id") == owner) TextButton({ creator = row }, enabled = !busy) {
                                Text("Изменить серию и видимость")
                            }
                        }
                    }
                }
            }
        }
    }
    creator?.let { row ->
        SpokenEditor(api, row, { creator = null }) { id ->
            creator = null
            if (!row.has("id")) selected = id
            actions.reload()
        }
    }
}

@Composable
private fun SpokenEditor(api: SocialnetApi, row: JSONObject, close: () -> Unit, saved: (Long) -> Unit) {
    val id = row.optLong("id")
    var title by remember { mutableStateOf(row.optString("title")) }
    var category by remember { mutableStateOf(row.optString("category", "Технологии")) }
    var description by remember { mutableStateOf(row.optString("description")) }
    var kind by remember { mutableStateOf(row.optString("kind", "podcast")) }
    var published by remember { mutableStateOf(row.optBoolean("published", true)) }
    DiscoveryDialog(if (id > 0) "Изменить серию" else "Новая серия", "Сохранить",
        title.isNotBlank() && category.isNotBlank(), close, {
            val body = JSONObject().put("title", title.trim()).put("description", description.trim()).put("category", category.trim())
                .put("kind", kind).put("published", published)
            if (id > 0) { api.update("/spoken/$id", body, "PUT"); saved(id) }
            else saved(api.request("/spoken", body).getLong("id"))
        }) { busy ->
        DiscoveryField("Название", title, 160, enabled = !busy) { title = it }
        DiscoveryChips(listOf("podcast" to "Подкаст", "audiobook" to "Аудиокнига"), kind, !busy) { kind = it }
        DiscoveryField("Тема", category, 60, enabled = !busy) { category = it }
        DiscoveryField("Описание", description, 2000, enabled = !busy) { description = it }
        DiscoveryToggle("Опубликовать в каталоге", published, !busy) { published = it }
    }
}

@Composable
private fun EpisodeList(api: SocialnetApi, owner: Long, series: JSONObject, reload: () -> Unit) {
    val context = LocalContext.current
    val music = MusicSession.get(context)
    val rows = series.objectItems("episodes")
    val scope = rememberCoroutineScope()
    var adding by remember { mutableStateOf(false) }
    var pending by remember { mutableStateOf<Long?>(null) }
    var error by remember { mutableStateOf("") }
    val title = series.getString("title")
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            Text(title, style = MaterialTheme.typography.headlineSmall)
            if (series.getLong("owner_id") == owner) Button({ adding = true }) { Text("Добавить эпизод") }
            if (rows.isEmpty()) Text("Эпизодов пока нет")
            if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
        }
        items(rows, key = { it.getLong("id") }) { row ->
            val id = row.getLong("id")
            val active = SpokenPlayback.selected(music, id)
            val seconds = if (active) music.elapsed / 1000 else row.optInt("seconds")
            val duration = row.optInt("duration_sec")
            ElevatedCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(14.dp)) {
                    Text("${row.optInt("position")}. ${row.getString("title")}", style = MaterialTheme.typography.titleMedium)
                    Text("${spokenTime(seconds)} / ${spokenTime(duration)}")
                    if (active && music.duration > 0) {
                        var seeking by remember { mutableStateOf<Float?>(null) }
                        Slider(value = seeking ?: (music.elapsed.toFloat() / music.duration).coerceIn(0f, 1f),
                            onValueChange = { seeking = it }, onValueChangeFinished = {
                                seeking?.let { music.seek((it * music.duration).toInt()) }
                                seeking = null
                            })
                    }
                    TextButton({
                        if (active) {
                            if (music.error.isNotBlank()) music.retry() else music.toggle()
                        } else if (pending == null) {
                            pending = id
                            error = ""
                            scope.launch {
                                try {
                                    val trackId = requireNotNull(paymentId(row.getString("track_id")))
                                    val track = api.fresh("/tracks/$trackId")
                                    if (MobileSync.get(context).api === api) SpokenPlayback.play(api, music, row, track, title)
                                } catch (e: CancellationException) { throw e }
                                catch (_: Exception) { error = "Не удалось воспроизвести эпизод." }
                                finally { pending = null }
                            }
                        }
                    }, enabled = pending == null && (!active || !music.loading)) {
                        Text(when {
                            pending == id || active && music.loading -> "Загрузка…"
                            active && music.error.isNotBlank() -> "Повторить"
                            active && music.playing -> "Пауза"
                            seconds in 1 until duration -> "Продолжить"
                            else -> "Слушать"
                        })
                    }
                    if (active && music.error.isNotBlank()) Text(music.error, color = MaterialTheme.colorScheme.error)
                    if (active && SpokenPlayback.warning.isNotBlank()) Text(SpokenPlayback.warning)
                }
            }
        }
    }
    if (adding) EpisodeEditor(api, series.getLong("id"), rows, { adding = false }) { adding = false; reload() }
}

@Composable
private fun EpisodeEditor(api: SocialnetApi, series: Long, rows: List<JSONObject>, close: () -> Unit, saved: () -> Unit) {
    val context = LocalContext.current
    var uploads by remember { mutableStateOf<List<JSONObject>?>(null) }
    var error by remember { mutableStateOf("") }
    var title by remember { mutableStateOf("") }
    var track by remember { mutableStateOf("") }
    var position by remember { mutableStateOf(((rows.maxOfOrNull { it.optInt("position") } ?: 0) + 1).toString()) }
    var list by remember { mutableStateOf(false) }
    val number = position.toIntOrNull()?.takeIf { it in 1..10000 && rows.none { row -> row.optInt("position") == it } }
    LaunchedEffect(api, series) {
        try {
            val used = rows.map { it.optString("track_id") }.toSet()
            uploads = api.fresh("/spoken/uploads").objectItems().filter {
                it.optString("id") !in used && it.optInt("duration_sec") in 1..1200
            }
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = discoveryFailure(e) }
    }
    DiscoveryDialog("Новый эпизод", "Добавить", track.isNotEmpty() && title.isNotBlank() && number != null, close, {
        api.request("/spoken/$series/episodes", JSONObject().put("track_id", track).put("title", title.trim()).put("position", number))
        saved()
    }) { busy ->
        Text("Выберите свою запись длительностью до 20 минут.")
        if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
        else if (uploads == null) LinearProgressIndicator(Modifier.fillMaxWidth())
        else if (uploads.orEmpty().isEmpty()) Text("Нет подходящих записей.")
        TextButton({ close(); openSection(context, "music") }, enabled = !busy) { Text("Открыть музыку") }
        Box {
            OutlinedButton({ list = true }, enabled = !busy && uploads.orEmpty().isNotEmpty()) {
                Text(uploads?.firstOrNull { it.optString("id") == track }?.optString("title") ?: "Выбрать запись")
            }
            DropdownMenu(list, { list = false }) {
                uploads.orEmpty().forEach { row ->
                    DropdownMenuItem(text = { Text("${row.optString("title")} · ${spokenTime(row.optInt("duration_sec"))}") }, onClick = {
                        track = row.getString("id")
                        if (title.isEmpty()) title = row.getString("title").withinLimit(200)
                        list = false
                    })
                }
            }
        }
        DiscoveryField("Название", title, 200, enabled = !busy) { title = it }
        DiscoveryField("Номер эпизода", position, 5, numeric = true, enabled = !busy) { position = it }
        if (number == null) Text("Выберите свободный номер от 1 до 10 000.")
    }
}
