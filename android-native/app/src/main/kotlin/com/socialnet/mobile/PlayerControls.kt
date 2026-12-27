package com.socialnet.mobile

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.ThumbDown
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
internal fun PlayerTimeline(s: MusicSession, waveColor: Color, compact: Boolean = false, styleMenu: Boolean = false) {
    val duration = s.duration.coerceAtLeast(0)
    val canSeek = duration > 0 && !s.loading
    var preview by remember(canSeek, duration) { mutableStateOf<Float?>(null) }
    val position = (preview?.let { (duration * it).toInt() } ?: s.elapsed).coerceIn(0, duration)
    PlaybackWave(
        s.playing && !s.loading, Modifier.fillMaxWidth().height(when {
            compact -> if (s.animationStyle == "line") 16.dp else 26.dp
            s.animationStyle == "spectrum" -> 66.dp
            else -> 52.dp
        }),
        color = if (!compact && s.animationStyle == "line") Color.White else waveColor,
        progress = if (duration > 0) position.toFloat() / duration else 0f,
        onSeek = if (canSeek) ({ fraction: Float -> s.seek((fraction * duration).toInt()) }) else null,
        onPreview = { preview = it },
        spectrum = playbackSignal(s.analysisEnabled, s.spectrum),
        showSpectrum = s.analysisEnabled && s.spectrumMode,
        amplitudeScale = s.waveAmplitude, bassGain = s.bassSensitivity,
        visualStyle = s.animationStyle, frequencyScale = s.waveFrequency, hapticSeek = s.hapticSeek,
        showMarker = s.showWaveMarker, compact = compact
    )
    if (!compact) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically) {
        Text(time(position), color = Color.White, style = MaterialTheme.typography.labelMedium)
        if (styleMenu) TimelineStyleMenu(s)
        Text("−" + time(duration - position), color = Color.White.copy(alpha = .72f),
            style = MaterialTheme.typography.labelMedium)
    }
}

@Composable private fun TimelineStyleMenu(s: MusicSession) {
    var expanded by remember { mutableStateOf(false) }
    Box {
        TextButton(onClick = { expanded = true },
            modifier = Modifier.semantics { contentDescription = "Стиль, " + playerStyleNames.getValue(s.animationStyle) },
            colors = ButtonDefaults.textButtonColors(contentColor = Color.White)) {
            Icon(Icons.Default.GraphicEq, null)
            Text("Стиль", Modifier.padding(start = 6.dp))
            Icon(Icons.Default.ArrowDropDown, null)
        }
        SocialDropdownMenu(expanded, { expanded = false }) {
            playerStyleNames.forEach { (style, title) ->
                SocialDropdownMenuItem(
                    text = { Text(title) },
                    onClick = { s.changeAnimationStyle(style); expanded = false },
                    leadingIcon = { RadioButton(selected = style == s.animationStyle, onClick = null) }
                )
            }
        }
    }
}

@Composable
internal fun PlayerTransport(s: MusicSession, compact: Boolean, accent: Color) {
    val muted = Color.White.copy(alpha = .62f)
    Row(Modifier.fillMaxWidth().padding(vertical = if (compact) 6.dp else 14.dp),
        horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        IconToggleButton(s.shuffle, { s.changeShuffle(it) }) {
            Icon(Icons.Default.Shuffle, stringResource(R.string.player_shuffle), tint = if (s.shuffle) accent else muted)
        }
        IconButton(onClick = { s.previous() }) {
            Icon(Icons.Default.SkipPrevious, stringResource(R.string.player_previous), Modifier.size(36.dp))
        }
        FilledIconButton(onClick = { s.toggle() }, enabled = !s.loading,
            modifier = Modifier.size(if (compact) 60.dp else 72.dp), shape = CircleShape,
            colors = IconButtonDefaults.filledIconButtonColors(containerColor = accent, contentColor = Color(0xFF131218))) {
            if (s.loading) CircularProgressIndicator(Modifier.size(27.dp), color = accent, strokeWidth = 3.dp)
            else Icon(if (s.playing) Icons.Default.Pause else Icons.Default.PlayArrow,
                stringResource(if (s.playing) R.string.player_pause else R.string.player_play), Modifier.size(40.dp))
        }
        IconButton(onClick = { s.next() }) {
            Icon(Icons.Default.SkipNext, stringResource(R.string.player_next), Modifier.size(36.dp))
        }
        IconButton(onClick = { s.cycleRepeat() }) {
            Icon(if (s.repeat) Icons.Default.RepeatOne else Icons.Default.Repeat,
                stringResource(when {
                    s.repeat -> R.string.player_repeat_one
                    s.repeatAll -> R.string.player_repeat_all
                    else -> R.string.player_repeat_off
                }), tint = if (s.repeat || s.repeatAll) accent else muted)
        }
    }
}

@Composable
internal fun PlayerShortcuts(
    feedback: TrackFeedback, stored: Boolean, transfer: String, downloadReady: Boolean,
    mixReady: Boolean, animation: () -> Unit, download: () -> Unit, playlist: () -> Unit, mix: () -> Unit
) {
    val downloadText = when {
        stored -> stringResource(R.string.player_downloaded)
        transfer.isNotBlank() -> transfer
        else -> stringResource(R.string.player_download)
    }
    BoxWithConstraints(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
        val labels = maxWidth.value >= 320f * LocalDensity.current.fontScale
        Row(Modifier.fillMaxWidth().background(Color.White.copy(alpha = .075f), RoundedCornerShape(20.dp))) {
            Shortcut(Icons.Default.GraphicEq, stringResource(R.string.player_animation), labels, action = animation)
            Shortcut(if (stored) Icons.Default.DownloadDone else Icons.Default.Download, downloadText, labels,
                enabled = downloadReady && (stored || transfer.isBlank() || transfer == "Повторить"), action = download)
            Shortcut(Icons.Default.PlaylistAdd, stringResource(R.string.player_playlist), labels,
                description = stringResource(R.string.player_to_playlist), action = playlist)
            Shortcut(Icons.Default.QueueMusic, stringResource(R.string.player_mix), labels,
                enabled = mixReady, description = stringResource(R.string.player_start_mix), action = mix)
            Shortcut(if (feedback.hidden) Icons.Default.Undo else Icons.Outlined.ThumbDown,
                stringResource(if (feedback.hidden) R.string.player_restore else R.string.player_dislike), labels,
                enabled = feedback.enabled, description = feedback.label, action = feedback.toggle)
        }
    }
}

@Composable
private fun RowScope.Shortcut(icon: ImageVector, label: String, showLabel: Boolean, enabled: Boolean = true,
    description: String = label, action: () -> Unit) {
    val ink = Color.White.copy(alpha = if (enabled) .92f else .5f)
    Column(Modifier.weight(1f).clip(RoundedCornerShape(16.dp))
        .clickable(enabled = enabled, role = Role.Button, onClick = action)
        .heightIn(min = 48.dp).padding(vertical = if (showLabel) 10.dp else 8.dp),
        verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
        Icon(icon, if (!showLabel || label != description) description else null, Modifier.size(23.dp), tint = ink)
        if (showLabel) Text(label, Modifier.padding(top = 4.dp), color = ink, fontSize = 11.sp,
            fontWeight = FontWeight.Medium, lineHeight = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
