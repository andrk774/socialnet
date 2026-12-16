package com.socialnet.mobile

import androidx.compose.foundation.background
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONObject

private val sheetBackground = Color(0xFF1D1E20)
private val artistColors = listOf(Color(0xFF476780), Color(0xFF654874), Color(0xFF33685F), Color(0xFF7C5147))

@OptIn(ExperimentalMaterial3Api::class)
@Composable internal fun PlayerArtists(
    api: SocialnetApi, session: MusicSession, track: JSONObject,
    dismiss: () -> Unit, select: (String) -> Unit
) {
    val credit = track.optString("artist")
    val names = remember(credit) { musicArtists(credit) }
    val covers = remember(names, session.queue, session.downloads, session.cachedTracks) {
        (session.queue.asSequence() + session.downloads + session.cachedTracks)
            .filter { it.optString("cover_url").isNotBlank() }
            .distinctBy { it.optString("artist").trim().lowercase() }
            .associateBy { it.optString("artist").trim().trimStart('\uFEFF').lowercase() }
    }
    ModalBottomSheet(
        onDismissRequest = dismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = sheetBackground, contentColor = Color.White, dragHandle = null
    ) {
        Row(Modifier.fillMaxWidth().padding(start = 10.dp, top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = dismiss) {
                Box(Modifier.size(30.dp).background(Color.White.copy(alpha = .15f), CircleShape),
                    contentAlignment = Alignment.Center) {
                    Icon(Icons.Default.Close, stringResource(R.string.player_close), Modifier.size(20.dp))
                }
            }
            Text(stringResource(R.string.player_artists), Modifier.semantics { heading() },
                fontSize = 21.sp, fontWeight = FontWeight.SemiBold)
        }
        LazyColumn(Modifier.fillMaxWidth().weight(1f, fill = false), contentPadding = PaddingValues(bottom = 12.dp)) {
            items(names, key = { it }) { name ->
                Row(Modifier.fillMaxWidth().clickable { select(name) }.padding(horizontal = 16.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    val portrait = covers[name.lowercase()]
                    val avatar = Modifier.size(48.dp).clip(CircleShape)
                    if (portrait != null) Cover(api, portrait, avatar, emitColor = false)
                    else Box(avatar.background(artistColors[name.hashCode().ushr(1) % artistColors.size]),
                        contentAlignment = Alignment.Center) {
                        Text(name.substring(0, name.offsetByCodePoints(0, 1)).uppercase(),
                            fontSize = 19.sp, fontWeight = FontWeight.Bold)
                    }
                    Text(name, fontSize = 17.sp, fontWeight = FontWeight.Medium)
                }
            }
        }
    }
}

@Composable internal fun PlaybackTabs(lyrics: Boolean, count: Int, select: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().selectableGroup()) {
        for (isText in listOf(false,true)) {
            val selected = isText == lyrics
            Column(Modifier.weight(1f).selectable(selected = selected,role = Role.Tab,onClick = { select(isText) }),
                horizontalAlignment = Alignment.CenterHorizontally) {
                Row(Modifier.heightIn(min = 49.dp),verticalAlignment = Alignment.CenterVertically) {
                    Text(if(isText) stringResource(R.string.player_lyrics) else "Очередь",color=Color.White,
                        fontWeight = FontWeight.SemiBold,fontSize = 17.sp)
                    if(!isText) Text(count.toString(),fontSize=13.sp,lineHeight=16.sp,color=Color.White,
                        modifier=Modifier.padding(start=7.dp).background(Color.White.copy(alpha=.1f),CircleShape)
                            .padding(horizontal=6.dp,vertical=2.dp))
                }
                Box(Modifier.fillMaxWidth(.82f).height(2.dp).background(if (selected) Color.White else Color.Transparent,CircleShape))
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable internal fun PlaybackSheet(
    api: SocialnetApi, session: MusicSession, track: JSONObject, tint: Color,
    lyrics: Boolean, select: (Boolean) -> Unit, savePlaylist: () -> Unit, dismiss: () -> Unit
) {
    val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val background by androidx.compose.animation.animateColorAsState(
        androidx.compose.ui.graphics.lerp(Color(0xFF373434),tint,.36f),label="Фон текста песни")
    ModalBottomSheet(onDismissRequest = dismiss, sheetState = sheet, shape=RoundedCornerShape(0.dp),
        containerColor = Color(0xFF111113), contentColor = Color.White, dragHandle = null) {
        Column(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color(0xFF101012),tint.copy(alpha=.42f)),endY=370f))
            .imePadding()) {
            CompactPlayback(api,track,session,dismiss)
            Column(Modifier.weight(1f).fillMaxWidth().clip(RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp))
                .background(background)) {
                Box(Modifier.fillMaxWidth().height(16.dp).clickable(onClickLabel=stringResource(R.string.player_back),onClick=dismiss),
                    contentAlignment=Alignment.Center) {
                    Box(Modifier.size(36.dp,4.dp).background(Color.White.copy(alpha=.34f),CircleShape))
                }
                PlaybackTabs(lyrics,session.queue.size,select)
                val queueState=rememberLazyListState(initialFirstVisibleItemIndex=session.index.coerceAtLeast(0))
                Box(Modifier.weight(1f).fillMaxWidth()) {
                    if (lyrics) {
                        MusicLyrics(api,track,session)
                        Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(54.dp)
                            .background(Brush.verticalGradient(listOf(Color.Transparent,background))))
                    } else {
                        Column(Modifier.fillMaxSize().padding(horizontal=14.dp)) {
                            TextButton(onClick=savePlaylist,enabled=session.queue.isNotEmpty(),modifier=Modifier.fillMaxWidth()){
                                Icon(Icons.Default.PlaylistAdd,null,tint=Color.White)
                                Text("Сохранить как плейлист",color=Color.White)
                            }
                            MusicQueue(session,api,queueState)
                        }
                    }
                }
                key(track.optString("id")) { LyricsPosition(session) }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable private fun LyricsPosition(session: MusicSession) {
    val duration = session.duration.coerceAtLeast(0)
    var preview by remember { mutableStateOf<Int?>(null) }
    val current = (preview ?: session.elapsed).coerceIn(0, duration)
    val label = stringResource(R.string.player_seek)
    Column(Modifier.padding(start = 15.dp, end = 15.dp, bottom = 12.dp)) {
        Slider(value = current.toFloat(), valueRange = 0f..duration.coerceAtLeast(1).toFloat(),
            enabled = duration > 0 && !session.loading,
            onValueChange = { preview = it.toInt() },
            onValueChangeFinished = {
                preview?.let { session.seek(it.coerceIn(0, duration)) }
                preview = null
            },
            modifier = Modifier.semantics { contentDescription = label },
            thumb = { Box(Modifier.size(13.dp).background(Color.White,CircleShape)) },
            track = {
                Box(Modifier.fillMaxWidth().height(3.dp).background(Color.White.copy(alpha=.30f),CircleShape)) {
                    Box(Modifier.fillMaxWidth(current.toFloat()/duration.coerceAtLeast(1)).fillMaxHeight().background(Color.White,CircleShape))
                }
            },
            colors = SliderDefaults.colors(thumbColor = Color.White, activeTrackColor = Color.White,
                inactiveTrackColor = Color.White.copy(alpha = .3f)))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(time(current), style = MaterialTheme.typography.labelMedium)
            Text("−" + time(duration - current), style = MaterialTheme.typography.labelMedium)
        }
    }
}
