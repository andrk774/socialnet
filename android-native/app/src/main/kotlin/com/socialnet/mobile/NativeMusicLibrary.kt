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
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.activity.compose.BackHandler
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

private enum class LibraryTab(val label: Int) {
 HOME(R.string.library_home), TRACKS(R.string.library_tracks),
 PLAYLISTS(R.string.library_playlists), DOWNLOADED(R.string.library_downloaded)
}

@Composable private fun LibrarySearch(query: String, hint: Int, onChange: (String) -> Unit) {
 val focus = LocalFocusManager.current
 val surface = MaterialTheme.colorScheme.surfaceContainer
 TextField(
  value = query, onValueChange = onChange, singleLine = true,
  modifier = Modifier.fillMaxWidth().padding(end = 12.dp, top = 4.dp, bottom = 4.dp),
  placeholder = { Text(stringResource(hint), style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis) },
  leadingIcon = { Icon(Icons.Default.Search, null) },
  trailingIcon = if (query.isEmpty()) null else ({
   IconButton(onClick = { onChange("") }) {
    Icon(Icons.Default.Close, stringResource(R.string.library_clear))
   }
  }),
  keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
  keyboardActions = KeyboardActions(onSearch = { focus.clearFocus() }),
  shape = RoundedCornerShape(12.dp),
  colors = TextFieldDefaults.colors(
   focusedContainerColor = surface, unfocusedContainerColor = surface,
   focusedIndicatorColor = Color.Transparent, unfocusedIndicatorColor = Color.Transparent
  )
 )
}

@Composable fun NativeMusic(api:SocialnetApi,s:MusicSession,onBack:()->Unit={},onFull:()->Unit){
 var tab by remember{mutableStateOf(LibraryTab.HOME)}
 var recognition by remember{mutableStateOf(false)}
 if(recognition) MusicRecognitionDialog(api,s,{recognition=false},onFull)
 val focus = LocalFocusManager.current
 val listState = rememberLazyListState()
 var revision by remember{mutableIntStateOf(0)}
 var toolsMenu by remember{mutableStateOf(false)}
 var catalog by remember{mutableStateOf(false)}
 var purge by remember{mutableStateOf<List<JSONObject>?>(null)}
 val myTracks=tab==LibraryTab.TRACKS||tab==LibraryTab.DOWNLOADED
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
 var insidePlaylist by remember { mutableStateOf(false) }
 val scope=rememberCoroutineScope()
 LaunchedEffect(revision){
  busy=true
  error=""
  try{
  s.activate();val id=api.request("/users/me").getLong("id");var cursor:String?=null;var loaded=emptyList<JSONObject>()
  do{val page=api.request("/users/$id/music?limit=50"+(cursor?.let{"&before=$it"}?:""));loaded=(loaded+page.objectItems()).distinctBy{it.optString("id")};tracks=loaded;val next=if(page.isNull("next_cursor"))null else page.optString("next_cursor");if(next==cursor)break;cursor=next}while(!cursor.isNullOrEmpty())
 }catch(e:CancellationException){throw e}catch(e:Exception){error=e.message?:"Не удалось загрузить музыку"}finally{busy=false}}
 LaunchedEffect(tab){s.refreshDownloads()}
 LaunchedEffect(tab,query){if(tab==LibraryTab.TRACKS || tab==LibraryTab.DOWNLOADED) listState.scrollToItem(0)}
 val library=(tracks+s.downloads+s.cachedTracks).distinctBy{it.optString("id")}
 val source=if(tab==LibraryTab.DOWNLOADED)s.downloads else tracks
 val sourceLabel=stringResource(if(tab==LibraryTab.DOWNLOADED) R.string.player_downloads else R.string.player_saved_tracks)
 val shown=musicRows(source,query,order)
 val picked=source.filter{it.optString("id") in selected}
 val pickedIds=picked.mapTo(mutableSetOf()){it.getString("id")}
 val visibleIds=shown.mapTo(mutableSetOf()){it.getString("id")}
 fun clear(){selecting=false;selected=emptySet()}
 fun switchTab(next:LibraryTab){
  if(changing || next==tab)return
  focus.clearFocus()
  clear()
  toolsMenu=false
  insidePlaylist=false
  if(!myTracks || (next!=LibraryTab.TRACKS && next!=LibraryTab.DOWNLOADED))query=""
  tab=next
 }
 fun back(){
  focus.clearFocus()
  when {
   changing -> return
   selecting -> clear()
   query.isNotEmpty() -> query=""
   myTracks -> switchTab(LibraryTab.HOME)
   else -> onBack()
  }
 }
 fun editList(){
  focus.clearFocus()
  if(selecting)clear() else {selected=emptySet();selecting=true}
 }
 val canEdit=!changing&&(selecting||source.isNotEmpty())
 BackHandler(myTracks || selecting || query.isNotEmpty() || changing) { back() }
 Surface(Modifier.fillMaxSize()){Column{
  if(myTracks) MyTracksHeader(tab==LibraryTab.DOWNLOADED,selecting,!changing,canEdit,
   back=::back,edit=::editList,menu={focus.clearFocus();toolsMenu=true},
   switch={switchTab(if(it)LibraryTab.DOWNLOADED else LibraryTab.TRACKS)})
  Row(Modifier.fillMaxWidth().padding(start=if(myTracks)12.dp else 0.dp),verticalAlignment=Alignment.CenterVertically){
   if(!myTracks)IconButton(onClick=::back,enabled=!changing){
    Icon(Icons.AutoMirrored.Outlined.ArrowBack,stringResource(R.string.library_back))
   }
   val hint=if(tab==LibraryTab.PLAYLISTS && !insidePlaylist) R.string.library_playlist_search else R.string.library_search
   LibrarySearch(query,hint){value->
    if(tab==LibraryTab.HOME && value.isNotBlank())tab=LibraryTab.TRACKS
    query=value
   }
  }
  if(!myTracks)MediaTabs(LibraryTab.entries.map{stringResource(it.label)},tab.ordinal,compact=true){
   switchTab(LibraryTab.entries[it])
  }
  if(tab==LibraryTab.PLAYLISTS){
   MusicPlaylists(api,s,library,query,onPlaylistChanged={insidePlaylist=it;query=""},onFull=onFull)
  }else if(tab==LibraryTab.HOME){
   LazyColumn(Modifier.weight(1f),contentPadding=PaddingValues(bottom=20.dp)){
    item{
     OutlinedButton(onClick={recognition=true},modifier=Modifier.fillMaxWidth().padding(horizontal=16.dp)){
      Icon(Icons.Default.Mic,null)
      Spacer(Modifier.width(8.dp))
      Text(stringResource(R.string.recognition_entry))
     }
     ListenControls(api,s)
    }
    if(busy)item{LinearProgressIndicator(Modifier.fillMaxWidth())}
    if(error.isNotBlank())item{Text(error,Modifier.padding(12.dp),color=MaterialTheme.colorScheme.error)}
    item{
     NativeMusicDiscovery(api,tracks,s,
      onTracks={switchTab(LibraryTab.TRACKS)},
      onPlaylists={switchTab(LibraryTab.PLAYLISTS)},
      onDownloads={switchTab(LibraryTab.DOWNLOADED)},
      onFull=onFull)
    }
   }
  }else{
   if(selecting)MusicSelectionBar(pickedIds,visibleIds,changing||s.downloadsBusy,
    onSelectAll={selected=selectVisibleMusic(pickedIds,visibleIds)},onClear={clear()},
    onDownload={focus.clearFocus();s.downloadMany(picked);center=true},onPlaylist={addTracks=picked},onRemove={remove=true})
   if(changing||busy)LinearProgressIndicator(Modifier.fillMaxWidth())
   if(error.isNotBlank() && source.isEmpty() && tab==LibraryTab.TRACKS) MangoStatus("Музыка недоступна",error){revision++} else if(error.isNotBlank())Text(error,Modifier.padding(12.dp),color=MaterialTheme.colorScheme.error)
   LazyColumn(Modifier.weight(1f),state=listState,contentPadding=PaddingValues(bottom=20.dp)){
    if(shown.isNotEmpty())item{Row(Modifier.fillMaxWidth().padding(horizontal=12.dp,vertical=12.dp),verticalAlignment=Alignment.CenterVertically){
     Text("Треки",Modifier.weight(1f),style=MaterialTheme.typography.titleLarge)
     if(query.isBlank())Text(stringResource(R.string.library_summary,shown.size,musicDuration(shown.sumOf{it.optLong("duration_sec")})),
      style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
    }}
    if(shown.isNotEmpty()&&!selecting&&query.isBlank())item{Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal=12.dp,vertical=6.dp),horizontalArrangement=Arrangement.spacedBy(8.dp)){
     FilledTonalButton(onClick={s.start(shown,0,source=sourceLabel);onFull()}){Icon(Icons.Default.PlayArrow,null);Text(stringResource(R.string.library_play_all))}
     OutlinedButton(onClick={s.start(shown.shuffled(),0,source=sourceLabel);onFull()}){Icon(Icons.Default.Shuffle,null);Text(stringResource(R.string.library_shuffle))}
    }}
    if(!busy&&shown.isEmpty()&&(error.isBlank()||tab==LibraryTab.DOWNLOADED))item{MediaEmpty(Icons.Default.LibraryMusic,if(query.isNotBlank())"Ничего не найдено"else "Пока нет треков",if(query.isNotBlank())"Попробуйте другое название или исполнителя."else if(tab==LibraryTab.DOWNLOADED)"Скачайте музыку через меню трека или массовое выделение."else "Перенесите любимую музыку из других сервисов.",if(query.isBlank()&&tab!=LibraryTab.DOWNLOADED)"Перенести музыку"else null){transfer=true}}
    itemsIndexed(shown,key={_,t->t.getString("id")}){i,t->MusicLibraryRow(api,s,t,selecting,t.getString("id") in selected,
     onSelect={focus.clearFocus();selecting=true;selected=toggleMusicSelection(selected,t.getString("id"))},
     onPlay={s.start(shown,i,source=sourceLabel);onFull()},onPlaylist={addTracks=listOf(t)},enabled=!changing,quickDownload=true)}
    if(query.isNotBlank()&&!selecting)item{
     val valid=catalogQueryAllowed(query)
     TextButton(onClick={focus.clearFocus();catalog=true},modifier=Modifier.fillMaxWidth(),enabled=valid){
      Text(if(valid)"Искать в общем поиске" else "Для общего поиска введите от 2 до 64 символов")
     }
    }
   }
  }
 }}
 if(toolsMenu)MyTracksMenu(selecting,!busy&&!s.downloadsBusy&&tracks.isNotEmpty(),canEdit,
  !s.downloadsBusy&&s.downloads.isNotEmpty(),s.downloadRows.count{it.active},
  dismiss={toolsMenu=false},download={s.downloadMany(tracks);center=true},edit=::editList,
  remove={purge=s.downloads.toList()},center={center=true},transfer={transfer=true},
  sort={order=it},cabinet={cabinet=true})
 purge?.let{copies->AlertDialog(onDismissRequest={purge=null},
  title={Text("Удалить скачанные треки?")},
  text={Text("Будут удалены все скачанные копии с этого устройства, включая скрытые поиском. Файлов: "+copies.size+". Треки останутся в вашей музыке.")},
  confirmButton={TextButton(enabled=!s.downloadsBusy,onClick={s.removeDownloads(copies);purge=null;clear();center=true}){Text("Удалить",color=MaterialTheme.colorScheme.error)}},
  dismissButton={TextButton(onClick={purge=null}){Text("Отмена")}})}
 if(catalog)CatalogSearch(api,query,dismiss={catalog=false}){items,index->
  catalog=false;s.start(items,index,source="Общий поиск");onFull()
 }
 if(center)MusicDownloadCenter(s){center=false}
 if(transfer)MusicTransfer(api){transfer=false;clear();query="";tab=LibraryTab.TRACKS;revision++}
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
