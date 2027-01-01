package com.socialnet.mobile

import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.delay
import org.json.JSONObject

internal fun musicEntry(t:JSONObject)=MusicLibraryEntry(t.optString("id"),t.optString("title"),t.optString("artist"),t.optLong("duration_sec").coerceAtLeast(0))
internal fun musicRows(rows:List<JSONObject>,query:String,order:MusicOrder):List<JSONObject>{val byId=rows.associateBy{it.optString("id")};return filterMusic(rows.map(::musicEntry),query,order).mapNotNull{byId[it.id]}}
internal fun shareMusic(context:android.content.Context,t:JSONObject,clip:Pair<Int,Int>?=null){
 val text=t.optString("artist")+" — "+t.optString("title")+"\n"+MusicLinks.share(BuildConfig.SERVER_URL,t.getString("id"))+clip?.let{"&start=${it.first}&end=${it.second}"}.orEmpty()
 context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,text),"Поделиться треком"))
}

@Composable internal fun MusicSelectionBar(selected:Set<String>,visible:Set<String>,busy:Boolean,onSelectAll:()->Unit,onClear:()->Unit,onDownload:()->Unit,onPlaylist:()->Unit,onRemove:()->Unit){
 BackHandler(!busy,onBack=onClear)
 Surface(color=MaterialTheme.colorScheme.secondaryContainer){Column(Modifier.fillMaxWidth().padding(horizontal=8.dp)){
  Row(verticalAlignment=Alignment.CenterVertically){IconButton(onClick=onClear,enabled=!busy){Icon(Icons.Default.Close,"Отменить выделение")};Text("Выбрано: ${selected.size}",Modifier.weight(1f));TextButton(onClick=onSelectAll,enabled=!busy&&visible.isNotEmpty()){Text(if(selected.containsAll(visible))"Снять видимые"else "Все видимые")}}
  val hidden=selected.count{it !in visible}
  if(hidden>0) Text(stringResource(R.string.library_hidden,hidden),style=MaterialTheme.typography.bodySmall)
  Row(horizontalArrangement=Arrangement.spacedBy(12.dp)){
   IconButton(onClick=onDownload,enabled=!busy&&selected.isNotEmpty()){Icon(Icons.Default.Download,"Скачать выбранные")}
   IconButton(onClick=onPlaylist,enabled=!busy&&selected.isNotEmpty()){Icon(Icons.Default.PlaylistAdd,"Выбранные в плейлист")}
   IconButton(onClick=onRemove,enabled=!busy&&selected.isNotEmpty()){Icon(Icons.Default.RemoveCircleOutline,"Убрать выбранные")}
  }
 }}
}

@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable internal fun MusicLibraryRow(api:SocialnetApi,s:MusicSession,track:JSONObject,selection:Boolean,checked:Boolean,onSelect:()->Unit,onPlay:()->Unit,onPlaylist:()->Unit,onRemove:(()->Unit)?=null,moveUp:(()->Unit)?=null,moveDown:(()->Unit)?=null,enabled:Boolean=true,quickDownload:Boolean=false){
 var menu by remember{mutableStateOf(false)};val context=LocalContext.current
 var confirm by remember(track){mutableStateOf(false)}
 if(confirm)AlertDialog(onDismissRequest={confirm=false},title={Text("Удалить скачанную копию?")},
  text={Text(track.optString("title")+" останется в вашей музыке.")},
  confirmButton={TextButton(enabled=!s.downloadsBusy,onClick={s.removeDownload(track);confirm=false}){Text("Удалить")}},
  dismissButton={TextButton(onClick={confirm=false}){Text("Отмена")}})
 val stored=s.downloaded(track)
 val status=s.downloadState(track)
 val running=!stored&&status.isNotBlank()&&status!="Повторить"
 ListItem(
  headlineContent={Text(track.optString("title"),maxLines=1,overflow=TextOverflow.Ellipsis)},
  supportingContent={Text(track.optString("artist")+" · "+musicDuration(track.optLong("duration_sec"))+(if(s.downloaded(track))" · Скачано"else s.downloadState(track).takeIf{it.isNotEmpty()}?.let{" · $it"}.orEmpty()),maxLines=2,overflow=TextOverflow.Ellipsis)},
  leadingContent={if(selection)Checkbox(checked,onCheckedChange={onSelect()},enabled=enabled)else Cover(api,track,Modifier.size(48.dp))},
  trailingContent={Row(verticalAlignment=Alignment.CenterVertically){
   if(quickDownload&&!selection){
    IconButton(enabled=enabled&&!s.downloadsBusy&&!running,onClick={if(stored)confirm=true else s.download(track)}){
     Icon(when{stored->Icons.Default.DownloadDone;running->Icons.Default.Downloading;else->Icons.Default.Download},
      if(stored)"Удалить скачанную копию" else if(running)status else "Скачать трек")
    }
   }
   Box{
   IconButton(onClick={menu=true},enabled=enabled){Icon(Icons.Default.MoreVert,"Действия: ${track.optString("title")}")}
   SocialDropdownMenu(menu,{menu=false}){
    SocialDropdownMenuItem(text={Text(if(checked)"Снять выделение"else "Выбрать")},onClick={menu=false;onSelect()})
    SocialDropdownMenuItem(text={Text("Поделиться ссылкой")},onClick={menu=false;shareMusic(context,track)})
    SocialDropdownMenuItem(text={Text("Добавить в плейлист")},onClick={menu=false;onPlaylist()})
    SocialDropdownMenuItem(text={Text("Играть следующим")},onClick={menu=false;s.enqueue(track,true)})
    SocialDropdownMenuItem(text={Text("Добавить в очередь")},onClick={menu=false;s.enqueue(track)})
    SocialDropdownMenuItem(text={Text(if(s.downloaded(track))"Удалить скачанный файл"else "Скачать")},enabled=!s.downloadsBusy&&!running,onClick={menu=false;if(stored)confirm=true else s.download(track)})
    if(moveUp!=null)SocialDropdownMenuItem(text={Text("Выше в плейлисте")},onClick={menu=false;moveUp()})
    if(moveDown!=null)SocialDropdownMenuItem(text={Text("Ниже в плейлисте")},onClick={menu=false;moveDown()})
    if(onRemove!=null)SocialDropdownMenuItem(text={Text("Убрать из плейлиста")},onClick={menu=false;onRemove()})
   }
  }}},
  modifier=Modifier.combinedClickable(enabled=enabled,onClick={if(selection)onSelect()else onPlay()},onLongClick=onSelect,onLongClickLabel="Выбрать трек"),
  colors=ListItemDefaults.colors(containerColor=if(checked)MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surface)
 )
}

@Composable internal fun MusicDownloadCenter(s:MusicSession,onClose:()->Unit){
 var remove by remember{mutableStateOf<JSONObject?>(null)}
 LaunchedEffect(s){while(true){s.refreshDownloads();delay(2000)}}
 Dialog(onDismissRequest=onClose,properties=DialogProperties(usePlatformDefaultWidth=false)){
  Surface(Modifier.fillMaxSize().systemBarsPadding()) {Column(Modifier.fillMaxSize().padding(horizontal=16.dp)){
   val context = LocalContext.current
   Row(verticalAlignment = Alignment.CenterVertically) {
    IconButton(onClick = onClose) { Icon(Icons.Default.ArrowBack, "Закрыть загрузки") }
    Text("Центр загрузок", Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
    IconButton(onClick = {
     try {
      context.startActivity(MusicDownloadNotifications.settingsIntent(context))
     } catch (_: android.content.ActivityNotFoundException) {
      android.widget.Toast.makeText(context, R.string.music_download_settings_help, android.widget.Toast.LENGTH_LONG).show()
     }
    }) { Icon(Icons.Default.Notifications, stringResource(R.string.music_download_notifications)) }
   }
   Row(verticalAlignment=Alignment.CenterVertically){Text("Только Wi-Fi",Modifier.weight(1f));Switch(s.wifiDownloads,{s.changeWifiDownloads(it)},enabled=!s.downloadsBusy)}
   Text("При включении — только Wi-Fi, не отмеченный как лимитный. Это настройка скачивания; воспроизведение и кэш настраиваются в плеере.",style=MaterialTheme.typography.bodySmall)
   val rows=s.downloadRows;val active=rows.count{it.active};val done=rows.count{it.bytes>0};val paused=rows.count{it.paused};val retry=rows.filter{!it.active&&!it.paused&&it.bytes==0L}
   Text("Скачано $done из ${rows.size} · в очереди $active",Modifier.padding(top=12.dp))
   if(rows.isNotEmpty())LinearProgressIndicator(progress={rows.sumOf{it.percent}.toFloat()/(rows.size*100f)},modifier=Modifier.fillMaxWidth().padding(vertical=8.dp))
   Text("${"%.1f".format(rows.sumOf{it.bytes}/1048576.0)} МБ на устройстве · прогресс по трекам",style=MaterialTheme.typography.bodySmall)
   Row(Modifier.horizontalScroll(rememberScrollState())){
    if(active>0) TextButton(onClick={s.pauseDownloads(rows)},enabled=!s.downloadsBusy){Text("Приостановить все")}
    if(paused>0) TextButton(onClick={s.resumeDownloads(rows)},enabled=!s.downloadsBusy){Text("Продолжить · $paused")}
    TextButton(onClick={s.cancelDownloads()},enabled=(active+paused)>0&&!s.downloadsBusy){Text("Отменить очередь")}
    TextButton(onClick={s.downloadMany(retry.map{it.track})},enabled=retry.isNotEmpty()&&!s.downloadsBusy){Text("Повторить ${retry.size}")}
   }
   if(retry.isNotEmpty()) TextButton(enabled = !s.downloadsBusy,
    onClick = { s.dismissUnfinished(retry.map { it.track }) }) { Text("Убрать незавершённые из списка") }
   if(s.downloadsBusy)LinearProgressIndicator(Modifier.fillMaxWidth())
   if(s.downloadNotice.isNotBlank())Text(s.downloadNotice,Modifier.padding(vertical=8.dp))
   if(rows.isEmpty())Text("Выберите «Скачать» в меню трека или выделите несколько треков удержанием.",Modifier.padding(vertical=24.dp))
   LazyColumn(Modifier.weight(1f)){items(rows,key={it.track.optString("id")}){row->Column{
    ListItem(leadingContent={MangoTransfer(row)},headlineContent={Text(row.track.optString("title"),maxLines=1,overflow=TextOverflow.Ellipsis)},supportingContent={Text(row.track.optString("artist")+"\n"+row.state+(if(row.priority)" · приоритет" else "")+(if((row.active||row.paused)&&row.percent>0)" · ${row.percent.coerceIn(0,99)}%"else "")+(if(row.reason.isNotBlank())"\n"+row.reason else ""))},trailingContent={
     IconButton(enabled=!s.downloadsBusy,onClick={when{row.active->s.pauseDownloads(listOf(row));row.paused->s.resumeDownloads(listOf(row));row.bytes>0->remove=row.track;else->s.download(row.track)}}){Icon(when{row.active->Icons.Default.Pause;row.paused->Icons.Default.PlayArrow;row.bytes>0->Icons.Default.DeleteOutline;else->Icons.Default.Refresh},when{row.active->"Приостановить загрузку";row.paused->"Продолжить загрузку";row.bytes>0->"Удалить файл с устройства";else->"Скачать повторно"})}
    })
    if(row.active||row.paused) Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.End){
     if(row.active&&!row.priority&&row.state!="Скачивается") TextButton(enabled=!s.downloadsBusy,
      onClick={s.prioritizeDownload(row.track)}){Text("Скачать первым")}
     TextButton(enabled=!s.downloadsBusy,onClick={s.cancelDownload(row.track)}){Text("Отменить")}
    }
   }}}
  }}
 }
 remove?.let{t->AlertDialog(onDismissRequest={remove=null},title={Text("Удалить скачанный файл?")},text={Text("${t.optString("title")} останется в вашей музыке. Файл можно будет скачать снова.")},confirmButton={TextButton(onClick={s.removeDownload(t);remove=null}){Text("Удалить")}},dismissButton={TextButton(onClick={remove=null}){Text("Отмена")}})}
}
