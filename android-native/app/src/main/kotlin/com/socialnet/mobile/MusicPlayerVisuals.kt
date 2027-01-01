package com.socialnet.mobile

import android.animation.ValueAnimator
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.PowerManager
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlin.math.PI
import kotlin.math.sin

@Composable
internal fun playerMotionAllowed(style: String): Boolean {
    if (style == "line" || com.socialnet.mobile.theme.LocalMotion.current.distance < 1f) return false
    val context = LocalContext.current
    val lifecycle by LocalLifecycleOwner.current.lifecycle.currentStateFlow.collectAsState()
    if (!lifecycle.isAtLeast(Lifecycle.State.RESUMED)) return false
    val power = remember(context) { context.getSystemService(PowerManager::class.java) }
    var saving by remember(power) { mutableStateOf(power?.isPowerSaveMode == true) }
    DisposableEffect(context) {
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context?, intent: Intent?) {
                saving = power?.isPowerSaveMode == true
            }
        }
        ContextCompat.registerReceiver(context, receiver, IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED),
            ContextCompat.RECEIVER_NOT_EXPORTED)
        onDispose { context.unregisterReceiver(receiver) }
    }
    return !saving && ValueAnimator.areAnimatorsEnabled()
}

/** Keep the light in place on pause. Only drawing observes the frame clock. */
@Composable
internal fun musicBackdrop(shade: Color, moving: Boolean): Modifier {
    var phase by remember { mutableFloatStateOf(0f) }
    LaunchedEffect(moving) {
        if (!moving) return@LaunchedEffect
        var last = withFrameNanos { it }
        while (true) withFrameNanos { now ->
            phase = (phase + (now - last) / 3_000_000_000f) % (2 * PI.toFloat())
            last = now
        }
    }
    return Modifier.drawWithCache {
        val base = Brush.verticalGradient(
            0f to shade, .6f to Color(0xFF14151E), 1f to Color(0xFF0B0C12)
        )
        val radius = size.maxDimension * .62f
        val origin = Offset(size.width * .5f, size.height * .26f)
        val wash = Brush.radialGradient(
            colors = listOf(shade.copy(alpha = .85f), shade.copy(alpha = 0f)),
            center = origin, radius = radius.coerceAtLeast(1f)
        )
        onDrawBehind {
            drawRect(base)
            translate(left = size.width * .46f * sin(phase), top = size.height * .12f * sin(phase * 2)) {
                drawCircle(wash, radius, origin)
            }
        }
    }
}

@Composable
internal fun PlaybackGlyph(playing: Boolean, motion: Boolean, tint: Color, modifier: Modifier) {
    val label = stringResource(if (playing) R.string.player_pause else R.string.player_play)
    // Keep a single, current TalkBack label throughout the transition.
    Box(modifier.semantics { contentDescription = label }) {
        if (motion) {
            AnimatedContent(playing, transitionSpec = {
                (fadeIn(tween(160)) + scaleIn(tween(210), initialScale = .68f)) togetherWith
                    (fadeOut(tween(105)) + scaleOut(tween(130), targetScale = .72f))
            }, label = "Воспроизведение") { showPause ->
                Icon(if (showPause) Icons.Default.Pause else Icons.Default.PlayArrow, null, Modifier.fillMaxSize(), tint)
            }
        } else {
            Icon(if (playing) Icons.Default.Pause else Icons.Default.PlayArrow, null, Modifier.fillMaxSize(), tint)
        }
    }
}
