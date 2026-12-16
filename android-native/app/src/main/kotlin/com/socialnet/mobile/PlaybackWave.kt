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
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.*
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.dp
import kotlin.math.*

/** Null spectrum means decorative mode. Measured silence is drawn flat, never simulated. */
@Composable fun PlaybackWave(playing:Boolean,modifier:Modifier=Modifier,progress:Float=0f,
    onSeek:((Float)->Unit)?=null,color:Color=Color(0xFF65E5A5),spectrum:MusicSpectrum?=null,
    showSpectrum:Boolean=false,amplitudeScale:Float=1f,bassGain:Float=1f,visualStyle:String=if(showSpectrum)"spectrum" else "wave",frequencyScale:Float=1f,hapticSeek:Boolean=true) {
    val view=LocalView.current
    val haptics by rememberUpdatedState(hapticSeek)
    val waveColor by animateColorAsState(color,tween(650),label="wave color")
    val playedColor=androidx.compose.ui.graphics.lerp(waveColor,Color.White,.45f)
    val seek by rememberUpdatedState(onSeek)
    fun commitSeek(value:Float){seek?.let{it(value.coerceIn(0f,1f));if(haptics)view.performHapticFeedback(android.view.HapticFeedbackConstants.CLOCK_TICK)}}
    var dragging by remember { mutableStateOf<Float?>(null) }
    val fraction=dragging?:progress.coerceIn(0f,1f)
    val measured=spectrum?.let { (it.bass*bassGain*.7f+it.level*.3f+it.beat*.16f).coerceIn(0f,1f) }?:1f
    val amplitude by animateFloatAsState(if(playing)measured else 0f,tween(if(playing)80 else 400),label="wave amplitude")
    var phase by remember { mutableFloatStateOf(0f) }
    LaunchedEffect(playing,visualStyle) { if(playing&&visualStyle!="line"&&android.animation.ValueAnimator.areAnimatorsEnabled()){var last=0L;while(true){withFrameNanos{now->if(last!=0L)phase=(phase+(now-last)/1e9f*1.5f)%(2*PI.toFloat());last=now}}} }
    Canvas(modifier.semantics {
        contentDescription=if(onSeek==null)"Предпросмотр анимации"else "Позиция воспроизведения"
        progressBarRangeInfo=ProgressBarRangeInfo(fraction,0f..1f)
        if(onSeek!=null)setProgress{commitSeek(it);true}
    }.pointerInput(onSeek!=null){if(onSeek!=null)detectTapGestures{commitSeek(it.x/size.width.coerceAtLeast(1))}}
     .pointerInput(onSeek!=null){if(onSeek!=null)detectHorizontalDragGestures(
         onDragStart={dragging=(it.x/size.width.coerceAtLeast(1)).coerceIn(0f,1f)},
         onDragEnd={dragging?.let{commitSeek(it)};dragging=null},onDragCancel={dragging=null}
     ){change,_->change.consume();dragging=(change.position.x/size.width.coerceAtLeast(1)).coerceIn(0f,1f)}}) {
        if(visualStyle in listOf("line","glow","gradient")) {
            val center=size.height/2
            val thickness=if(visualStyle=="line")3.dp.toPx() else 6.dp.toPx()
            drawLine(waveColor.copy(alpha=.22f),Offset(0f,center),Offset(size.width,center),thickness,StrokeCap.Round)
            if(visualStyle=="gradient")drawLine(Brush.horizontalGradient(listOf(waveColor,Color(0xFFB49BFF),Color(0xFFFFD45B))),Offset(0f,center),Offset(size.width*fraction,center),thickness,StrokeCap.Round)
            else drawLine(playedColor,Offset(0f,center),Offset(size.width*fraction,center),thickness,StrokeCap.Round)
            val thumb=Offset((size.width*fraction).coerceIn(6.dp.toPx(),(size.width-6.dp.toPx()).coerceAtLeast(6.dp.toPx())),center)
            if(visualStyle=="glow")for(layer in 1..4)drawCircle(playedColor.copy(alpha=.045f),radius=(6+layer*3).dp.toPx(),center=thumb)
            drawCircle(playedColor,6.dp.toPx(),thumb)
        } else if(visualStyle=="spectrum") {
            val values=spectrum?.bands?:List(32){i->(.2f+.6f*abs(sin(phase*2+i*.7f)))}
            val width=size.width/values.size.coerceAtLeast(1)
            values.forEachIndexed { i,value->
                val height=(if(playing)value*amplitudeScale else 0f).coerceIn(0f,1f)*(size.height-4.dp.toPx())
                val left=i*width+1.dp.toPx();val barWidth=(width-2.dp.toPx()).coerceAtLeast(1f)
                val top=(size.height-height.coerceAtLeast(2.dp.toPx()))/2
                drawRoundRect(waveColor.copy(alpha=.6f),Offset(left,top),Size(barWidth,height.coerceAtLeast(2.dp.toPx())),CornerRadius(2.dp.toPx()))
                clipRect(right=size.width*fraction){drawRoundRect(playedColor,Offset(left,top),Size(barWidth,height.coerceAtLeast(2.dp.toPx())),CornerRadius(2.dp.toPx()))}
            }
        } else repeat(3) { layer->
            val path=Path()
            for(i in 0..160) {
                val x=i/160f;val envelope=sin(PI*x).toFloat().pow(1.4f)
                val pulse=if(visualStyle=="pulse").3f+.7f*abs(sin(phase*2))else if(spectrum==null).7f+.3f*sin(phase*.8f+layer)else 1f
                val gain=(amplitude*amplitudeScale*.32f).coerceIn(0f,.45f)
                val y=size.height/2+sin(x*PI.toFloat()*4*frequencyScale.coerceIn(.5f,3f)-phase+layer*.65f)*size.height*gain*envelope*pulse
                if(i==0)path.moveTo(x*size.width,y)else path.lineTo(x*size.width,y)
            }
            drawPath(path,waveColor.copy(alpha=.25f+layer*.25f),style=Stroke((2+layer).dp.toPx(),cap=StrokeCap.Round))
            clipRect(right=size.width*fraction){drawPath(path,playedColor.copy(alpha=.35f+layer*.25f),style=Stroke((2+layer).dp.toPx(),cap=StrokeCap.Round))}
        }
    }
}
