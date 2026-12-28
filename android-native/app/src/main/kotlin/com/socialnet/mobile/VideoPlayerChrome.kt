package com.socialnet.mobile

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.semantics
import kotlinx.coroutines.delay

internal fun playerTime(milliseconds: Int): String {
    val seconds = milliseconds.coerceAtLeast(0) / 1000
    return if (seconds >= 3600) "%d:%02d:%02d".format(seconds / 3600, seconds / 60 % 60, seconds % 60)
    else "%d:%02d".format(seconds / 60, seconds % 60)
}

/** Shared overlay for feed previews and the full video viewer. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun VideoPlayerChrome(
    playing: Boolean, prepared: Boolean, buffering: Boolean,
    position: Int, duration: Int, muted: Boolean, expanded: Boolean = false,
    onToggle: () -> Unit, onMute: () -> Unit, onSeek: (Int) -> Unit,
    onExpand: () -> Unit, onSettings: (() -> Unit)? = null,
) {
    var visible by remember { mutableStateOf(true) }
    var interaction by remember { mutableIntStateOf(0) }
    var scrubbing by remember { mutableStateOf(false) }
    var target by remember { mutableFloatStateOf(0f) }
    val show = visible || !playing || scrubbing || buffering
    LaunchedEffect(playing, interaction, scrubbing) {
        if (playing && !scrubbing) { delay(3500); visible = false }
    }
    fun touched() { visible = true; interaction++ }
    Box(Modifier.fillMaxSize().clickable(
        interactionSource = remember { MutableInteractionSource() }, indication = null,
        onClickLabel = "Показать или скрыть управление видео",
    ) { visible = !visible; interaction++ }) {
        if (buffering) CircularProgressIndicator(
            Modifier.align(Alignment.Center).size(32.dp), color = Color.White, strokeWidth = 2.dp,
        )
        AnimatedVisibility(show && !buffering, enter = fadeIn(), exit = fadeOut(), modifier = Modifier.align(Alignment.Center)) {
            IconButton(onClick = { touched(); onToggle() }, modifier = Modifier.size(56.dp)
                .background(Color.Black.copy(alpha = .38f), CircleShape)
                .border(1.dp, Color.White.copy(alpha = .22f), CircleShape)) {
                Icon(if (playing) Icons.Default.Pause else Icons.Default.PlayArrow,
                    if (playing) "Пауза видео" else "Воспроизвести видео", tint = Color.White, modifier = Modifier.size(32.dp))
            }
        }
        AnimatedVisibility(show, enter = fadeIn(), exit = fadeOut(), modifier = Modifier.align(Alignment.BottomCenter)) {
            Column(Modifier.fillMaxWidth().background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = .82f))))
                .padding(start = 12.dp, end = 12.dp, top = 24.dp, bottom = 4.dp)) {
                val end = duration.coerceAtLeast(1).toFloat()
                Slider(
                    value = (if (scrubbing) target else position.toFloat()).coerceIn(0f, end),
                    onValueChange = { touched(); scrubbing = true; target = it },
                    onValueChangeFinished = { onSeek(target.toInt()); scrubbing = false; touched() },
                    valueRange = 0f..end, enabled = prepared && duration > 0,
                    modifier = Modifier.fillMaxWidth().heightIn(min=48.dp).semantics {
                        contentDescription="Позиция видео"
                        stateDescription=playerTime(position)+" / "+playerTime(duration)
                    },
                    thumb = { Box(Modifier.size(if (scrubbing) 12.dp else 8.dp).background(Color.White, CircleShape)) },
                    track = { state ->
                        Box(Modifier.fillMaxWidth().height(3.dp).background(Color.White.copy(alpha = .28f), CircleShape)) {
                            Box(Modifier.fillMaxWidth((state.value / end).coerceIn(0f, 1f)).fillMaxHeight().background(Color.White, CircleShape))
                        }
                    },
                )
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = { touched(); onToggle() }, enabled = prepared) {
                        Icon(if (playing) Icons.Default.Pause else Icons.Default.PlayArrow, "Пуск / пауза видео", tint = Color.White, modifier = Modifier.size(22.dp))
                    }
                    Text(playerTime(if (scrubbing) target.toInt() else position) + " / " + playerTime(duration),
                        color = Color.White, style = MaterialTheme.typography.labelSmall, modifier = Modifier.weight(1f))
                    IconButton(onClick = { touched(); onMute() }, enabled = prepared) {
                        Icon(if (muted) Icons.Default.VolumeOff else Icons.Default.VolumeUp,
                            if (muted) "Включить звук видео" else "Выключить звук видео", tint = Color.White, modifier = Modifier.size(22.dp))
                    }
                    if (onSettings != null) IconButton(onClick = { touched(); onSettings() }) {
                        Icon(Icons.Default.Settings, "Настройки видео", tint = Color.White, modifier = Modifier.size(22.dp))
                    }
                    IconButton(onClick = { touched(); onExpand() }) {
                        Icon(if (expanded) Icons.Default.FullscreenExit else Icons.Default.Fullscreen,
                            if (expanded) "Свернуть видео" else "Открыть видео на весь экран", tint = Color.White, modifier = Modifier.size(24.dp))
                    }
                }
            }
        }
    }
}
