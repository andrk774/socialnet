package com.socialnet.mobile

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.json.JSONObject

private val MixMode.caption: Int get() = when (this) {
    MixMode.BLEND -> R.string.library_mix_blend
    MixMode.SAVED -> R.string.library_mix_saved
    MixMode.DISCOVER -> R.string.library_mix_discover
}

@Composable
internal fun MusicMixHeader(
    mode: MixMode, enabled: Boolean, ready: Boolean, canConfigure: Boolean,
    onMode: (MixMode) -> Unit, onPlay: () -> Unit
) {
    var settings by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(bottomStart = 26.dp, bottomEnd = 26.dp))) {
        MixBackdrop(Modifier.matchParentSize())
        Box(Modifier.matchParentSize().background(Brush.verticalGradient(
            listOf(Color(0x2603215A), Color(0x790C093D), Color(0x962B0038))
        )))
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 26.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            FilledIconButton(
                enabled = enabled, onClick = onPlay, modifier = Modifier.size(64.dp),
                colors = IconButtonDefaults.filledIconButtonColors(containerColor = Color.White,
                    contentColor = Color(0xFF19162A), disabledContainerColor = Color.White.copy(alpha = .35f))
            ) {
                Icon(Icons.Default.PlayArrow, stringResource(R.string.library_play_mix), Modifier.size(40.dp))
            }
            Text(stringResource(R.string.library_mix), style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold, color = Color.White)
            Text(stringResource(if (!enabled && ready) R.string.library_mix_empty else mode.caption),
                color = Color.White, textAlign = TextAlign.Center)
            Box {
                TextButton(
                    onClick = { settings = true }, enabled = canConfigure,
                    colors = ButtonDefaults.textButtonColors(contentColor = Color.White,
                        containerColor = Color.White.copy(alpha = .17f)), shape = RoundedCornerShape(14.dp)
                ) {
                    Icon(Icons.Default.Tune, null, Modifier.size(18.dp))
                    Text(stringResource(R.string.library_mix_setup), Modifier.padding(horizontal = 8.dp))
                }
                SocialDropdownMenu(settings, { settings = false }) {
                    MixMode.entries.forEach { option ->
                        SocialDropdownMenuItem(text = {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                RadioButton(selected = option == mode, onClick = null)
                                Text(stringResource(option.caption), Modifier.padding(start = 10.dp))
                            }
                        }, onClick = { settings = false; onMode(option) })
                    }
                }
            }
        }
    }
}

@Composable
internal fun MusicShortcuts(
    api: SocialnetApi, mine: List<JSONObject>, recent: List<JSONObject>, downloads: List<JSONObject>,
    onTracks: () -> Unit, onRecent: () -> Unit, onPlaylists: () -> Unit, onDownloads: () -> Unit
) {
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        MusicShortcut(api, mine.firstOrNull(), Icons.Default.LibraryMusic,
            stringResource(R.string.library_tracks), mine.size, onTracks)
        if (recent.isNotEmpty()) MusicShortcut(api, recent.first(), Icons.Default.History,
            stringResource(R.string.library_recent), recent.size, onRecent)
        MusicShortcut(api, null, Icons.Default.QueueMusic,
            stringResource(R.string.library_playlists), null, onPlaylists)
        MusicShortcut(api, downloads.firstOrNull(), Icons.Default.Download,
            stringResource(R.string.library_downloaded), downloads.size, onDownloads)
    }
}

@Composable
private fun MusicShortcut(
    api: SocialnetApi, track: JSONObject?, icon: ImageVector,
    label: String, count: Int?, onClick: () -> Unit
) {
    val colors = MaterialTheme.colorScheme
    Column(Modifier.width(102.dp).clip(RoundedCornerShape(16.dp)).clickable(onClick = onClick),
        horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(102.dp).clip(RoundedCornerShape(16.dp)).background(
            Brush.linearGradient(listOf(colors.primaryContainer, colors.tertiaryContainer))
        ), contentAlignment = Alignment.Center) {
            if (track != null) Cover(api, track, Modifier.fillMaxSize(), emitColor = false)
            else Icon(icon, null, tint = colors.onPrimaryContainer, modifier = Modifier.size(36.dp))
            if (count != null) {
                Text(count.toString(), Modifier.align(Alignment.BottomEnd).padding(6.dp)
                    .background(Color.Black.copy(alpha = .7f), CircleShape).padding(horizontal = 8.dp, vertical = 2.dp),
                    color = Color.White, style = MaterialTheme.typography.labelMedium)
            }
        }
        Text(label, Modifier.padding(vertical = 6.dp), style = MaterialTheme.typography.labelLarge,
            maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
