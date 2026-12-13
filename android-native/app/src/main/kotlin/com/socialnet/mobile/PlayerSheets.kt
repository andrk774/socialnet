package com.socialnet.mobile

import androidx.compose.foundation.background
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

@OptIn(ExperimentalMaterial3Api::class)
@Composable internal fun PlayerLyrics(
    api: SocialnetApi, session: MusicSession, track: JSONObject, tint: Color, dismiss: () -> Unit
) {
    val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(onDismissRequest = dismiss, sheetState = sheet,
        containerColor = Color(0xFF111113), contentColor = Color.White, dragHandle = null) {
        Column(Modifier.fillMaxSize().imePadding()) {
            Row(Modifier.fillMaxWidth().padding(start = 14.dp, end = 6.dp, top = 8.dp, bottom = 8.dp),
                verticalAlignment = Alignment.CenterVertically) {
                Row(Modifier.weight(1f).clickable(onClickLabel = stringResource(R.string.player_back), onClick = dismiss),
                    verticalAlignment = Alignment.CenterVertically) {
                    Cover(api, track, Modifier.size(38.dp), emitColor = false)
                    Column(Modifier.weight(1f).padding(start = 9.dp)) {
                        Text(track.optString("title"), fontWeight = FontWeight.SemiBold,
                            fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(track.optString("artist").trim('\uFEFF'), color = Color.LightGray,
                            fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
                IconButton(onClick = { session.toggleSaved() }, enabled = !session.saving) {
                    Icon(if (session.saved) Icons.Default.Check else Icons.Default.Add,
                        stringResource(if (session.saved) R.string.player_unsave else R.string.player_save_track))
                }
                IconButton(onClick = { session.toggle() }, enabled = !session.loading) {
                    Icon(if (session.playing) Icons.Default.Pause else Icons.Default.PlayArrow,
                        stringResource(if (session.playing) R.string.player_pause else R.string.player_play))
                }
                IconButton(onClick = { session.next() }, enabled = !session.loading) {
                    Icon(Icons.Default.SkipNext, stringResource(R.string.player_next))
                }
            }
            Column(Modifier.weight(1f).fillMaxWidth().clip(RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp))
                .background(sheetBackground).background(tint.copy(alpha = .11f))) {
                Box(Modifier.fillMaxWidth().clickable(onClick = dismiss)
                    .padding(vertical = 8.dp),
                    contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Box(Modifier.size(36.dp, 4.dp).background(Color.White.copy(alpha = .35f), CircleShape))
                        Spacer(Modifier.height(10.dp))
                        Text(stringResource(R.string.player_lyrics), fontWeight = FontWeight.SemiBold)
                    }
                    Icon(Icons.Default.KeyboardArrowDown, stringResource(R.string.player_back),
                        Modifier.align(Alignment.CenterStart).padding(start = 16.dp))
                }
                key(track.optString("id")) {
                    Box(Modifier.weight(1f).fillMaxWidth()) {
                        MusicLyrics(api, track, session)
                        Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(30.dp)
                            .background(Brush.verticalGradient(listOf(Color.Transparent, sheetBackground.copy(alpha=.9f)))))
                    }
                    LyricsPosition(session)
                }
            }
        }
    }
}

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
            colors = SliderDefaults.colors(thumbColor = Color.White, activeTrackColor = Color.White,
                inactiveTrackColor = Color.White.copy(alpha = .3f)))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(time(current), style = MaterialTheme.typography.labelMedium)
            Text("−" + time(duration - current), style = MaterialTheme.typography.labelMedium)
        }
    }
}
