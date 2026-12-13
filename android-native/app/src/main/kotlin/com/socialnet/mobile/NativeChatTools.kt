package com.socialnet.mobile

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.Alignment
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.time.*
import java.time.format.DateTimeFormatter

@OptIn(ExperimentalMaterial3Api::class)
@Composable internal fun ChatToolDialog(vm:MobileModel,initial:String,onClose:()->Unit){
 val chat=vm.selected?:return;val api=vm.api;val context=LocalContext.current;val scope=rememberCoroutineScope()
 var page by remember{mutableStateOf(initial)};var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var notice by remember{mutableStateOf("")}
 var rows by remember{mutableStateOf(emptyList<JSONObject>())};var text by remember{mutableStateOf("")};var title by remember{mutableStateOf("")}
 var whenText by remember{mutableStateOf(LocalDateTime.now().plusHours(1).format(DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm")))}
 var selectedTopic by remember{mutableStateOf<JSONObject?>(null)};var gift by remember{mutableStateOf<JSONObject?>(null)};val giftKey=remember{java.util.UUID.randomUUID().toString()}
 var aiResult by remember{mutableStateOf("")}
 fun work(block:suspend()->Unit){if(busy)return;busy=true;error="";notice="";scope.launch{try{block()}catch(e:CancellationException){throw e}catch(e:Exception){error=mobileOperationError(e)}finally{busy=false}}}
 suspend fun reload(){rows=when(page){"Темы"->api.request("/conversations/${chat.id}/topics").objectItems();"Отложенные"->api.request("/conversations/${chat.id}/scheduled-messages").objectItems();"Подарки"->api.request("/gifts/catalog").objectItems();else->emptyList()}}
 LaunchedEffect(page){error="";notice="";rows=emptyList();busy=true;try{reload()}catch(e:CancellationException){throw e}catch(e:Exception){error=mobileOperationError(e)}finally{busy=false}}
 if(page=="trash"){TrashDialog(vm,chat.id,onClose);return}
 if(page=="Возможности чата"){
  ChatPanelTheme{
   ModalBottomSheet(onDismissRequest=onClose,sheetState=rememberModalBottomSheetState(skipPartiallyExpanded=true),containerColor=MaterialTheme.colorScheme.surface,shape=RoundedCornerShape(topStart=28.dp,topEnd=28.dp)){
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal=16.dp).padding(bottom=20.dp)){
     Row(verticalAlignment=Alignment.CenterVertically){Column(Modifier.weight(1f)){Text("Возможности чата",fontSize=20.sp,fontWeight=FontWeight.SemiBold);Text(chat.title,fontSize=13.sp,color=MaterialTheme.colorScheme.onSurfaceVariant,maxLines=1,overflow=TextOverflow.Ellipsis)};IconButton(onClick=onClose){Icon(Icons.Outlined.Close,"Закрыть меню")}}
     Spacer(Modifier.height(16.dp))
     Surface(shape=RoundedCornerShape(20.dp),color=MaterialTheme.colorScheme.surfaceContainer){Column{
      ChatToolRow(Icons.Outlined.Delete,stringResource(R.string.recovery_trash),stringResource(R.string.recovery_hint)){page="trash"}
      ChatToolRow(Icons.Outlined.Schedule,"Отложенные сообщения","Выберите время отправки"){page="Отложенные"}
      ChatToolRow(Icons.Outlined.AutoAwesome,"Помощь ИИ","Улучшить текст перед отправкой"){page="Помощь ИИ"}
      if(chat.kind=="group")ChatToolRow(Icons.Outlined.Forum,"Темы беседы","Обсуждения по отдельным темам"){page="Темы"}
      if(chat.peerId>0)ChatToolRow(Icons.Outlined.CardGiftcard,"Подарки","Выбрать подарок собеседнику"){page="Подарки"}
      ChatToolRow(Icons.Outlined.VideoCall,"Комната звонка","Открыть в беседе"){openSection(context,"im/${chat.id}");onClose()}
     }}
    }
   }
  }
  return
 }
 Dialog(onDismissRequest={if(!busy)onClose()},properties=DialogProperties(usePlatformDefaultWidth=false)){Surface(Modifier.fillMaxSize()){
 ChatPanelTheme{
 Scaffold(topBar={TopAppBar(title={Text(page,fontSize=18.sp,fontWeight=FontWeight.SemiBold,maxLines=1,overflow=TextOverflow.Ellipsis)},navigationIcon={if(page!="Возможности чата")IconButton(onClick={page="Возможности чата"},enabled=!busy){Icon(Icons.Outlined.ArrowBack,"Назад")}},actions={IconButton(onClick=onClose,enabled=!busy){Icon(Icons.Outlined.Close,"Закрыть")}})}){padding->
 LazyColumn(Modifier.padding(padding).imePadding().padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
  if(busy)item{LinearProgressIndicator(Modifier.fillMaxWidth())};if(error.isNotBlank())item{Text(error,color=MaterialTheme.colorScheme.error)};if(notice.isNotBlank())item{Text(notice)}
  when(page){
   "Возможности чата"->{items(listOf("Отложенные","Помощь ИИ")+(if(chat.kind=="group")listOf("Темы")else emptyList())+(if(chat.peerId>0)listOf("Подарки")else emptyList())){name->OutlinedButton(onClick={page=name},modifier=Modifier.fillMaxWidth()){Text(name)}};item{OutlinedButton(onClick={openSection(context,"im/${chat.id}");onClose()},modifier=Modifier.fillMaxWidth()){Text("Комната звонка · открыть в беседе")}}}
   "Помощь ИИ"->{item{Text("Провайдеру передаётся только ваш черновик. Ответ можно проверить перед вставкой.")};item{SocialTextField(text.ifBlank{vm.draft},{text=it},label={Text("Текст для улучшения")},modifier=Modifier.fillMaxWidth(),enabled=!busy)};item{Button(enabled=!busy&&(text.ifBlank{vm.draft}).isNotBlank(),onClick={val prompt=text.ifBlank{vm.draft};work{val status=api.request("/ai/status");check(status.optBoolean("text")){"Текстовый ИИ не включён"};aiResult=api.request("/ai/generate",JSONObject().put("kind","text").put("prompt",prompt)).getString("text")}}){Text("Улучшить текст")}};if(aiResult.isNotBlank())item{Text(aiResult);Button(onClick={vm.draft=aiResult.take(4000);onClose()}){Text("Вставить в черновик")}}}
   "Темы"->{item{SocialTextField(title,{title=it.take(100)},label={Text("Название новой темы")},modifier=Modifier.fillMaxWidth());Button(enabled=!busy&&title.isNotBlank(),onClick={work{api.request("/conversations/${chat.id}/topics",JSONObject().put("title",title));title="";reload()}}){Text("Создать тему")}};items(rows){topic->OutlinedButton(onClick={selectedTopic=topic;page="Сообщения темы"},modifier=Modifier.fillMaxWidth()){Text(topic.optString("title")+if(topic.optBoolean("closed"))" · закрыта"else "")}}}
   "Сообщения темы"->{item{Text(selectedTopic?.optString("title").orEmpty());Button(enabled=!busy,onClick={work{rows=api.request("/conversations/${chat.id}/topics/${selectedTopic!!.getLong("id")}/messages").objectItems()}}){Text("Загрузить сообщения")}};items(rows){m->Text(m.optString("body"))};item{SocialTextField(text,{text=it.take(4000)},label={Text("Сообщение в тему")},modifier=Modifier.fillMaxWidth());Button(enabled=!busy&&text.isNotBlank()&&selectedTopic?.optBoolean("closed")==false,onClick={work{api.request("/conversations/${chat.id}/messages",JSONObject().put("body",text).put("topic_id",selectedTopic!!.getLong("id")).put("client_id",java.util.UUID.randomUUID().toString()));text="";notice="Отправлено"}}){Text("Отправить в тему")}}}
   "Отложенные"->{item{SocialTextField(text,{text=it.take(4000)},label={Text("Сообщение")},modifier=Modifier.fillMaxWidth());SocialTextField(whenText,{whenText=it},label={Text("Местное время: дд.мм.гггг чч:мм")},modifier=Modifier.fillMaxWidth());Button(enabled=!busy&&text.isNotBlank(),onClick={work{val at=LocalDateTime.parse(whenText,DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm")).atZone(ZoneId.systemDefault()).toInstant();require(at.isAfter(Instant.now().plusSeconds(30))){"Выберите будущее время"};api.request("/conversations/${chat.id}/scheduled-messages",JSONObject().put("body",text).put("send_at",at.toString()));text="";reload();notice="Сообщение запланировано"}}){Text("Запланировать отправку")}};items(rows){m->Card{Column(Modifier.padding(12.dp)){Text(m.optString("body"));Text(m.optString("send_at")+" · "+m.optString("status"));if(m.optString("status")=="pending")TextButton(enabled=!busy,onClick={work{api.update("/conversations/${chat.id}/scheduled-messages/${m.getLong("id")}",JSONObject(),"DELETE");reload()}}){Text("Отменить отправку")}}}}}
   "Подарки"->{if(gift==null)items(rows){g->OutlinedButton(enabled=!busy,onClick={gift=g}){Text(g.optString("name")+" · "+g.optInt("price")+" монет")}}else item{Text(gift!!.optString("name"));SocialTextField(text,{text=it.take(200)},label={Text("Поздравление")},enabled=!busy&&notice.isBlank());Button(enabled=!busy&&notice.isBlank(),onClick={work{api.request("/users/${chat.peerId}/gifts",JSONObject().put("gift_id",gift!!.getLong("id")).put("message",text).put("anonymous",false).put("idempotency_key",giftKey));notice="Подарок отправлен"}}){Text("Подтвердить за ${gift!!.optInt("price")} монет")}}}
  }
 }
 }
 }}}
}

@Composable private fun ChatToolRow(icon:ImageVector,title:String,subtitle:String,onClick:()->Unit){
 Row(Modifier.fillMaxWidth().clickable(onClick=onClick).padding(horizontal=14.dp,vertical=14.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
  Surface(shape=RoundedCornerShape(12.dp),color=MaterialTheme.colorScheme.primary.copy(alpha=.12f)){Box(Modifier.size(40.dp),contentAlignment=Alignment.Center){Icon(icon,null,tint=MaterialTheme.colorScheme.primary,modifier=Modifier.size(22.dp))}}
  Column(Modifier.weight(1f)){Text(title,fontSize=15.sp,fontWeight=FontWeight.Medium);Text(subtitle,fontSize=12.sp,lineHeight=17.sp,color=MaterialTheme.colorScheme.onSurfaceVariant)}
  Icon(Icons.Outlined.ChevronRight,null,Modifier.size(18.dp),tint=MaterialTheme.colorScheme.onSurfaceVariant)
 }
}

@Composable internal fun MessageActions(vm:MobileModel,line:Line,onSelect:()->Unit,onClose:()->Unit){
 val context=LocalContext.current;var deleting by remember{mutableStateOf(false)};var forwarding by remember{mutableStateOf(false)}
 var report by remember(line.id){mutableStateOf(false)}
 if(report){ReportMessageDialog(vm,line,onClose);return}
 if(deleting){AlertDialog(onDismissRequest=onClose,title={Text("Удалить сообщение?")},text={Text(stringResource(R.string.recovery_delete))},confirmButton={TextButton(onClick={vm.messageAction(line,"delete");onClose()}){Text("Удалить")}},dismissButton={TextButton(onClick=onClose){Text("Отмена")}});return}
 AlertDialog(onDismissRequest=onClose,title={Text(if(forwarding)"Переслать сообщение"else "Сообщение")},text={Column(Modifier.heightIn(max=480.dp).verticalScroll(rememberScrollState())){
 if(forwarding){Text("Текст и вложения будут доступны участникам выбранной беседы.");vm.chats.forEach{c->TextButton(onClick={vm.forwardMessage(c.id,line);onClose()}){Text(c.title)}};if(vm.chatCursor!=null)TextButton(onClick={vm.olderChats()},enabled=!vm.busy){Text("Ещё беседы")}}
 else{
 if(!line.mine&&!line.deleted)TextButton(onClick={report=true}){Text(stringResource(R.string.recovery_report))}
 TextButton(onClick={onSelect();onClose()}){Text("Выбрать сообщение")}
 vm.selected?.id?.let { ImportantAction(vm,it,line.id,onClose) }
 TextButton(onClick={vm.reply=line;vm.editing=null;onClose()}){Text("Ответить")}
 TextButton(onClick={(context.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager).setPrimaryClip(android.content.ClipData.newPlainText("Сообщение",line.body));onClose()}){Text("Копировать текст")}
 TextButton(onClick={forwarding=true},enabled=line.body.isNotBlank()||line.photos.isNotEmpty()||line.media.isNotEmpty()||line.files.isNotEmpty()){Text("Переслать")}
 TextButton(onClick={vm.messageAction(line,"pin");onClose()}){Text("Закрепить")}
 if(line.mine&&!line.deleted){if(!line.encrypted)TextButton(onClick={vm.beginEdit(line);onClose()}){Text("Редактировать")};TextButton(onClick={deleting=true}){Text("Удалить")}}
 }
 }},confirmButton={TextButton(onClick=onClose){Text("Закрыть")}})
}

@Composable private fun ImportantAction(vm:MobileModel, conversation:Long, mid:Long, close:()->Unit) {
    val scope = rememberCoroutineScope()
    var marked by remember(conversation,mid) { mutableStateOf<Boolean?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    LaunchedEffect(conversation,mid) {
        try {
            val ids = vm.api.request("/conversations/$conversation/important",allowOffline=false).getJSONArray("message_ids")
            marked = (0 until ids.length()).any { ids.getLong(it)==mid }
        } catch(e:CancellationException) { throw e }
          catch(e:Exception) { error=mobileOperationError(e) }
    }
    if(error.isNotBlank()) Text(error,color=MaterialTheme.colorScheme.error)
    TextButton(enabled=marked!=null && !busy,onClick={
        busy=true
        scope.launch {
            try {
                val method=if(marked==true) "DELETE" else "PUT"
                vm.api.update("/conversations/$conversation/messages/$mid/important",JSONObject(),method)
                close()
            } catch(e:CancellationException) { throw e }
              catch(e:Exception) { error=mobileOperationError(e) }
              finally { busy=false }
        }
    }) {
        Text(stringResource(when(marked) {
            true -> R.string.stars_remove
            false -> R.string.stars_add
            null -> R.string.stars_loading
        }))
    }
}
