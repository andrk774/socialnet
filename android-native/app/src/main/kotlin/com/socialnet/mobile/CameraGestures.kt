package com.socialnet.mobile

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp
import kotlin.math.*

internal fun Modifier.shotGestures(
    session:StoryCameraSession,mode:ShootMode,change:(ShootMode)->Unit,tap:(CameraPoint)->Unit
)=pointerInput(session,mode) {
    awaitEachGesture {
        val first=awaitFirstDown(requireUnconsumed=false)
        val start=first.position
        var end=start
        var pinched=false
        var moved=false
        do {
            val e=awaitPointerEvent()
            if(e.changes.size>1)pinched=true
            if(pinched) {
                val scale=e.calculateZoom()
                if(scale.isFinite() && scale>0 && scale!=1f)session.changeZoom(session.zoom*scale)
            }else{
                end=e.changes.first().position
                if((end-start).getDistance()>viewConfiguration.touchSlop)moved=true
            }
            e.changes.forEach{it.consume()}
        }while(e.changes.any{it.pressed})
        if(!pinched) {
            val delta=end-start
            if(!moved)tap(CameraPoint((end.x/size.width).coerceIn(0f,1f),(end.y/size.height).coerceIn(0f,1f)))
            else if(!session.filming)change(mode.swipe(delta.x,delta.y,44.dp.toPx()))
        }
    }
}

@Composable internal fun FocusOverlay(
    faces:List<StoryFace>,manual:CameraPoint?,grid:Boolean,modifier:Modifier
){
    Canvas(modifier){
        if(grid)for(i in 1..2){
            val x=size.width*i/3
            val y=size.height*i/3
            drawLine(Color.White.copy(.38f),Offset(x,0f),Offset(x,size.height),1.dp.toPx())
            drawLine(Color.White.copy(.38f),Offset(0f,y),Offset(size.width,y),1.dp.toPx())
        }
        fun brackets(x:Float,y:Float,side:Float,color:Color) {
            val half=min(side*.5f,min(size.width,size.height)*.48f)
            val cx=(x*size.width).coerceIn(half,size.width-half)
            val cy=(y*size.height).coerceIn(half,size.height-half)
            val arm=half*.42f
            for(dx in listOf(-1,1))for(dy in listOf(-1,1)){
                val p=Offset(cx+dx*half,cy+dy*half)
                for(edge in listOf(p-Offset(dx*arm,0f),p-Offset(0f,dy*arm))){
                    drawLine(Color.Black.copy(.22f),p,edge,3.dp.toPx(),StrokeCap.Round)
                    drawLine(color,p,edge,1.6.dp.toPx(),StrokeCap.Round)
                }
            }
        }
        if(manual!=null)brackets(manual.x,manual.y,78.dp.toPx(),Color(0xFFFFD966))
        else for(face in faces.take(5)){
            val side=face.width*size.width
            brackets(face.x,face.y+.12f*side/size.height,max(42.dp.toPx(),side*1.1f),Color.White)
        }
    }
}
