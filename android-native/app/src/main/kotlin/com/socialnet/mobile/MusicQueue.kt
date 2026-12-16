package com.socialnet.mobile

import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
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
@Composable fun MusicQueue(s:MusicSession,api:SocialnetApi,state:LazyListState){
 val step=with(LocalDensity.current){64.dp.toPx()};var dragging by remember{mutableIntStateOf(-1)};var offset by remember{mutableFloatStateOf(0f)}
 LazyColumn(Modifier.fillMaxSize(),state=state){itemsIndexed(s.queue){i,t->
 val shade by androidx.compose.animation.animateColorAsState(if(i==dragging)Color.White.copy(alpha=.18f) else Color.Transparent,label="Позиция в очереди")
 Row(Modifier.fillMaxWidth().height(64.dp).background(shade),verticalAlignment=Alignment.CenterVertically){
 Box(Modifier.size(48.dp).clickable{s.start(s.queue,i)},contentAlignment=Alignment.Center){Cover(api,t,Modifier.fillMaxSize());if(i==s.index)Icon(if(s.playing)Icons.Default.GraphicEq else Icons.Default.Pause,"Текущий трек",tint=Color.White)}
 Spacer(Modifier.width(12.dp))
 Column(Modifier.weight(1f)){Text(t.optString("title"),maxLines=1,overflow=TextOverflow.Ellipsis,color=Color.White);Text(t.optString("artist"),maxLines=1,overflow=TextOverflow.Ellipsis,color=Color.LightGray,style=MaterialTheme.typography.bodySmall)}
 IconButton(onClick={s.moveTrack(i,i-1)},enabled=i>0){Icon(Icons.Default.KeyboardArrowUp,"Поднять трек ${i+1}",tint=Color.LightGray)}
 IconButton(onClick={s.removeTrack(i)}){Icon(Icons.Default.Close,"Удалить трек ${i+1} из очереди",tint=Color.LightGray)}
 Box(Modifier.size(48.dp).pointerInput(step){detectDragGesturesAfterLongPress(onDragStart={dragging=i;offset=0f},onDragEnd={dragging=-1;offset=0f},onDragCancel={dragging=-1;offset=0f}){change,amount->change.consume();offset+=amount.y;if(dragging in s.queue.indices&&kotlin.math.abs(offset)>=step){val direction=if(offset>0)1 else -1;val target=(dragging+direction).coerceIn(0,s.queue.lastIndex);if(target!=dragging){s.moveTrack(dragging,target);dragging=target};offset=0f}}},contentAlignment=Alignment.Center){Icon(Icons.Default.DragHandle,"Удерживайте для перемещения",tint=Color.LightGray)}
 }}
}
}
