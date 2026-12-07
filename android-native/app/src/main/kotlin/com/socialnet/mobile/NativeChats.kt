package com.socialnet.mobile
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

private fun chatTime(at:String)=runCatching{java.time.Instant.parse(at).atZone(java.time.ZoneId.systemDefault()).format(java.time.format.DateTimeFormatter.ofPattern("HH:mm"))}.getOrDefault("")
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable fun ColumnScope.ChatContent(vm:MobileModel,onAttach:()->Unit){
 val context=LocalContext.current
 var messageSearch by remember{mutableStateOf(false)}
 if(messageSearch)ChatMessageSearch(vm,onClose={messageSearch=false})
 if(vm.selected==null){
 var query by remember{mutableStateOf("")};var filter by remember{mutableIntStateOf(0)}
 Row(verticalAlignment=Alignment.CenterVertically){SocialSearch(query,{query=it},"Поиск чатов",Modifier.weight(1f));IconButton(onClick={messageSearch=true}){Icon(Icons.Default.Search,"Поиск по всей переписке")};IconButton(onClick={vm.refresh()},enabled=!vm.busy){Icon(Icons.Default.Refresh,"Обновить")}}
 SocialTabs(listOf("Все","Личные","Группы","Непрочитанные"),filter){filter=it}
 val shown=vm.chats.filter{(it.title+" "+it.preview).contains(query,true)&&when(filter){1->it.kind=="direct";2->it.kind!="direct";3->it.unread>0;else->true}}
 Box(Modifier.weight(1f).fillMaxWidth()){
 LazyColumn(Modifier.fillMaxSize(),contentPadding=PaddingValues(bottom=80.dp)){
 if(shown.isEmpty())item{Text("Чатов пока нет",Modifier.padding(16.dp))}
 items(shown,key={it.id}){chat->Surface(onClick={vm.open(chat)},enabled=!vm.busy){Row(Modifier.fillMaxWidth().padding(vertical=12.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
 if(chat.avatar.isNotBlank()&&chat.avatar!="null")RemoteArtwork(vm.api,chat.avatar,Modifier.size(56.dp).clip(CircleShape))else Box(Modifier.size(56.dp).background(MaterialTheme.colorScheme.primaryContainer,CircleShape),contentAlignment=Alignment.Center){Text(chat.title.take(1),style=MaterialTheme.typography.headlineSmall,color=MaterialTheme.colorScheme.primary)}
 Column(Modifier.weight(1f)){Text(chat.title,maxLines=1,overflow=TextOverflow.Ellipsis,style=MaterialTheme.typography.titleMedium);Text(chat.preview.ifBlank{"Вложение"},maxLines=1,overflow=TextOverflow.Ellipsis,color=MaterialTheme.colorScheme.onSurfaceVariant)}
 Column(horizontalAlignment=Alignment.End){Text(chatTime(chat.at),style=MaterialTheme.typography.labelSmall,color=MaterialTheme.colorScheme.onSurfaceVariant);if(chat.unread>0)Badge(containerColor=MaterialTheme.colorScheme.primary){Text(chat.unread.toString(),Modifier.padding(4.dp))}}
 }}}
 }
 if(vm.chatCursor!=null)TextButton(onClick={vm.olderChats()},enabled=!vm.busy,modifier=Modifier.align(Alignment.BottomStart)){Text("Ещё беседы")}
 FloatingActionButton(onClick={openSection(context,"im")},modifier=Modifier.align(Alignment.BottomEnd).padding(12.dp)){Icon(Icons.Default.Edit,"Новая беседа")}
 }
 }else{ ChatConversation(vm,onAttach) }
}
