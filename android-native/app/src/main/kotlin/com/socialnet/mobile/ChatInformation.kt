package com.socialnet.mobile

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.CancellationException
import org.json.JSONObject

@OptIn(ExperimentalMaterial3Api::class)
@Composable fun ChatInformation(vm:MobileModel,onClose:()->Unit){
 val chat=vm.selected?:return;val context=LocalContext.current
 var tab by remember{mutableIntStateOf(0)};var query by remember{mutableStateOf("")};var pins by remember{mutableStateOf(emptyList<JSONObject>())};var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var revision by remember{mutableIntStateOf(0)}
 LaunchedEffect(chat.id,revision){busy=true;error="";try{pins=vm.api.request("/conversations/${chat.id}/pin").objectItems()}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty()}finally{busy=false}}
 Dialog(onDismissRequest=onClose,properties=DialogProperties(usePlatformDefaultWidth=false)){Surface(Modifier.fillMaxSize()){
 Scaffold(modifier=Modifier.imePadding(),topBar={TopAppBar(title={Text(chat.title,maxLines=1,overflow=androidx.compose.ui.text.style.TextOverflow.Ellipsis)},actions={IconButton(onClick=onClose){Icon(Icons.Outlined.Close,"Закрыть сведения о беседе")}})}){padding->Column(Modifier.padding(padding).consumeWindowInsets(padding).padding(horizontal=16.dp)){
 if(chat.username.isNotBlank())TextButton(onClick={openSection(context,"u/${chat.username}")}){Icon(Icons.Outlined.Person,null);Text("Профиль @${chat.username}")}
 SocialTabs(listOf("Вложения","Закреплённые","Поиск"),tab){tab=it}
 if(tab==1){if(busy)LinearProgressIndicator(Modifier.fillMaxWidth());if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error);TextButton(onClick={revision++},enabled=busy.not()){Text("Обновить закреплённые")};if(!busy&&error.isBlank()&&pins.isEmpty())Text("Нет закреплённых сообщений",Modifier.padding(16.dp));LazyColumn{items(pins){p->ListItem(headlineContent={Text(p.optString("text").ifBlank{p.optString("body")})},leadingContent={Icon(Icons.Outlined.PushPin,null)})}}}
 else if(tab==0){Text("Вложения из загруженных сообщений",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant);val files=vm.lines.flatMap{it.files};if(files.isEmpty())Text("Вложений нет",Modifier.padding(16.dp));LazyColumn{items(files){f->ListItem(headlineContent={Text(f.first)},leadingContent={Icon(Icons.Outlined.AttachFile,null)},modifier=Modifier.clickable{vm.openFile(f.second,f.first)})}}}
 else{SocialSearch(query,{query=it},"Поиск в загруженных сообщениях",Modifier.fillMaxWidth());Text("Поиск по последним ${vm.lines.size} загруженным сообщениям",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant);val found=vm.lines.filter{query.isNotBlank()&&it.body.contains(query,true)};if(query.isNotBlank()&&found.isEmpty())Text("Ничего не найдено",Modifier.padding(16.dp));LazyColumn{items(found,key={it.id}){line->ListItem(headlineContent={Text(line.body)},supportingContent={Text(feedDate(line.at))})}}}
 }}
 }}
}
