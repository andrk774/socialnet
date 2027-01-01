package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Search
import androidx.compose.ui.platform.LocalContext
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.roundToInt

internal enum class TopicLevel(val label: String, val field: String?) {
    HIDE("Скрыть", "hidden_topics"), LESS("Реже", "reduced_topics"),
    NORMAL("Обычно", null), MORE("Чаще", "topics")
}

internal fun feedTopic(raw: String): String? = raw.trim().removePrefix("#").lowercase()
    .takeIf { Regex("""[\p{L}\p{N}_]{1,64}""").matches(it) }

internal fun readTopicLevels(prefs: JSONObject): Map<String, TopicLevel> = buildMap {
    for (level in TopicLevel.entries.reversed()) {
        val array = prefs.optJSONArray(level.field ?: continue) ?: continue
        for (i in 0 until array.length()) feedTopic(array.optString(i))?.let { put(it, level) }
    }
    for (topic in listOf("музыка", "путешествия", "спорт", "игры", "технологии", "фото", "кино")) {
        if (topic !in this) put(topic, TopicLevel.NORMAL)
    }
}

internal fun changeFeedTopics(prefs: JSONObject, topics: Map<String, TopicLevel>): JSONObject =
    JSONObject(prefs.toString()).apply {
        for (level in TopicLevel.entries) {
            val field = level.field ?: continue
            if (field != "reduced_topics" || prefs.has(field)) {
                put(field, JSONArray(topics.filterValues { it == level }.keys.toList()))
            }
        }
    }

@Composable
internal fun FeedPreferencesEditor(api: SocialnetApi, onClose: () -> Unit, onSaved: () -> Unit) {
    val scope = rememberCoroutineScope()
    var prefs by remember(api) { mutableStateOf<JSONObject?>(null) }
    var choices by remember(api) { mutableStateOf(emptyMap<String, TopicLevel>()) }
    var browse by remember { mutableStateOf<String?>(null) }
    var draft by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var confirm by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var reload by remember { mutableIntStateOf(0) }
    LaunchedEffect(api, reload) {
        error = ""
        try {
            val data = api.request("/feed/preferences", allowOffline = false)
            choices = readTopicLevels(data)
            prefs = data
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = mobileOperationError(e) }
    }
    val levels = TopicLevel.entries.filter { it != TopicLevel.LESS || prefs?.has("reduced_topics") == true }
    fun save(reset: Boolean) {
        val current = prefs ?: return
        if (busy) return
        if (!reset && choices.values.groupingBy { it }.eachCount().any { it.key != TopicLevel.NORMAL && it.value > 100 }) {
            error = "Не более 100 тем на каждый уровень."
            return
        }
        busy = true
        error = ""
        scope.launch {
            try {
                if (reset) api.request("/feed/recommendations/reset", JSONObject().put("confirm", true))
                else api.update("/feed/preferences", changeFeedTopics(current, choices))
                onSaved()
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = mobileOperationError(e) }
            finally { busy = false }
        }
    }
    AlertDialog(onDismissRequest = { if (!busy) onClose() }, title = { Text("Лента и интересы") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
                if (busy || (prefs == null && error.isEmpty())) LinearProgressIndicator(Modifier.fillMaxWidth())
                if (prefs == null && error.isNotEmpty()) TextButton(onClick = { reload++ }) { Text("Повторить") }
                if (prefs != null) {
                    Text("Частота тем в рекомендациях. Скрытые темы исключаются и из других лент.",
                        style = MaterialTheme.typography.bodySmall)
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        SocialTextField(draft, { draft = it.take(65) }, Modifier.weight(1f),
                            label = { Text("Хештег") }, enabled = !busy, singleLine = true)
                        TextButton(enabled = !busy && feedTopic(draft) != null, onClick = {
                            feedTopic(draft)?.let { topic ->
                                choices = mapOf(topic to (choices[topic] ?: TopicLevel.MORE)) + choices
                                draft = ""
                            }
                        }) { Text("Добавить") }
                    }
                    LazyColumn(Modifier.fillMaxWidth().heightIn(max = 335.dp)) {
                        items(choices.keys.toList(), key = { it }) { topic ->
                            val level = choices.getValue(topic)
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text("#$topic", Modifier.weight(1f), maxLines = 1)
                                IconButton(enabled = !busy, onClick = { browse = topic }) {
                                    Icon(Icons.Outlined.Search, "Идеи и сообщества по теме $topic")
                                }
                                Text(level.label, color = MaterialTheme.colorScheme.primary)
                            }
                            Slider(levels.indexOf(level).coerceAtLeast(0).toFloat(), { progress ->
                                choices = choices + (topic to levels[progress.roundToInt()])
                            }, enabled = !busy, steps = levels.size - 2, valueRange = 0f..levels.lastIndex.toFloat(),
                                modifier = Modifier.semantics { contentDescription = topic; stateDescription = level.label })
                        }
                    }
                    if (prefs?.has("reduced_topics") == true) {
                        TextButton(onClick = { confirm = true }, enabled = !busy) { Text("Сбросить рекомендации") }
                    }
                }
            }
        },
        confirmButton = { Button(onClick = { save(false) }, enabled = !busy && prefs != null) { Text("Сохранить") } },
        dismissButton = { TextButton(onClick = onClose, enabled = !busy) { Text("Отмена") } })
    browse?.let { FeedTopicPreview(api, it) { browse = null } }
    if (confirm) AlertDialog(onDismissRequest = { confirm = false },
        title = { Text("Начать подбор заново?") },
        text = { Text("Сбросятся интересы и отметки «Не интересно». Лента и «Идеи» → «Для вас» начнут подбор заново. Прежние лайки, закладки, просмотры и фильтры тем, слов и авторов сохранятся. Несохранённые изменения будут отменены.") },
        confirmButton = { TextButton(onClick = { confirm = false; save(true) }) { Text("Сбросить") } },
        dismissButton = { TextButton(onClick = { confirm = false }) { Text("Отмена") } })
}

@Composable
private fun FeedTopicPreview(api: SocialnetApi, topic: String, onClose: () -> Unit) {
    val context = LocalContext.current
    var communities by remember { mutableStateOf(false) }
    var rows by remember(communities) { mutableStateOf<List<Pair<String, String>>?>(null) }
    var error by remember(communities) { mutableStateOf("") }
    var retry by remember { mutableIntStateOf(0) }
    LaunchedEffect(api, topic, communities, retry) {
        error = ""
        try {
            rows = if (communities) {
                val path = "/search?type=communities&limit=20&q=" + android.net.Uri.encode(topic)
                api.request(path, allowOffline = false).objectItems().mapNotNull { g ->
                    if (g.isNull("slug")) null else g.optString("name") to ("c/" + android.net.Uri.encode(g.getString("slug")))
                }
            } else {
                api.ideaPage(IdeaFilter(mode = IdeaMode.TRENDING, query = topic), null).first.posts.map {
                    it.title.ifBlank { it.author.ifBlank { "Идея" } } to "p/${it.id}"
                }
            }
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = mobileOperationError(e) }
    }
    AlertDialog(onDismissRequest = onClose, title = { Text("#$topic", maxLines = 1) },
        text = {
            Column {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    FilterChip(!communities, { communities = false }, label = { Text("Идеи") })
                    FilterChip(communities, { communities = true }, label = { Text("Сообщества") },
                        enabled = topic.postLength() >= 2)
                }
                when {
                    error.isNotBlank() -> {
                        Text(error, color = MaterialTheme.colorScheme.error)
                        TextButton(onClick = { retry++ }) { Text("Повторить") }
                    }
                    rows == null -> LinearProgressIndicator(Modifier.fillMaxWidth())
                    rows.isNullOrEmpty() -> Text("Пока ничего нет по этой теме.")
                    else -> LazyColumn(Modifier.heightIn(max = 330.dp)) {
                        items(rows.orEmpty()) { (title, path) ->
                            TextButton(onClick = { openSection(context, path) }) { Text(title, maxLines = 2) }
                        }
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onClose) { Text("Закрыть") } })
}
