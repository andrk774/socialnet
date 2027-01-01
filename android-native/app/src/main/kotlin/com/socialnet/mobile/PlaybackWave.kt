package com.socialnet.mobile

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.*
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.platform.LocalView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.ui.unit.dp
import kotlin.math.*

/** Null spectrum means decorative mode. Measured silence is drawn flat, never simulated. */
@Composable fun PlaybackWave(playing:Boolean,modifier:Modifier=Modifier,progress:Float=0f,
    onSeek:((Float)->Unit)?=null,color:Color=Color(0xFF65E5A5),spectrum:MusicSpectrum?=null,
    showSpectrum:Boolean=false,amplitudeScale:Float=1f,bassGain:Float=1f,visualStyle:String=if(showSpectrum)"spectrum" else "wave",frequencyScale:Float=1f,hapticSeek:Boolean=true,
    showMarker:Boolean=true, compact:Boolean=false, previewOnly:Boolean=false,
    onPreview: ((Float?) -> Unit)? = null) {
    val view=LocalView.current
    val lifecycle by LocalLifecycleOwner.current.lifecycle.currentStateFlow.collectAsState()
    val moving=playing && lifecycle.isAtLeast(Lifecycle.State.RESUMED) &&
        android.animation.ValueAnimator.areAnimatorsEnabled() &&
        !view.context.getSystemService(android.os.PowerManager::class.java).isPowerSaveMode
    val haptics by rememberUpdatedState(hapticSeek)
    val waveColor by animateColorAsState(color,tween(650),label="wave color")
    val playedColor = if (compact && waveColor.luminance() < .2f) waveColor
        else androidx.compose.ui.graphics.lerp(waveColor, Color.White, .45f)
    val seek by rememberUpdatedState(onSeek)
    val preview by rememberUpdatedState(onPreview)
    val seekLabel = stringResource(R.string.player_seek)
    val curve = remember { Path() }
    fun commitSeek(value:Float){seek?.let{it(value.coerceIn(0f,1f));if(haptics)view.performHapticFeedback(android.view.HapticFeedbackConstants.CLOCK_TICK)}}
    var dragging by remember(onSeek != null) { mutableStateOf<Float?>(null) }
    fun dragTo(x: Float?) {
        dragging = x?.coerceIn(0f, 1f)
        preview?.invoke(dragging)
    }
    val fraction=dragging?:progress.coerceIn(0f,1f)
    val measured=spectrum?.let { (it.bass*bassGain*.7f+it.level*.3f+it.beat*.16f).coerceIn(0f,1f) }?:1f
    // Freeze phase on pause. Preserve the measured signal, including silence.
    val amplitude by animateFloatAsState(measured, tween(80), label="wave amplitude")
    var phase by remember { mutableFloatStateOf(0f) }
    LaunchedEffect(moving,visualStyle) {
        if (!moving || visualStyle=="line") return@LaunchedEffect
        var last=0L
        while(true) withFrameNanos { now ->
            if(last!=0L)phase=(phase+(now-last)/1e9f*1.5f)%(2*PI.toFloat())
            last=now
        }
    }
    Canvas(modifier.semantics {
        contentDescription=if(previewOnly)"Предпросмотр анимации" else seekLabel
        stateDescription=playerStyleNames[visualStyle].orEmpty()
        if(onSeek==null && !previewOnly) disabled()
        progressBarRangeInfo=ProgressBarRangeInfo(fraction,0f..1f)
        if(onSeek!=null)setProgress{commitSeek(it);true}
    }.pointerInput(onSeek!=null){if(onSeek!=null)detectTapGestures{commitSeek(it.x/size.width.coerceAtLeast(1))}}
     .pointerInput(onSeek!=null){if(onSeek!=null)detectHorizontalDragGestures(
         onDragStart={dragTo(it.x / size.width.coerceAtLeast(1))},
         onDragEnd={dragging?.let(::commitSeek);dragTo(null)},onDragCancel={dragTo(null)}
     ){change,_->change.consume();dragTo(change.position.x / size.width.coerceAtLeast(1))}}) {
        if(visualStyle=="line" || visualStyle=="glow" || visualStyle=="gradient") {
            val center=size.height/2
            val thickness=if(visualStyle=="line")3.dp.toPx() else 6.dp.toPx()
            drawLine(waveColor.copy(alpha=.22f),Offset(0f,center),Offset(size.width,center),thickness,StrokeCap.Round)
            if(visualStyle=="gradient")drawLine(Brush.horizontalGradient(0f to waveColor,(.5f+.25f*sin(phase)) to Color(0xFFB49BFF),1f to Color(0xFFFFD45B)),Offset(0f,center),Offset(size.width*fraction,center),thickness,StrokeCap.Round)
            else drawLine(playedColor,Offset(0f,center),Offset(size.width*fraction,center),thickness,StrokeCap.Round)
            val thumb=Offset((size.width*fraction).coerceIn(6.dp.toPx(),(size.width-6.dp.toPx()).coerceAtLeast(6.dp.toPx())),center)
            if(visualStyle=="glow")for(layer in 1..(if(compact) 2 else 4))drawCircle(playedColor.copy(alpha=.045f),radius=(6+layer*(3f+sin(phase))).dp.toPx(),center=thumb)
            drawCircle(playedColor,if(dragging == null) 6.dp.toPx() else 8.dp.toPx(),thumb)
        } else if(visualStyle=="spectrum") {
            val count = spectrum?.bands?.size ?: 32
            val width = size.width / count.coerceAtLeast(1)
            val barWidth = (width - 2.dp.toPx()).coerceAtLeast(1f)
            val minHeight = 2.dp.toPx()
            repeat(count) { i ->
                val value = spectrum?.bands?.get(i) ?: (.2f + .6f * abs(sin(phase * 2 + i * .7f)))
                val height = ((value * amplitudeScale).coerceIn(0f, 1f) *
                    (size.height - 4.dp.toPx())).coerceAtLeast(minHeight)
                val start = Offset(i * width + 1.dp.toPx(), (size.height - height) / 2)
                val bar = Size(barWidth, height)
                val corners = CornerRadius(barWidth / 2)
                drawRoundRect(waveColor.copy(alpha = .45f), start, bar, corners)
                clipRect(right = size.width * fraction) { drawRoundRect(playedColor, start, bar, corners) }
            }
        } else {
            val gain = (amplitude * amplitudeScale * .34f).coerceIn(0f, .45f)
            val frequency = PI.toFloat() * 4 * frequencyScale.coerceIn(.5f, 3f)
            val center = size.height / 2
            repeat(3) { layer ->
                curve.reset()
                val pulse = when {
                    visualStyle == "pulse" -> .3f + .7f * abs(sin(phase * 2))
                    spectrum == null -> .7f + .3f * sin(phase + layer)
                    else -> 1f
                }
                val height = size.height * gain * pulse
                for (i in 0..120) {
                    val x = i / 120f
                    val envelope = sin(PI * x).toFloat().coerceAtLeast(0f)
                    val y = center + sin(x * frequency - phase + layer * .75f) * height * envelope
                    if (i == 0) curve.moveTo(0f, y) else curve.lineTo(x * size.width, y)
                }
                val stroke = Stroke((1.4f + layer * .8f).dp.toPx(), cap = StrokeCap.Round)
                drawPath(curve, waveColor.copy(alpha = .16f + layer * .13f), style = stroke)
                clipRect(right = size.width * fraction) {
                    drawPath(curve, playedColor.copy(alpha = .36f + layer * .3f), style = stroke)
                }
            }
        }
        // Keep the seek position visible even when audio analysis reports silence.
        if (waveMarkerVisible(visualStyle, showMarker)) {
            val radius = if (compact) 3.dp.toPx() else if (dragging == null) 4.dp.toPx() else 6.dp.toPx()
            val inset = min(radius, size.width / 2)
            val x = (size.width * fraction).coerceIn(inset, size.width - inset)
            val center = Offset(x, size.height / 2)
            val half = size.height * if (dragging == null) .32f else .44f
            drawLine(playedColor, center.copy(y = center.y - half), center.copy(y = center.y + half),
                2.dp.toPx(), StrokeCap.Round)
            drawCircle(playedColor.copy(alpha = .22f), radius * 2.3f, center)
            drawCircle(Color.White, radius, center)
        }
    }
}
