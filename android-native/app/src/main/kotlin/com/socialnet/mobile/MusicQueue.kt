package com.socialnet.mobile

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.zIndex
import kotlin.math.abs
import kotlin.math.roundToInt
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.background
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.clickable
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.json.JSONObject

@Composable fun TrackQueueActions(s:MusicSession,track:JSONObject){var open by remember{mutableStateOf(false)};Box{
 IconButton(onClick={open=true}){Icon(Icons.Default.MoreVert,"Действия с треком")}
 SocialDropdownMenu(open,{open=false}){
 SocialDropdownMenuItem(text={Text("Играть следующим")},leadingIcon={Icon(Icons.Default.PlaylistPlay,null)},onClick={s.enqueue(track,true);open=false})
 SocialDropdownMenuItem(text={Text("Добавить в очередь")},leadingIcon={Icon(Icons.Default.QueueMusic,null)},onClick={s.enqueue(track);open=false})
 }
}}
internal fun dragDestination(from:Int, delta:Float, row:Float, last:Int):Int =
 (from + (delta / row).roundToInt()).coerceIn(0, last)

@Composable fun MusicQueue(s:MusicSession,api:SocialnetApi,state:LazyListState){
 val step=with(LocalDensity.current){64.dp.roundToPx().toFloat()}
 var dragging by remember { mutableIntStateOf(-1) }
 var offset by remember { mutableFloatStateOf(0f) }
 var finger by remember { mutableFloatStateOf(0f) }
 fun move(delta:Float) {
  if (dragging !in s.queue.indices) return
  val distance=(offset + delta).coerceIn(-dragging*step,(s.queue.lastIndex-dragging)*step)
  val target=dragDestination(dragging,distance,step,s.queue.lastIndex)
  offset=distance-(target-dragging)*step
  if(target!=dragging) {
   s.moveTrack(dragging,target)
   dragging=target
  }
 }
 // Track the gesture on the list, so it survives recycling the original row.
 LaunchedEffect(dragging>=0,step,state) {
  if(dragging<0)return@LaunchedEffect
  while(dragging>=0){
   withFrameNanos { }
   val height=state.layoutInfo.viewportEndOffset
   val edge=minOf(step,height/3f)
   val speed=when{
    finger<edge -> finger-edge
    finger>height-edge -> finger-(height-edge)
    else -> 0f
   }
   if(speed!=0f)move(state.scrollBy(speed.coerceIn(-step,step)*.1f))
  }
 }
 val layoutDirection=LocalLayoutDirection.current
 val reorder=Modifier.pointerInput(s,state,step,layoutDirection){
  awaitEachGesture {
   val down=awaitFirstDown(requireUnconsumed=false,pass=PointerEventPass.Initial)
   val x=if(layoutDirection==LayoutDirection.Rtl)down.position.x else size.width-down.position.x
   if(x>48.dp.toPx())return@awaitEachGesture
   val row=state.layoutInfo.visibleItemsInfo.firstOrNull {
    down.position.y>=it.offset && down.position.y<it.offset+it.size
   } ?: return@awaitEachGesture
   try {
    while(true){
     val event=awaitPointerEvent(PointerEventPass.Initial)
     val point=event.changes.singleOrNull()?.takeIf{it.id==down.id && it.pressed && !it.isConsumed} ?: break
     val d=point.position-down.position
     if(dragging<0){
      if(abs(d.x)>viewConfiguration.touchSlop && abs(d.x)>abs(d.y))break
      if(abs(d.y)<=viewConfiguration.touchSlop)continue
      dragging=row.index
      move(d.y)
     }else move(point.position.y-point.previousPosition.y)
     finger=point.position.y
     point.consume()
    }
   }finally{dragging=-1;offset=0f}
  }
 }
 LazyColumn(Modifier.fillMaxSize().then(reorder),state=state){itemsIndexed(s.queue){i,t->
 val shade by androidx.compose.animation.animateColorAsState(if(i==dragging)Color.White.copy(alpha=.18f) else Color.Transparent,label="Позиция в очереди")
 Row(Modifier.fillMaxWidth().height(64.dp).zIndex(if(i==dragging)1f else 0f).graphicsLayer { translationY=if(i==dragging)offset else 0f }.background(shade),verticalAlignment=Alignment.CenterVertically){
 Box(Modifier.size(48.dp).clickable{s.start(s.queue,i)},contentAlignment=Alignment.Center){Cover(api,t,Modifier.fillMaxSize());if(i==s.index)Icon(if(s.playing)Icons.Default.GraphicEq else Icons.Default.Pause,"Текущий трек",tint=Color.White)}
 Spacer(Modifier.width(12.dp))
 Column(Modifier.weight(1f)){Text(t.optString("title"),maxLines=1,overflow=TextOverflow.Ellipsis,color=Color.White);Text(t.optString("artist"),maxLines=1,overflow=TextOverflow.Ellipsis,color=Color.LightGray,style=MaterialTheme.typography.bodySmall)}
 IconButton(onClick={s.moveTrack(i,i-1)},enabled=i>0){Icon(Icons.Default.KeyboardArrowUp,"Поднять трек ${i+1}",tint=Color.LightGray)}
 IconButton(onClick={s.removeTrack(i)}){Icon(Icons.Default.Close,"Удалить трек ${i+1} из очереди",tint=Color.LightGray)}
 Box(Modifier.size(48.dp),contentAlignment=Alignment.Center){Icon(Icons.Default.DragHandle,"Перетащите для перемещения",tint=Color.LightGray)}
 }}
}
}
