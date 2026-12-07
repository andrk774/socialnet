package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.clip
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

@Composable fun NativeMusic(api:SocialnetApi,s:MusicSession,onFull:()->Unit){
 var tab by remember{mutableIntStateOf(0)}
 var toolsMenu by remember{mutableStateOf(false)}
 var cabinet by remember{mutableStateOf(false)}
 var transfer by remember{mutableStateOf(false)}
 var center by remember{mutableStateOf(false)}
 var addTracks by remember{mutableStateOf<List<JSONObject>?>(null)}
 var selecting by remember{mutableStateOf(false)}
 var selected by remember{mutableStateOf(emptySet<String>())}
 var remove by remember{mutableStateOf(false)}
 var changing by remember{mutableStateOf(false)}
 var tracks by remember{mutableStateOf(emptyList<JSONObject>())}
 var query by remember{mutableStateOf("")}
 var error by remember{mutableStateOf("")}
 var busy by remember{mutableStateOf(true)}
 var order by remember{mutableStateOf(MusicOrder.SAVED)}
 val scope=rememberCoroutineScope()
 LaunchedEffect(Unit){try{
  s.activate();val id=api.request("/users/me").getLong("id");var cursor:String?=null
  do{val page=api.request("/users/$id/music?limit=50"+(cursor?.let{"&before=$it"}?:""));tracks=(tracks+page.objectItems()).distinctBy{it.optString("id")};val next=if(page.isNull("next_cursor"))null else page.optString("next_cursor");if(next==cursor)break;cursor=next}while(!cursor.isNullOrEmpty())
 }catch(e:CancellationException){throw e}catch(e:Exception){error=e.message?:"Не удалось загрузить музыку"}finally{busy=false}}
 LaunchedEffect(tab){s.refreshDownloads();selected=emptySet();selecting=false;query=""}
 val library=(tracks+s.downloads+s.cachedTracks).distinctBy{it.optString("id")}
 val source=if(tab==3)s.downloads else tracks
 val shown=musicRows(source,query,order)
 val picked=source.filter{it.optString("id") in selected}
 fun clear(){selecting=false;selected=emptySet()}
 Surface(Modifier.fillMaxSize()){Column{
  MediaTabs(listOf("Главная","Моя музыка","Плейлисты","Скачанное"),tab){if(!changing)tab=it}
  Row(Modifier.fillMaxWidth().padding(horizontal=12.dp),verticalAlignment=Alignment.CenterVertically){
   TextButton(onClick={center=true}){Icon(Icons.Default.Download,null);Spacer(Modifier.width(6.dp));Text("Загрузки"+(s.downloadRows.count{it.active}.takeIf{it>0}?.let{" · $it"}?:""))}
   Spacer(Modifier.weight(1f))
   if(tab!=2)TextButton(onClick={selecting=!selecting;selected=emptySet()},enabled=!changing&&source.isNotEmpty()){Text(if(selecting)"Готово"else "Выбрать")}
  }
  if(tab==2)MusicPlaylists(api,s,library,onFull) else {
   if(selecting)MusicSelectionBar(selected,shown.map{it.getString("id")}.toSet(),changing||s.downloadsBusy,
    onSelectAll={selected=selectVisibleMusic(selected,shown.map{it.getString("id")}.toSet())},onClear={clear()},
    onDownload={s.downloadMany(picked);center=true},onPlaylist={addTracks=picked},onRemove={remove=true})
   if(changing||busy)LinearProgressIndicator(Modifier.fillMaxWidth())
   if(error.isNotBlank())Text(error,Modifier.padding(12.dp),color=MaterialTheme.colorScheme.error)
   LazyColumn(Modifier.weight(1f),contentPadding=PaddingValues(bottom=20.dp)){
    if(tab==0)item{
     Box(Modifier.fillMaxWidth().padding(16.dp).height(220.dp).clip(RoundedCornerShape(24.dp))){
      MixBackdrop(Modifier.fillMaxSize())
      Column(Modifier.align(Alignment.BottomStart).padding(20.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
       Text("Микс по моей музыке",style=MaterialTheme.typography.headlineSmall,color=Color.White)
       Text("Любимые треки в новом порядке",color=Color.White)
       FilledTonalButton(onClick={s.start(library.shuffled(),0);onFull()},enabled=library.isNotEmpty()){
        Icon(Icons.Default.Shuffle,null);Text("Слушать микс",Modifier.padding(start=8.dp))
       }
      }
     }
     NativeMusicDiscovery(api,library,s,onFull)
    }
    item{SocialSearch(query,{query=it},if(tab==3)"Поиск в скачанном"else "Название или исполнитель",Modifier.fillMaxWidth().padding(12.dp))}
    item{Row(Modifier.padding(horizontal=16.dp),verticalAlignment=Alignment.CenterVertically){
     Column(Modifier.weight(1f)){Text(if(tab==3)"Скачанное"else "Мои треки",style=MaterialTheme.typography.titleLarge);Text("${shown.size} треков · ${musicDuration(shown.sumOf{it.optLong("duration_sec")})}",style=MaterialTheme.typography.bodySmall)}
     IconButton(onClick={transfer=true}){Icon(Icons.Default.Download,"Перенос музыки")}
     Box{IconButton(onClick={toolsMenu=true}){Icon(Icons.Default.MoreVert,"Меню медиатеки")};SocialDropdownMenu(toolsMenu,{toolsMenu=false}){
      MusicOrder.entries.forEach{o->SocialDropdownMenuItem(text={Text(if(o==MusicOrder.SAVED)"По добавлению"else o.label)},onClick={order=o;toolsMenu=false})}
      SocialDropdownMenuItem(text={Text("Кабинет артиста")},onClick={toolsMenu=false;cabinet=true})
     }}
    }}
    if(shown.isNotEmpty())item{Row(Modifier.padding(12.dp),horizontalArrangement=Arrangement.spacedBy(8.dp)){
     FilledTonalButton(onClick={s.start(shown,0);onFull()}){Icon(Icons.Default.PlayArrow,null);Text("Слушать всё")}
     OutlinedButton(onClick={s.start(shown.shuffled(),0);onFull()}){Icon(Icons.Default.Shuffle,null);Text("Перемешать")}
    }}
    if(!busy&&shown.isEmpty())item{MediaEmpty(Icons.Default.LibraryMusic,if(query.isNotBlank())"Ничего не найдено"else "Пока нет треков",if(query.isNotBlank())"Попробуйте другое название или исполнителя."else if(tab==3)"Скачайте музыку через меню трека или массовое выделение."else "Перенесите любимую музыку из других сервисов.",if(query.isBlank()&&tab!=3)"Перенести музыку"else null){transfer=true}}
    itemsIndexed(shown,key={_,t->t.getString("id")}){i,t->MusicLibraryRow(api,s,t,selecting,t.getString("id") in selected,
     onSelect={selecting=true;selected=toggleMusicSelection(selected,t.getString("id"))},
     onPlay={s.start(shown,i);onFull()},onPlaylist={addTracks=listOf(t)},enabled=!changing)}
   }
  }
 }}
 if(center)MusicDownloadCenter(s){center=false}
 if(transfer)MusicTransfer(api){transfer=false;tab=1}
 if(cabinet)ArtistCabinet(api){cabinet=false}
 addTracks?.let{PlayerPlaylistDialog(api,it){addTracks=null}}
 if(remove)AlertDialog(onDismissRequest={if(!changing)remove=false},title={Text(if(tab==3)"Удалить скачанные файлы?"else "Убрать из моей музыки?")},text={Text("Выбрано: ${picked.size}. "+if(tab==3)"Записи на сервере и плейлисты сохранятся."else "Скачанные файлы и плейлисты сохранятся.")},confirmButton={TextButton(enabled=!changing&&!s.downloadsBusy,onClick={
  if(tab==3){s.removeDownloads(picked);remove=false;clear();center=true}else{
   changing=true;error="";val targets=picked.toList();scope.launch{val completed=mutableSetOf<String>();try{
    for(t in targets){val id=t.getString("id");api.update("/tracks/$id/my-music",JSONObject(),"DELETE");completed.add(id);tracks=tracks.filter{it.optString("id")!=id};s.libraryRemoved(setOf(id))}
    clear()
   }catch(e:CancellationException){throw e}catch(e:Exception){selected=selected-completed;error="Убрано ${completed.size} из ${targets.size}. "+(e.message?:"Не удалось завершить. Повторите для оставшихся треков.")}finally{changing=false;remove=false}}
  }
 }){Text("Убрать")}},dismissButton={TextButton(enabled=!changing,onClick={remove=false}){Text("Отмена")}})
}
