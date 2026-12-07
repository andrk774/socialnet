package com.socialnet.mobile
import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.*
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import kotlin.math.*
@Composable fun MixBackdrop(modifier:Modifier,light:Boolean=false){
 val transition=rememberInfiniteTransition(label="mix")
 val phase by transition.animateFloat(0f,6.283185f,infiniteRepeatable(tween(8000,easing=LinearEasing)),label="flow")
 Canvas(modifier){
 drawRect(if(light)Color.White else Color(0xFF258CFC))
 val pink=Color(0xFFF332ED)
 for(i in 0..60){val x=size.width*i/60f;val wave=sin(i*.10f+phase)*.16f+sin(i*.23f-phase)*.06f;val y=size.height*((if(light).8f else .46f)+wave)
 drawRect(Brush.verticalGradient(listOf(Color.Transparent,pink.copy(alpha=.65f),pink),startY=(y-size.height*.28f).coerceAtLeast(0f),endY=(y+size.height*.12f)),Offset(x-size.width/120f,0f),Size(size.width/60f+1,size.height))
 }
 }
}
