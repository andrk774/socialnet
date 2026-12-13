package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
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

private enum class LibraryTab(val label: Int) {
 HOME(R.string.library_home), PLAYLISTS(R.string.library_playlists), DOWNLOADED(R.string.library_downloaded)
}

@Composable private fun LibrarySearch(query: String, onChange: (String) -> Unit) {
 val focus = LocalFocusManager.current
 val surface = MaterialTheme.colorScheme.surfaceContainer
 TextField(
  value = query, onValueChange = onChange, singleLine = true,
  modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp),
  placeholder = { Text(stringResource(R.string.library_search)) },
  leadingIcon = { Icon(Icons.Default.Search, null) },
  trailingIcon = if (query.isEmpty()) null else ({
   IconButton(onClick = { onChange("") }) {
    Icon(Icons.Default.Close, stringResource(R.string.library_clear))
   }
  }),
  keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
  keyboardActions = KeyboardActions(onSearch = { focus.clearFocus() }),
  shape = RoundedCornerShape(24.dp),
  colors = TextFieldDefaults.colors(
   focusedContainerColor = surface, unfocusedContainerColor = surface,
   focusedIndicatorColor = Color.Transparent, unfocusedIndicatorColor = Color.Transparent
  )
 )
}

@Composable fun NativeMusic(api:SocialnetApi,s:MusicSession,onFull:()->Unit){
 var tab by remember{mutableStateOf(LibraryTab.HOME)}
 val focus = LocalFocusManager.current
 val listState = rememberLazyListState()
 var revision by remember{mutableIntStateOf(0)}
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
 LaunchedEffect(revision){
  busy=true
  error=""
  try{
  s.activate();val id=api.request("/users/me").getLong("id");var cursor:String?=null;var loaded=emptyList<JSONObject>()
  do{val page=api.request("/users/$id/music?limit=50"+(cursor?.let{"&before=$it"}?:""));loaded=(loaded+page.objectItems()).distinctBy{it.optString("id")};tracks=loaded;val next=if(page.isNull("next_cursor"))null else page.optString("next_cursor");if(next==cursor)break;cursor=next}while(!cursor.isNullOrEmpty())
 }catch(e:CancellationException){throw e}catch(e:Exception){error=e.message?:"Не удалось загрузить музыку"}finally{busy=false}}
 LaunchedEffect(tab){s.refreshDownloads()}
 LaunchedEffect(tab,query){listState.scrollToItem(0)}
 val library=(tracks+s.downloads+s.cachedTracks).distinctBy{it.optString("id")}
 val source=if(tab==LibraryTab.DOWNLOADED)s.downloads else tracks
 val shown=musicRows(source,query,order)
 val picked=source.filter{it.optString("id") in selected}
 val pickedIds=picked.mapTo(mutableSetOf()){it.getString("id")}
 val visibleIds=shown.mapTo(mutableSetOf()){it.getString("id")}
 fun clear(){selecting=false;selected=emptySet()}
 Surface(Modifier.fillMaxSize()){Column{
  MediaTabs(LibraryTab.entries.map{stringResource(it.label)},tab.ordinal,compact=true){index->
   val next=LibraryTab.entries[index]
   if(!changing && next!=tab){focus.clearFocus();clear();query="";tab=next}
  }
  if(tab!=LibraryTab.PLAYLISTS)LibrarySearch(query){query=it}
  Row(Modifier.fillMaxWidth().padding(horizontal=12.dp),verticalAlignment=Alignment.CenterVertically){
   TextButton(onClick={focus.clearFocus();center=true}){Icon(Icons.Default.Download,null);Spacer(Modifier.width(6.dp));Text(stringResource(R.string.library_downloads)+(s.downloadRows.count{it.active}.takeIf{it>0}?.let{" · $it"}?:""))}
   Spacer(Modifier.weight(1f))
   if(tab!=LibraryTab.PLAYLISTS)TextButton(onClick={focus.clearFocus();selecting=!selecting;selected=emptySet()},enabled=!changing&&(selecting||shown.isNotEmpty())){Text(stringResource(if(selecting)R.string.library_done else R.string.library_select))}
  }
  if(tab==LibraryTab.PLAYLISTS)MusicPlaylists(api,s,library,onFull) else {
   if(selecting)MusicSelectionBar(pickedIds,visibleIds,changing||s.downloadsBusy,
    onSelectAll={selected=selectVisibleMusic(pickedIds,visibleIds)},onClear={clear()},
    onDownload={focus.clearFocus();s.downloadMany(picked);center=true},onPlaylist={addTracks=picked},onRemove={remove=true})
   if(changing||busy)LinearProgressIndicator(Modifier.fillMaxWidth())
   if(error.isNotBlank())Text(error,Modifier.padding(12.dp),color=MaterialTheme.colorScheme.error)
   LazyColumn(Modifier.weight(1f),state=listState,contentPadding=PaddingValues(bottom=20.dp)){
    if(tab==LibraryTab.HOME && query.isBlank() && !selecting)item{
     Box(Modifier.fillMaxWidth().padding(16.dp).height(220.dp).clip(RoundedCornerShape(24.dp))){
      MixBackdrop(Modifier.fillMaxSize())
      Column(Modifier.align(Alignment.BottomStart).padding(20.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
       Text(stringResource(R.string.library_mix),style=MaterialTheme.typography.headlineSmall,color=Color.White)
       Text("Любимые треки в новом порядке",color=Color.White)
       FilledTonalButton(onClick={s.start(library.shuffled(),0);onFull()},enabled=library.isNotEmpty()){
        Icon(Icons.Default.Shuffle,null);Text("Слушать микс",Modifier.padding(start=8.dp))
       }
      }
     }
     NativeMusicDiscovery(api,library,s,onFull)
    }
    item{Row(Modifier.padding(horizontal=16.dp),verticalAlignment=Alignment.CenterVertically){
     Column(Modifier.weight(1f)){Text(stringResource(if(tab==LibraryTab.DOWNLOADED)R.string.library_downloaded else R.string.library_tracks),style=MaterialTheme.typography.titleLarge);Text("${shown.size} треков · ${musicDuration(shown.sumOf{it.optLong("duration_sec")})}",style=MaterialTheme.typography.bodySmall)}
     IconButton(onClick={focus.clearFocus();transfer=true}){Icon(Icons.Default.ImportExport,stringResource(R.string.library_import))}
     Box{IconButton(onClick={focus.clearFocus();toolsMenu=true}){Icon(Icons.Default.MoreVert,"Меню медиатеки")};SocialDropdownMenu(toolsMenu,{toolsMenu=false}){
      MusicOrder.entries.forEach{o->SocialDropdownMenuItem(text={Text(if(o==MusicOrder.SAVED)"По добавлению"else o.label)},onClick={order=o;toolsMenu=false})}
      SocialDropdownMenuItem(text={Text("Кабинет артиста")},onClick={toolsMenu=false;cabinet=true})
     }}
    }}
    if(shown.isNotEmpty()&&!selecting)item{Row(Modifier.padding(12.dp),horizontalArrangement=Arrangement.spacedBy(8.dp)){
     FilledTonalButton(onClick={s.start(shown,0);onFull()}){Icon(Icons.Default.PlayArrow,null);Text("Слушать всё")}
     OutlinedButton(onClick={s.start(shown.shuffled(),0);onFull()}){Icon(Icons.Default.Shuffle,null);Text("Перемешать")}
    }}
    if(!busy&&shown.isEmpty())item{MediaEmpty(Icons.Default.LibraryMusic,if(query.isNotBlank())"Ничего не найдено"else "Пока нет треков",if(query.isNotBlank())"Попробуйте другое название или исполнителя."else if(tab==LibraryTab.DOWNLOADED)"Скачайте музыку через меню трека или массовое выделение."else "Перенесите любимую музыку из других сервисов.",if(query.isBlank()&&tab!=LibraryTab.DOWNLOADED)"Перенести музыку"else null){transfer=true}}
    itemsIndexed(shown,key={_,t->t.getString("id")}){i,t->MusicLibraryRow(api,s,t,selecting,t.getString("id") in selected,
     onSelect={focus.clearFocus();selecting=true;selected=toggleMusicSelection(selected,t.getString("id"))},
     onPlay={s.start(shown,i);onFull()},onPlaylist={addTracks=listOf(t)},enabled=!changing)}
   }
  }
 }}
 if(center)MusicDownloadCenter(s){center=false}
 if(transfer)MusicTransfer(api){transfer=false;clear();query="";tab=LibraryTab.HOME;revision++}
 if(cabinet)ArtistCabinet(api){cabinet=false;revision++}
 addTracks?.let{PlayerPlaylistDialog(api,it){addTracks=null}}
 if(remove)AlertDialog(onDismissRequest={if(!changing)remove=false},title={Text(if(tab==LibraryTab.DOWNLOADED)"Удалить скачанные файлы?"else stringResource(R.string.library_remove))},text={Text("Выбрано: ${picked.size}. "+if(tab==LibraryTab.DOWNLOADED)"Записи на сервере и плейлисты сохранятся."else "Скачанные файлы и плейлисты сохранятся.")},confirmButton={TextButton(enabled=!changing&&!s.downloadsBusy&&picked.isNotEmpty(),onClick={
  if(tab==LibraryTab.DOWNLOADED){s.removeDownloads(picked);remove=false;clear();center=true}else{
   changing=true;error="";val targets=picked.toList();scope.launch{val completed=mutableSetOf<String>();try{
    for(t in targets){val id=t.getString("id");api.update("/tracks/$id/my-music",JSONObject(),"DELETE");completed.add(id);tracks=tracks.filter{it.optString("id")!=id};s.libraryRemoved(setOf(id))}
    clear()
   }catch(e:CancellationException){throw e}catch(e:Exception){selected=selected-completed;error="Убрано ${completed.size} из ${targets.size}. "+(e.message?:"Не удалось завершить. Повторите для оставшихся треков.")}finally{changing=false;remove=false}}
  }
 }){Text("Убрать")}},dismissButton={TextButton(enabled=!changing,onClick={remove=false}){Text("Отмена")}})
}
