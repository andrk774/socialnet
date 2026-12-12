package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

@OptIn(ExperimentalMaterial3Api::class)
@Composable internal fun ChatMessageSearch(vm:MobileModel,conversation:Long?=null,onClose:()->Unit,important:Boolean=false){
 val scope=rememberCoroutineScope();var query by remember{mutableStateOf("")};var submitted by remember{mutableStateOf("")}
 var rows by remember{mutableStateOf(emptyList<JSONObject>())};var cursor by remember{mutableStateOf<String?>(null)}
 var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var searched by remember{mutableStateOf(false)}
 fun search(more:Boolean=false){if(busy)return;val text=if(more)submitted else query.trim();if(!important&&text.length<2)return
  busy=true;error="";if(!more){rows=emptyList();cursor=null;submitted=text};val before=if(more)cursor else null
  scope.launch{try{val path=(if(important) "/messages/important" else "/messages/search")+"?limit=30&q="+java.net.URLEncoder.encode(text,"UTF-8")+(conversation?.let{"&conversation_id=$it"}?:"")+(before?.let{"&before=$it"}?:"")
   val result=vm.api.request(path,allowOffline=!important);rows=(rows+result.objectItems()).distinctBy{it.optLong("id")};cursor=result.pageCursor();searched=true
  }catch(e:CancellationException){throw e}catch(e:Exception){error=mobileOperationError(e)}finally{busy=false}}
 }
 LaunchedEffect(important){if(important)search()}
 Dialog(onDismissRequest=onClose,properties=DialogProperties(usePlatformDefaultWidth=false)){ChatPanelTheme{
  Scaffold(topBar={TopAppBar(title={Text(if(important) stringResource(R.string.stars_title) else if(conversation==null)"Поиск по переписке"else "Поиск в беседе")},navigationIcon={IconButton(onClick=onClose){Icon(Icons.AutoMirrored.Filled.ArrowBack,stringResource(R.string.stars_back))}})}){padding->
   Column(Modifier.padding(padding).consumeWindowInsets(padding).imePadding().fillMaxSize().padding(horizontal=16.dp)){
    SocialTextField(query,{query=it.take(200)},modifier=Modifier.fillMaxWidth(),label={Text(if(important) stringResource(R.string.stars_search) else "Слово или фраза")},singleLine=true,enabled=!busy)
    Button(onClick={search()},enabled=!busy&&(important||query.trim().length>=2),modifier=Modifier.fillMaxWidth()){Text(if(important) stringResource(R.string.stars_find) else "Найти во всей истории")}
    if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
    if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
    if(searched&&rows.isEmpty()&&!busy)Text(if(important) stringResource(R.string.stars_empty) else "Совпадений не найдено",Modifier.padding(vertical=16.dp))
    LazyColumn(Modifier.weight(1f),contentPadding=PaddingValues(vertical=12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
     items(rows,key={it.getLong("id")}){message->Card(onClick={vm.jumpToMessage(message);onClose()},enabled=!vm.busy){Column(Modifier.fillMaxWidth().padding(14.dp)){
      if(conversation==null)Text(message.optString("conversation_title"),style=MaterialTheme.typography.titleSmall)
      Text(if(important && message.optString("body").isBlank()) stringResource(if(message.optBoolean("encrypted")) R.string.stars_encrypted else R.string.stars_attachment) else message.optString("body"),maxLines=5);Text(feedDate(message.optString("created_at")),style=MaterialTheme.typography.labelSmall)
      Text(if(important) stringResource(R.string.stars_go) else "Перейти к сообщению",style=MaterialTheme.typography.labelLarge,color=MaterialTheme.colorScheme.primary)
     }}}
     if(cursor!=null)item{TextButton(onClick={search(true)},enabled=!busy){Text(if(important) stringResource(R.string.stars_more) else "Ещё результаты")}}
    }
   }
  }
 }}
}
