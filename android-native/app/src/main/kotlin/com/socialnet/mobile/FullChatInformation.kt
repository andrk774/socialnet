package com.socialnet.mobile
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.*
import org.json.JSONObject

@OptIn(ExperimentalMaterial3Api::class)
@Composable fun FullChatInformation(vm:MobileModel,onClose:()->Unit){
 val chat=vm.selected?:return;val scope=rememberCoroutineScope()
 var tab by remember{mutableIntStateOf(0)};var query by remember{mutableStateOf("")};var rows by remember{mutableStateOf(emptyList<JSONObject>())}
 var busy by remember{mutableStateOf(false)};var done by remember{mutableStateOf(false)};var scanned by remember{mutableIntStateOf(0)};var error by remember{mutableStateOf("")};var job by remember{mutableStateOf<Job?>(null)}
 var generation by remember{mutableIntStateOf(0)}
 fun stop(){generation++;job?.cancel();busy=false}
 fun load(){stop();val current=generation;rows=emptyList();done=false;scanned=0;busy=true;error="";val search=query.trim();val mode=tab
  job=scope.launch{try{
   if(mode==1){val result=vm.api.request("/conversations/${chat.id}/pin").objectItems();if(current==generation){rows=result;done=true}}
   else scanChat(vm.api,chat.id){items,last->if(current==generation){scanned+=items.size;val found=if(mode==0)items.flatMap{it.objectItems("attachments")}else items.filter{it.optString("body").contains(search,true)};rows=(rows+found).distinctBy{it.optString("id")};done=last}}
  }catch(e:CancellationException){throw e}catch(e:Exception){if(current==generation)error=mobileOperationError(e)}finally{if(current==generation)busy=false}}
 }
 DisposableEffect(Unit){onDispose{job?.cancel()}}
 if(tab==2){ChatMessageSearch(vm,chat.id,onClose);return}
 Dialog(onDismissRequest=onClose,properties=DialogProperties(usePlatformDefaultWidth=false)){ChatPanelTheme{
 Scaffold(topBar={TopAppBar(title={Column{Text("Сведения о беседе",fontSize=18.sp,fontWeight=FontWeight.SemiBold);Text(chat.title,fontSize=12.sp,color=MaterialTheme.colorScheme.onSurfaceVariant,maxLines=1,overflow=TextOverflow.Ellipsis)}},navigationIcon={IconButton(onClick=onClose){Icon(Icons.Outlined.ArrowBack,"Назад в чат")}})}){padding->Column(Modifier.padding(padding).consumeWindowInsets(padding).imePadding().fillMaxSize()){
 val labels=listOf("Вложения","Закреплено","Поиск");val icons=listOf(Icons.Outlined.FolderOpen,Icons.Outlined.PushPin,Icons.Outlined.Search)
 TabRow(selectedTabIndex=tab,containerColor=MaterialTheme.colorScheme.surface){labels.forEachIndexed{i,label->Tab(selected=tab==i,onClick={stop();tab=i;rows=emptyList();done=false;scanned=0;error=""},text={Text(label,fontSize=12.sp,maxLines=1)},icon={Icon(icons[i],null,Modifier.size(20.dp))})}}
 LazyColumn(Modifier.weight(1f).fillMaxWidth(),contentPadding=PaddingValues(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
 item{Surface(shape=RoundedCornerShape(20.dp),color=MaterialTheme.colorScheme.surfaceContainer){Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
 Text(when(tab){0->"Фото, видео и файлы";1->"Важное в беседе";else->"Найти сообщение"},fontSize=17.sp,fontWeight=FontWeight.SemiBold)
 Text(when(tab){0->"Соберите вложения из переписки в одном месте.";1->"Сообщения, закреплённые участниками беседы.";else->"Поиск по тексту, включая старые сообщения."},fontSize=13.sp,lineHeight=19.sp,color=MaterialTheme.colorScheme.onSurfaceVariant)
 if(tab==2)OutlinedTextField(query,{query=it},placeholder={Text("Слово или фраза")},leadingIcon={Icon(Icons.Outlined.Search,null)},modifier=Modifier.fillMaxWidth(),shape=RoundedCornerShape(14.dp),singleLine=true,enabled=!busy)
 if(busy){LinearProgressIndicator(Modifier.fillMaxWidth());Text("Просмотрено сообщений: $scanned",fontSize=12.sp);OutlinedButton(onClick={stop()},modifier=Modifier.fillMaxWidth()){Text("Остановить")}}
 else Button(enabled=tab!=2||query.isNotBlank(),onClick={load()},modifier=Modifier.fillMaxWidth(),shape=RoundedCornerShape(14.dp)){Icon(if(done)Icons.Outlined.Refresh else icons[tab],null,Modifier.size(18.dp));Spacer(Modifier.width(8.dp));Text(if(done)"Обновить"else when(tab){0->"Показать вложения";1->"Показать закреплённые";else->"Найти"})}
 if(scanned>0)Text(if(done)"Проверена вся история · $scanned сообщений"else "Проверена часть истории · $scanned сообщений",fontSize=12.sp,color=MaterialTheme.colorScheme.onSurfaceVariant)
 if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error,fontSize=13.sp)
 }}}
 if(done&&rows.isEmpty())item{Column(Modifier.fillMaxWidth().padding(vertical=32.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(8.dp)){Icon(icons[tab],null,Modifier.size(40.dp),tint=MaterialTheme.colorScheme.onSurfaceVariant);Text(when(tab){0->"Вложений пока нет";1->"Нет закреплённых сообщений";else->"Совпадений не найдено"},fontSize=15.sp)}}
 items(rows,key={it.optString("id")}){item->Card(Modifier.fillMaxWidth()){Column(Modifier.padding(14.dp)){
 if(tab==0){Text(item.optString("title").ifBlank{when(item.optString("kind")){"photo"->"Фотография";"video"->"Видео";"voice"->"Голосовое";else->"Вложение"}});val url=item.optString("url");when(item.optString("kind")){"photo"->RemoteArtwork(vm.api,url,Modifier.size(140.dp),fit=true);"voice","video","track"->ChatMediaPreview(vm.api,url,item.optString("kind")=="video");else->TextButton(onClick={vm.openFile(url,item.optString("title").ifBlank{"file"})}){Text("Открыть файл")}}}
 else{Text(item.optString("body"));Text(feedDate(item.optString("created_at")),style=MaterialTheme.typography.bodySmall)}
 }}}}
 }}
 }}
}
