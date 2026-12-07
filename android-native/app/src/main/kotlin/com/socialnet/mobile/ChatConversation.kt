package com.socialnet.mobile

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private fun messageClock(at:String)=runCatching{java.time.Instant.parse(at).atZone(java.time.ZoneId.systemDefault()).format(java.time.format.DateTimeFormatter.ofPattern("HH:mm"))}.getOrDefault("")

@OptIn(ExperimentalFoundationApi::class)
@Composable internal fun ColumnScope.ChatConversation(vm:MobileModel,onAttach:()->Unit){
 val chat=vm.selected?:return;val context=LocalContext.current;val colors=chatColors()
 val scroll=rememberLazyListState();var positioned by remember(chat.id){mutableStateOf(false)}
 var stickers by remember(chat.id){mutableStateOf(false)};var attachments by remember(chat.id){mutableStateOf(false)}
 var action by remember(chat.id){mutableStateOf<Line?>(null)};var recording by remember(chat.id){mutableStateOf("")}
 var selection by remember(chat.id){mutableStateOf(setOf<Long>())}
 var photoGallery by remember(chat.id){mutableStateOf<List<org.json.JSONObject>?>(null)}
 var photoIndex by remember(chat.id){mutableIntStateOf(0)}
 photoGallery?.let{PhotoViewer(vm.api,it,photoIndex){photoGallery=null}}
 action?.let{line->MessageActions(vm,line,onSelect={selection=selection+line.id},onClose={action=null})}
 if(vm.chatPanel.isNotBlank())ChatToolDialog(vm,vm.chatPanel){vm.chatPanel=""}
 if(recording.isNotBlank())ChatRecording(recording=="video",onAttach={vm.attach(it)},onClose={recording=""})
 if(stickers)NativeStickers(vm.stickers,vm.api,onSelect={vm.chooseSticker(it);stickers=false},onClose={stickers=false})
 LaunchedEffect(chat.id,vm.focusedMessage){vm.focusedMessage?.let{id->val index=vm.lines.indexOfFirst{it.id==id};if(index>=0){scroll.scrollToItem(index+if(vm.messageCursor!=null)1 else 0);positioned=true}}}
 LaunchedEffect(chat.id,vm.lines.lastOrNull()?.id){
  if(!vm.viewingHistory&&vm.lines.isNotEmpty()&&(!positioned||scroll.layoutInfo.visibleItemsInfo.lastOrNull()?.index?:0 >= vm.lines.size-4)){
   scroll.animateScrollToItem(vm.lines.lastIndex+if(vm.messageCursor!=null)1 else 0);positioned=true
  }
 }
 Box(Modifier.weight(1f).fillMaxWidth()){
  ChatBackdrop(Modifier.matchParentSize())
  CompositionLocalProvider(LocalContentColor provides colors.ink){
   Column(Modifier.fillMaxSize()){
    if(selection.isNotEmpty())Surface(color=colors.glass){Row(Modifier.padding(start=16.dp),verticalAlignment=Alignment.CenterVertically){
     Text("Выбрано: ${selection.size}",Modifier.weight(1f),fontSize=14.sp)
     TextButton(onClick={(context.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager).setPrimaryClip(android.content.ClipData.newPlainText("Сообщения",vm.lines.filter{it.id in selection}.joinToString("\n"){it.body}));selection=emptySet()}){Text("Копировать")}
     IconButton(onClick={selection=emptySet()}){Icon(Icons.Default.Close,"Отменить выбор")}
    }}
    BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()){
     val bubbleWidth=maxWidth*.82f
     LazyColumn(state=scroll,modifier=Modifier.fillMaxSize(),contentPadding=PaddingValues(horizontal=12.dp,vertical=8.dp),verticalArrangement=Arrangement.spacedBy(5.dp)){
      if(vm.messageCursor!=null)item(key="older"){Box(Modifier.fillMaxWidth(),contentAlignment=Alignment.Center){TextButton(onClick={vm.olderMessages()},enabled=!vm.busy){Text("Предыдущие сообщения",color=colors.ink)}}}
      if(vm.lines.isEmpty())item{Box(Modifier.fillMaxWidth().padding(24.dp),contentAlignment=Alignment.Center){Text(if(vm.busy)"Загрузка сообщений…"else "Начните общение",color=colors.muted)}}
      itemsIndexed(vm.lines,key={_,line->line.id}){i,line->
       val date=feedDate(line.at).substringBefore(',');val previous=vm.lines.getOrNull(i-1)?.let{feedDate(it.at).substringBefore(',')}
       if(date!=previous)Box(Modifier.fillMaxWidth().padding(vertical=8.dp),contentAlignment=Alignment.Center){Surface(shape=RoundedCornerShape(16.dp),color=colors.glass,contentColor=colors.muted){Text(date,Modifier.padding(horizontal=12.dp,vertical=4.dp),fontSize=12.sp)}}
       Row(Modifier.fillMaxWidth(),horizontalArrangement=if(line.mine)Arrangement.End else Arrangement.Start,verticalAlignment=Alignment.CenterVertically){
        if(selection.isNotEmpty())Checkbox(checked=line.id in selection,onCheckedChange={selection=if(it)selection+line.id else selection-line.id})
        Surface(border=if(line.id==vm.focusedMessage)BorderStroke(2.dp,colors.accent)else null,shape=RoundedCornerShape(topStart=18.dp,topEnd=18.dp,bottomStart=if(line.mine)18.dp else 5.dp,bottomEnd=if(line.mine)5.dp else 18.dp),color=if(line.mine)colors.outgoing else colors.incoming,contentColor=colors.ink,
         modifier=Modifier.widthIn(max=bubbleWidth).combinedClickable(onClick={if(selection.isNotEmpty())selection=if(line.id in selection)selection-line.id else selection+line.id},onLongClickLabel="Действия с сообщением",onLongClick={action=line}).semantics{customActions=listOf(CustomAccessibilityAction("Действия с сообщением"){action=line;true})}){
         Column(Modifier.padding(horizontal=12.dp,vertical=8.dp)){
          if(line.body.isNotBlank())SafeLinkText(line.body)
          line.photos.forEachIndexed{index,url->RemoteArtwork(vm.api,url,Modifier.width(bubbleWidth-24.dp).heightIn(min=140.dp,max=320.dp).aspectRatio(1f).clip(RoundedCornerShape(12.dp)).clickable(role=Role.Button,onClickLabel="Открыть фото из сообщения"){photoIndex=index;photoGallery=line.photos.mapIndexed{i,path->org.json.JSONObject().put("id","${line.id}-$i").put("url",path)}},fit=true)}
          line.media.forEach{a->ChatMediaPreview(vm.api,a.optString("url"),a.optString("kind")=="video")}
          line.files.forEach{f->TextButton(onClick={vm.openFile(f.second,f.first)},enabled=!vm.busy){Icon(Icons.Default.AttachFile,null);Text(f.first)}}
          Text(messageClock(line.at),Modifier.align(Alignment.End).padding(top=2.dp),fontSize=11.sp,lineHeight=14.sp,color=colors.muted)
         }
        }
       }
      }
     }
    }
    if(vm.viewingHistory)TextButton(onClick={vm.latestMessages()},enabled=!vm.busy,modifier=Modifier.align(Alignment.CenterHorizontally)){Text("К новым сообщениям")}
    if(vm.pending.isNotEmpty())LazyColumn(Modifier.heightIn(max=100.dp).padding(horizontal=12.dp)){items(vm.pending,key={it.id}){op->Row(verticalAlignment=Alignment.CenterVertically){Text(op.text+if(op.error.isNotBlank())" · "+op.error else if(op.status=="failed")" · Ошибка отправки"else " · Ожидает отправки",Modifier.weight(1f),maxLines=2,fontSize=12.sp);if(op.status=="failed")IconButton(onClick={vm.retry(op.id)}){Icon(Icons.Default.Refresh,"Повторить")}}}}
    if(vm.attachment!=null)ChatDraftStrip(vm.attachmentName.ifBlank{"Файл прикреплён"},onRemove={vm.attach(null)})
    if(vm.draftError.isNotBlank())Text(vm.draftError,color=MaterialTheme.colorScheme.error,modifier=Modifier.padding(horizontal=12.dp),fontSize=12.sp)
    else if(vm.savingDraft)Text("Сохранение черновика…",color=colors.muted,modifier=Modifier.padding(horizontal=12.dp),fontSize=11.sp)
    if(vm.reply!=null||vm.editing!=null)ChatDraftStrip((if(vm.editing!=null)"Редактирование: "else "Ответ: ")+(vm.editing?:vm.reply)!!.body.take(80),onRemove={if(vm.editing!=null)vm.draft="";vm.editing=null;vm.reply=null})
    vm.sticker?.let{sticker->Row(Modifier.padding(horizontal=12.dp),verticalAlignment=Alignment.CenterVertically){RemoteArtwork(vm.api,sticker.url,Modifier.size(56.dp),fit=true);Text(sticker.title,Modifier.weight(1f),fontSize=13.sp);IconButton(onClick={vm.sticker=null}){Icon(Icons.Default.Close,"Убрать стикер")}}}
    Row(Modifier.fillMaxWidth().padding(horizontal=10.dp,vertical=8.dp),verticalAlignment=Alignment.Bottom,horizontalArrangement=Arrangement.spacedBy(8.dp)){
     Surface(modifier=Modifier.weight(1f),color=colors.glass,contentColor=colors.ink,shape=RoundedCornerShape(26.dp)){
      Row(verticalAlignment=Alignment.CenterVertically){
       Box{
        IconButton(onClick={attachments=true},enabled=!vm.busy&&vm.editing==null){Icon(Icons.Default.AttachFile,"Прикрепить")}
        DropdownMenu(expanded=attachments,onDismissRequest={attachments=false}){
         DropdownMenuItem(text={Text("Фото или файл")},leadingIcon={Icon(Icons.Default.AttachFile,null)},onClick={attachments=false;onAttach()})
         DropdownMenuItem(text={Text("Видеосообщение")},leadingIcon={Icon(Icons.Default.Videocam,null)},onClick={attachments=false;recording="video"})
        }
       }
       BasicTextField(value=vm.draft,onValueChange={if(it.length<=4000)vm.draft=it},enabled=!vm.busy,modifier=Modifier.weight(1f).heightIn(min=48.dp).padding(vertical=13.dp).semantics{contentDescription="Сообщение"},textStyle=MaterialTheme.typography.bodyLarge.copy(color=colors.ink,fontSize=16.sp),cursorBrush=SolidColor(colors.accent),maxLines=5,decorationBox={inner->Box{if(vm.draft.isEmpty())Text("Сообщение",fontSize=16.sp,color=colors.muted);inner()}})
       IconButton(onClick={stickers=true},enabled=!vm.busy&&vm.editing==null){Icon(Icons.Default.EmojiEmotions,"Стикеры")}
      }
     }
     val canSend=vm.draft.isNotBlank()||vm.attachment!=null||vm.sticker!=null
     FilledIconButton(onClick={if(canSend)vm.send()else recording="voice"},enabled=!vm.busy&&(canSend||vm.editing==null),modifier=Modifier.size(48.dp),shape=RoundedCornerShape(20.dp),colors=IconButtonDefaults.filledIconButtonColors(containerColor=if(canSend)colors.accent else colors.glass,contentColor=if(canSend)colors.background else colors.ink)){
      if(canSend)Icon(Icons.AutoMirrored.Filled.Send,"Отправить")else Icon(Icons.Default.Mic,"Записать голосовое")
     }
    }
   }
  }
 }
}

@Composable private fun ChatDraftStrip(text:String,onRemove:()->Unit){
 val colors=chatColors()
 Surface(color=colors.glass,shape=RoundedCornerShape(12.dp),modifier=Modifier.padding(horizontal=12.dp,vertical=3.dp)){
  Row(Modifier.padding(start=12.dp),verticalAlignment=Alignment.CenterVertically){Text(text,Modifier.weight(1f),maxLines=2,fontSize=13.sp,color=colors.ink);IconButton(onClick=onRemove){Icon(Icons.Default.Close,"Убрать из черновика",tint=colors.muted)}}
 }
}
