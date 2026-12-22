package com.socialnet.mobile

import androidx.compose.foundation.clickable
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.interaction.collectIsDraggedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

/** A changed track disposes the pending request, editor and scroll position. */
@Composable internal fun MusicLyrics(
    api: SocialnetApi, track: JSONObject, session: MusicSession? = null,
    load: suspend (String, Boolean) -> JSONObject = { path, offline -> api.request(path, allowOffline=offline) }
) {
    val id = track.optString("id")
    key(id) { LyricsContent(api, id, session, load) }
}

@Composable private fun LyricsContent(api: SocialnetApi, id: String, session: MusicSession?,
    load: suspend (String, Boolean) -> JSONObject) {
    var result by remember { mutableStateOf<JSONObject?>(null) }
    var error by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(true) }
    var revision by remember { mutableIntStateOf(0) }
    var editing by remember { mutableStateOf(false) }
    var draft by remember { mutableStateOf("") }
    var saving by remember { mutableStateOf(false) }
    var saved by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val uriHandler = LocalUriHandler.current
    val context = LocalContext.current
    val path = "/tracks/${android.net.Uri.encode(id)}/lyrics"
    fun checked(value: JSONObject): JSONObject {
        check(value.opt("text") is String && value.opt("can_edit") is Boolean) {
            context.getString(R.string.player_bad)
        }
        return value
    }
    LaunchedEffect(revision) {
        result = null
        loading = true
        error = ""
        try {
            check(id.isNotBlank()) { context.getString(R.string.player_bad) }
            val loaded=checked(load(if (revision == 0) path else "$path?retry=1",revision==0))
            result=loaded
        }
        catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = context.getString(R.string.player_load_error, mobileOperationError(e)) }
        finally { loading = false }
    }

    val text = remember(result) {
        val raw = result?.optString("text").orEmpty()
        raw.ifBlank {
            result?.optJSONArray("cues")?.let { array ->
                (0 until array.length()).mapNotNull { array.optJSONObject(it)?.optString("line") }
                    .joinToString("\n").trim()
            }.orEmpty()
        }
    }
    val duration = session?.duration ?: 0
    val timeline = remember(result, duration) {
        val supplied = runCatching { result?.objectItems("cues")?.map {
            LyricCue(it.getInt("ms"), it.getString("line"))
        }.orEmpty() }.getOrDefault(emptyList())
        karaoke(text, duration, supplied)
    }
    var original by remember { mutableStateOf(false) }
    val cues = if (original) emptyList() else timeline.lines
    val active by remember(cues, session) { derivedStateOf { cues.activeCue(session?.elapsed ?: 0) } }
    val scroll = rememberLazyListState()
    val dragging by scroll.interactionSource.collectIsDraggedAsState()
    var following by remember { mutableStateOf(true) }
    LaunchedEffect(dragging) { if (dragging) following = false }
    LaunchedEffect(active, following, editing, original) {
        if (editing || original) scroll.scrollToItem(0)
        else if (following && active >= 0) {
            val index = active + if (error.isNotBlank()) 1 else 0
            scroll.animateScrollToItem(index, scrollOffset = -scroll.layoutInfo.viewportSize.height / 4)
        }
    }

    Column(Modifier.fillMaxSize()) {
        if (!editing && original) {
            TextButton(onClick={original=false;following=true},modifier=Modifier.fillMaxWidth()){
                Text(stringResource(R.string.karaoke_on),color=Color.White)
            }
        }
        Box(Modifier.fillMaxWidth().weight(1f)) {
            LazyColumn(
                state = scroll, modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 14.dp, bottom = 72.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                if (loading) item {
                    LinearProgressIndicator(Modifier.fillMaxWidth())
                    Text(stringResource(R.string.player_loading))
                }
                if (error.isNotBlank()) item {
                    Text(error, color = MaterialTheme.colorScheme.error)
                    if (!editing) TextButton(onClick = { revision++ }, enabled = !loading) {
                        Text(stringResource(R.string.player_retry))
                    }
                }
                val lyrics = result ?: return@LazyColumn
                if (editing) {
                    item {
                        SocialTextField(value = draft, onValueChange = { if (it.length <= 20000) draft = it },
                            label = { Text(stringResource(R.string.player_song_lyrics)) }, enabled = !saving,
                            modifier = Modifier.fillMaxWidth().heightIn(min = 140.dp, max = 300.dp))
                        Text(stringResource(R.string.player_hint), style = MaterialTheme.typography.bodySmall)
                    }
                    item {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Button(enabled = !saving, onClick = {
                                saving = true
                                error = ""
                                scope.launch {
                                    try {
                                        result = checked(api.updateLyrics(path, draft))
                                        editing = false
                                        saved = true
                                        following = true
                                    } catch (e: CancellationException) { throw e }
                                    catch (e: Exception) {
                                        error = context.getString(R.string.player_save_error, mobileOperationError(e))
                                        scroll.scrollToItem(0)
                                    } finally { saving = false }
                                }
                            }) { Text(stringResource(if (saving) R.string.player_saving else R.string.player_save)) }
                            TextButton(enabled = !saving, onClick = { editing = false; error = "" }) {
                                Text(stringResource(R.string.player_cancel))
                            }
                        }
                    }
                    return@LazyColumn
                }
                if (text.isBlank()) item {
                    Text(stringResource(when (lyrics.optString("lookup_status")) {
                        "instrumental" -> R.string.player_instrumental
                        "not_found" -> R.string.player_missing
                        "missing_metadata" -> R.string.player_metadata
                        "unavailable" -> R.string.player_unavailable
                        else -> R.string.player_empty
                    }),color=LocalContentColor.current,modifier=Modifier.fillMaxWidth().padding(vertical=12.dp))
                } else if (cues.isEmpty()) item {
                    SelectionContainer {
                        Text(text, Modifier.fillMaxWidth(), fontSize = 24.sp, lineHeight = 35.sp, fontWeight = FontWeight.SemiBold)
                    }
                } else itemsIndexed(cues) { index, cue ->
                    val canSeek = session != null && !session.loading && cue.ms in 0 until session.duration && cue.line.isNotBlank()
                    val ink by androidx.compose.animation.animateColorAsState(
                        if(index == active) Color.White else Color.White.copy(alpha=.78f),label="Текущая строка")
                    val words = timeline.words[index]
                    val word by remember(words, session) {
                        derivedStateOf { session?.let { words.activeWord(it.elapsed) } }
                    }
                    val line = buildAnnotatedString {
                        append(cue.line)
                        if (index == active) word?.let {
                            addStyle(SpanStyle(color = Color(0xFF98FFD3), fontWeight = FontWeight.ExtraBold),
                                it.chars.first, it.chars.last + 1)
                        }
                    }
                    Text(line, Modifier.fillMaxWidth().heightIn(min=48.dp).clickable(enabled = canSeek,
                        onClickLabel = stringResource(R.string.player_jump)+" · "+time(cue.ms)) {
                        if(session!=null && seekLyricLine(cue,session.duration,id,session.current?.optString("id"),session.loading,session::seek)){
                            following=true
                        }
                    }.padding(vertical=6.dp),fontSize=24.sp,lineHeight=34.sp,fontWeight=FontWeight.Bold,color=ink)
                }
                if (!editing && text.isNotBlank() && session!=null && timeline.lines.isNotEmpty() && !original) item {
                    val timing=when {
                        timeline.estimatedLines -> R.string.karaoke_plain
                        timeline.estimatedWords -> R.string.karaoke_interpolated
                        else -> R.string.karaoke_timed
                    }
                    Text(stringResource(timing),color=Color.White.copy(.76f),style=MaterialTheme.typography.bodySmall)
                    TextButton(onClick={original=true;following=true}) {
                        Text(stringResource(R.string.karaoke_original),color=Color.White)
                    }
                }
                if (!editing && text.isNotBlank()) item { TranslateLyrics(api,text) }
                if (lyrics.optString("source") == "LRCLIB") item {
                    TextButton(onClick = { uriHandler.openUri("https://lrclib.net") }) {
                        Text(stringResource(R.string.player_source))
                    }
                }
                if (!editing && text.isBlank() && lyrics.optString("lookup_status") != "instrumental") item {
                    TextButton(onClick = { revision++ }) { Text(stringResource(R.string.player_search_again)) }
                }
                if (lyrics.getBoolean("can_edit")) item {
                    TextButton(onClick = { draft = text; editing = true; saved = false; error = "" }) {
                        Text(stringResource(if (text.isBlank()) R.string.player_add else R.string.player_edit))
                    }
                }
                if (saved) item { Text(stringResource(R.string.player_saved)) }
            }
            if (!following && !editing && active >= 0) {
                FilledTonalButton(onClick = { following = true }, modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 40.dp)) {
                    Text(stringResource(R.string.player_follow))
                }
            }
        }
    }
}

@Composable private fun TranslateLyrics(api: SocialnetApi, lyrics: String) {
    val scope = rememberCoroutineScope()
    var open by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var message by remember(lyrics) { mutableStateOf("") }
    TextButton(onClick = { open = !open }) { Text(stringResource(if (open) R.string.player_hide_translation else R.string.player_translate)) }
    if (!open) return
    Text(stringResource(R.string.player_translation_notice),
        style = MaterialTheme.typography.bodySmall)
    FlowRow {
        listOf("Русский" to R.string.player_russian, "Английский" to R.string.player_english).forEach { (language, label) ->
            TextButton(enabled = !busy, onClick = {
                busy = true
                message = ""
                scope.launch {
                    try {
                        val chunks = lyrics.chunked(3600)
                        for (part in chunks) {
                            val prompt = "Переведи текст песни, сохрани переносы строк. Язык — $language. Верни только перевод.\n\n$part"
                            val body = JSONObject().put("kind", "chat").put("prompt", prompt)
                            val reply = api.request("/ai/generate", body, allowOffline = false)
                            message += reply.getString("text") + "\n"
                        }
                    } catch (e: CancellationException) { throw e }
                    catch (e: Exception) { message += mobileOperationError(e) }
                    finally { busy = false }
                }
            }) { Text(stringResource(label)) }
        }
    }
    if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
    if (message.isNotBlank()) SelectionContainer { Text(message) }
}
