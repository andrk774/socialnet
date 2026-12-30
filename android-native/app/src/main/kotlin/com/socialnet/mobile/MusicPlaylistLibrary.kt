package com.socialnet.mobile

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import sh.calvin.reorderable.ReorderableItem
import sh.calvin.reorderable.rememberReorderableLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.res.stringResource
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

@Composable fun MusicPlaylists(api:SocialnetApi,s:MusicSession,library:List<JSONObject>,query:String="",onPlaylistChanged:(Boolean)->Unit={},onFull:()->Unit){
 var lists by remember{mutableStateOf(emptyList<JSONObject>())}
 var playlist by remember{mutableStateOf<JSONObject?>(null)}
 var busy by remember{mutableStateOf(false)}
 var error by remember{mutableStateOf("")}
 var notice by remember{mutableStateOf("")}
 var dialog by remember{mutableStateOf("")}
 var title by remember{mutableStateOf("")}
 var order by remember{mutableStateOf(MusicOrder.SAVED)}
 var sorting by remember{mutableStateOf(false)}
 var selecting by remember{mutableStateOf(false)}
 var selected by remember{mutableStateOf(emptySet<String>())}
 var removeIds by remember{mutableStateOf(emptySet<String>())}
 var addTracks by remember{mutableStateOf<List<JSONObject>?>(null)}
 var center by remember{mutableStateOf(false)}
 val scope=rememberCoroutineScope()
 suspend fun refresh(){val me=api.request("/users/me").getLong("id");lists=api.request("/users/$me/playlists").objectItems()}
 suspend fun reload(id:Long){playlist=api.request("/playlists/$id")}
 fun clear(){selecting=false;selected=emptySet()}
 fun action(block:suspend()->Unit){if(busy)return;busy=true;error="";notice="";scope.launch{try{block()}catch(e:CancellationException){throw e}catch(e:Exception){error=if(e is ApiFailure&&e.status==428)"Подтвердите актуальные условия в своём аккаунте на сайте SocialNet."else e.message?:"Не удалось изменить плейлист"}finally{busy=false}}}
 fun saveOrder(p:JSONObject,ids:List<String>){val expected=p.objectItems("tracks").map{it.getString("id")};action{
  try{api.update("/playlists/${p.getLong("id")}/order",JSONObject().put("expected_ids",JSONArray(expected)).put("track_ids",JSONArray(ids)),"PATCH")}
  catch(e:ApiFailure){if(e.status==409){reload(p.getLong("id"));order=MusicOrder.SAVED;error="Плейлист изменился на другом устройстве. Загружена актуальная версия — повторите перестановку.";return@action};throw e}
  reload(p.getLong("id"));order=MusicOrder.SAVED;notice="Порядок сохранён"
 }}
 LaunchedEffect(Unit){action{refresh()}}
 LaunchedEffect(playlist?.optLong("id")){onPlaylistChanged(playlist!=null);order=MusicOrder.SAVED;clear()}
 BackHandler(playlist!=null&&dialog.isEmpty()&&!selecting&&!busy){playlist=null}
 Column(Modifier.fillMaxSize()){
  Row(Modifier.fillMaxWidth().padding(horizontal=8.dp),verticalAlignment=Alignment.CenterVertically){
   if(playlist!=null)IconButton(onClick={playlist=null},enabled=!busy){Icon(Icons.Default.ArrowBack,"К списку плейлистов")}
   Text(playlist?.optString("title")?:"Плейлисты",Modifier.weight(1f),style=MaterialTheme.typography.titleLarge,maxLines=2)
   IconButton(onClick={title=playlist?.optString("title").orEmpty();dialog="edit"},enabled=!busy){Icon(if(playlist==null)Icons.Default.Add else Icons.Default.Edit,"Создать или переименовать плейлист")}
   if(playlist!=null)IconButton(onClick={dialog="delete"},enabled=!busy){Icon(Icons.Default.Delete,"Удалить плейлист")}
  }
  if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
  if(error.isNotEmpty())Text(error,Modifier.padding(12.dp),color=MaterialTheme.colorScheme.error)
  if(notice.isNotEmpty())Text(notice,Modifier.padding(horizontal=12.dp),color=MaterialTheme.colorScheme.primary)
  val p=playlist
  if(p==null){
   val filtered=lists.filter{it.optString("title").contains(query.trim(),ignoreCase=true)}
   if(!busy && lists.isNotEmpty() && filtered.isEmpty())Text(stringResource(R.string.library_playlist_none),Modifier.padding(16.dp))
   if(lists.isEmpty()&&!busy)Text("Создайте плейлист кнопкой +",Modifier.padding(16.dp))
   TextButton(onClick={action{refresh()}},enabled=!busy){Text("Обновить список")}
   LazyColumn(Modifier.weight(1f)){items(filtered,key={it.getLong("id")}){item->ListItem(headlineContent={Text(item.optString("title"))},supportingContent={Text("${item.optInt("track_count")} треков")},leadingContent={Icon(Icons.Default.QueueMusic,null)},modifier=Modifier.clickable(enabled=!busy){action{reload(item.getLong("id"))}})}}
  }else{
   val tracks=p.objectItems("tracks");val shown=musicRows(tracks,query,order);val picked=tracks.filter{it.getString("id") in selected}
   Text("${tracks.size} треков · ${musicDuration(tracks.sumOf{it.optLong("duration_sec")})} · скачано ${tracks.count{s.downloaded(it)}}",Modifier.padding(horizontal=12.dp),style=MaterialTheme.typography.bodySmall)
   Row(Modifier.padding(horizontal=8.dp),verticalAlignment=Alignment.CenterVertically){
    IconButton(onClick={s.start(shown,0,source=p.optString("title"));onFull()},enabled=shown.isNotEmpty()){Icon(Icons.Default.PlayArrow,"Слушать найденные треки")}
    IconButton(onClick={s.downloadMany(tracks);center=true},enabled=tracks.isNotEmpty()&&!s.downloadsBusy){Icon(Icons.Default.Download,"Скачать весь плейлист")}
    IconButton(onClick={dialog="add"},enabled=!busy){Icon(Icons.Default.PlaylistAdd,"Добавить треки из медиатеки")}
    IconButton(onClick={selecting=!selecting;selected=emptySet()},enabled=!busy){Icon(Icons.Default.Checklist,"Выбрать несколько треков")}
    Box{IconButton(onClick={sorting=true},enabled=!busy){Icon(Icons.Default.Sort,"Сортировка")};SocialDropdownMenu(sorting,{sorting=false}){MusicOrder.entries.forEach{o->SocialDropdownMenuItem(text={Text(o.label)},onClick={order=o;sorting=false})}}}
    IconButton(onClick={action{reload(p.getLong("id"));clear()}},enabled=!busy){Icon(Icons.Default.Refresh,"Обновить плейлист")}
   }
   if(order!=MusicOrder.SAVED)TextButton(onClick={saveOrder(p,musicRows(tracks,"",order).map{it.getString("id")})},enabled=!busy&&query.isBlank()){Text("Сохранить этот порядок")}
   if(query.isNotBlank())Text("Найдено ${shown.size} из ${tracks.size}",Modifier.padding(horizontal=12.dp),style=MaterialTheme.typography.bodySmall)
   if(selecting)MusicSelectionBar(selected,shown.map{it.getString("id")}.toSet(),busy||s.downloadsBusy,
    onSelectAll={selected=selectVisibleMusic(selected,shown.map{it.getString("id")}.toSet())},onClear={clear()},
    onDownload={s.downloadMany(picked);center=true},onPlaylist={addTracks=picked},onRemove={removeIds=selected;dialog="remove"})
   if(shown.isEmpty()&&!busy)Text(if(query.isEmpty())"Добавьте треки из вашей музыки"else "Ничего не найдено",Modifier.padding(16.dp))
   val canDrag = !busy && !selecting && query.isBlank() && order==MusicOrder.SAVED
   var preview by remember(p, query, order, busy, selecting){mutableStateOf<List<JSONObject>?>(null)}
   val rows=preview ?: shown
   val listState=rememberLazyListState()
   val reorder=rememberReorderableLazyListState(listState){from,to->
    if(canDrag) {
     val current=preview ?: shown
     if(from.index in current.indices && to.index in current.indices)
      preview=current.toMutableList().apply { add(to.index,removeAt(from.index)) }
    }
   }
   LazyColumn(Modifier.weight(1f),state=listState){itemsIndexed(rows,key={_,t->t.getString("id")}){i,t->
    val id=t.getString("id");val movable=query.isBlank()&&order==MusicOrder.SAVED
    ReorderableItem(reorder,key=id,enabled=canDrag) {
     Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
      if(canDrag && rows.size>1) Icon(Icons.Default.DragHandle,"Переместить трек",Modifier.size(44.dp)
       .draggableHandle(onDragStopped={
        val ids=preview?.map{it.getString("id")}
        preview=null
        if(canDrag && ids!=null && ids!=tracks.map{it.getString("id")})saveOrder(p,ids)
       }).padding(10.dp))
      Box(Modifier.weight(1f)) {
    MusicLibraryRow(api,s,t,selecting,id in selected,
     onSelect={selecting=true;selected=toggleMusicSelection(selected,id)},onPlay={s.start(shown,i,source=p.optString("title"));onFull()},onPlaylist={addTracks=listOf(t)},
     onRemove={removeIds=setOf(id);dialog="remove"},
     moveUp=if(movable&&i>0)({saveOrder(p,moveMusic(tracks.map{it.getString("id")},id,-1))})else null,
     moveDown=if(movable&&i<shown.lastIndex)({saveOrder(p,moveMusic(tracks.map{it.getString("id")},id,1))})else null,enabled=!busy)
      }
     }
    }
   }}
  }
 }
 if(center)MusicDownloadCenter(s){center=false}
 addTracks?.let{PlayerPlaylistDialog(api,it){addTracks=null;playlist?.let{p->action{reload(p.getLong("id"));refresh()}}}}
 if(dialog.isNotEmpty())AlertDialog(onDismissRequest={if(!busy)dialog=""},title={Text(when(dialog){"edit"->if(playlist==null)"Новый плейлист"else "Название плейлиста";"delete"->"Удалить плейлист?";"remove"->"Убрать выбранные треки?";else->"Добавить треки"})},text={Column{
  if(error.isNotEmpty())Text(error,color=MaterialTheme.colorScheme.error)
  if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
  when(dialog){
   "edit"->SocialTextField(title,{title=it.take(100)},enabled=!busy,singleLine=true,label={Text("Название")})
   "delete"->Text("Треки останутся в вашей музыке и загрузках.")
   "remove"->Text("Треков: ${removeIds.size}. Изменится только этот плейлист.")
   else->{val existing=playlist!!.objectItems("tracks").map{it.getString("id")}.toSet();val available=library.filter{it.getString("id") !in existing}
    if(available.isEmpty())Text("Нет новых треков для добавления")
    LazyColumn(Modifier.heightIn(max=320.dp)){items(available,key={it.getString("id")}){t->ListItem(headlineContent={Text(t.optString("title"))},supportingContent={Text(t.optString("artist"))},trailingContent={IconButton(onClick={action{val id=playlist!!.getLong("id");api.request("/playlists/$id/tracks",JSONObject().put("track_id",t.getString("id")));reload(id);refresh()}},enabled=!busy){Icon(Icons.Default.Add,"Добавить ${t.optString("title")}")}})}}
   }
  }
 }},confirmButton={TextButton(enabled=!busy&&(dialog!="edit"||title.isNotBlank()),onClick={when(dialog){
  "add"->dialog=""
  "delete"->action{api.update("/playlists/${playlist!!.getLong("id")}",JSONObject(),"DELETE");playlist=null;dialog="";refresh()}
  "remove"->action{val id=playlist!!.getLong("id");val completed=mutableSetOf<String>();val targets=removeIds.toSet();try{
   for(t in targets){api.update("/playlists/$id/tracks/$t",JSONObject(),"DELETE");completed.add(t);selected=selected-t;removeIds=removeIds-t}
   dialog="";if(selected.isEmpty())clear();notice="Убрано ${completed.size} треков"
  }catch(e:CancellationException){throw e}catch(e:Exception){error="Убрано ${completed.size} из ${targets.size}. "+(e.message?:"Повторите для оставшихся треков.")}
   reload(id);refresh()
  }
  else->action{val p=playlist;if(p==null){playlist=api.request("/playlists",JSONObject().put("title",title.trim()));dialog=""}else{api.update("/playlists/${p.getLong("id")}",JSONObject().put("title",title.trim()),"PATCH");reload(p.getLong("id"));dialog=""};refresh()}
 }}){Text(if(dialog=="add")"Готово"else "Подтвердить")}},dismissButton={TextButton(enabled=!busy,onClick={dialog=""}){Text("Отмена")}})
}
