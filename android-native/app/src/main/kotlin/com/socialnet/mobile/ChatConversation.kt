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
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.style.TextOverflow
import androidx.activity.compose.BackHandler
import kotlinx.coroutines.flow.first
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private fun messageClock(at:String)=runCatching{java.time.Instant.parse(at).atZone(java.time.ZoneId.systemDefault()).format(java.time.format.DateTimeFormatter.ofPattern("HH:mm"))}.getOrDefault("")

@OptIn(ExperimentalFoundationApi::class)
@Composable internal fun ColumnScope.ChatConversation(vm:MobileModel,onAttach:()->Unit){
 val chat=vm.selected?:return;val context=LocalContext.current;val colors=chatColors()
 val transferStates by vm.attachmentTransfers.collectAsState()
 val scroll=rememberLazyListState();var positioned by remember(chat.id){mutableStateOf(false)}
 var stickers by remember(chat.id){mutableStateOf(false)};var attachments by remember(chat.id){mutableStateOf(false)}
 val selection=vm.selectedIds
 val picked=remember(vm.lines,selection){pickedLines(vm.lines,selection)}
 val reactions=rememberChatReactions(vm,chat.id,scroll)
 val focus=LocalFocusManager.current
 val firstUnread=remember(chat,vm.lines){unreadBoundary(chat,vm.lines)}
 var sawBoundary by remember(chat.id,firstUnread){mutableStateOf(false)}
 var returningToLatest by remember(chat.id){mutableStateOf(false)}
 LaunchedEffect(chat.id,firstUnread){
  if(firstUnread!=null){
   snapshotFlow{scroll.layoutInfo.visibleItemsInfo.any{it.key==firstUnread}}.first{it}
   sawBoundary=true
  }
 }
 val actionLabel=stringResource(R.string.chat_actions)
 val selectedId=selection.singleOrNull()
 BackHandler(selection.isNotEmpty()){if(!vm.busy)vm.clearSelection()}
 ReactionParticipants(reactions,vm.lines)
 var videoMode by androidx.compose.runtime.saveable.rememberSaveable{mutableStateOf(false)}
 val noteScope=rememberCoroutineScope()
 val noteOwner=vm.recordingOwner
 var style by remember(noteOwner,chat.id){mutableStateOf(ChatPreferences.read(context,noteOwner,chat.id))}
 val note=remember(chat.id,noteOwner){ChatNoteRecorder(context,noteScope){uri->vm.sendRecordedNote(noteOwner,chat.id,uri)}}
 val composerLocked=note.active||note.sending||note.retry
 var cloudBox by remember(noteOwner,chat.id){mutableStateOf(false)}
 var cloudEnabled by remember(noteOwner){mutableStateOf<Boolean?>(null)}
 LaunchedEffect(attachments,noteOwner){
  if(attachments&&noteOwner>0&&cloudEnabled==null){
   try {
    cloudEnabled=vm.api.request("/auth/providers").objectItems("services").any {
     it.optString("id")=="cloudbox" && it.optString("url").trimEnd('/')==CLOUD_BOX_ORIGIN
    }
   } catch(e:kotlinx.coroutines.CancellationException){throw e}
   catch(_:Exception){ /* Recheck when the attachment menu opens again. */ }
  }
 }
 if(cloudBox)key(noteOwner,chat.id){CloudBoxDialog(vm.draft,!vm.busy&&!composerLocked&&vm.editing==null,{cloudBox=false}){link->
  if(vm.recordingOwner==noteOwner&&vm.selected?.id==chat.id&&!vm.busy&&vm.editing==null&&!composerLocked){
   cloudBoxDraft(vm.draft,link)?.let{vm.draft=it;cloudBox=false}
  }
 }}
 val recordPermission=androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.RequestMultiplePermissions()){grants->
  note.notice(if(grants.values.all{it})"Разрешение получено. Удерживайте кнопку для записи."else "Для записи разрешите доступ к микрофону и камере.")
 }
 fun startNote(){
  val permissions=if(videoMode)arrayOf(android.Manifest.permission.RECORD_AUDIO,android.Manifest.permission.CAMERA)else arrayOf(android.Manifest.permission.RECORD_AUDIO)
  if(permissions.all{context.checkSelfPermission(it)==android.content.pm.PackageManager.PERMISSION_GRANTED})note.begin(videoMode)
  else recordPermission.launch(permissions)
 }
 var photoGallery by remember(chat.id){mutableStateOf<List<org.json.JSONObject>?>(null)}
 var photoIndex by remember(chat.id){mutableIntStateOf(0)}
 photoGallery?.let{PhotoViewer(vm.api,it,photoIndex){photoGallery=null}}
 if(vm.chatPanel.isNotBlank())key(noteOwner,chat.id,vm.chatPanel){
  when(vm.chatPanel){
   "members" -> if(chat.kind=="group")GroupMembers(vm,chat){vm.chatPanel=""}
   "preferences" -> ChatPreferencesDialog(style,{vm.chatPanel=""}){updated->
    if(noteOwner>0&&vm.recordingOwner==noteOwner&&vm.selected?.id==chat.id){
     ConversationNotifications.configure(context,noteOwner,chat.id,style,updated)
     style=updated
     vm.chatPanel=""
    }
   }
   else -> ChatToolDialog(vm,vm.chatPanel){vm.chatPanel=""}
  }
 }
 if(stickers)key(noteOwner, chat.id){NativeStickers(vm.stickers,vm.api,onLive={uri->
  if(!vm.busy && !composerLocked && vm.editing==null && vm.recordingOwner==noteOwner && vm.selected?.id==chat.id){
   vm.attachFiles(noteOwner,chat.id,listOf(uri))
   stickers=false
  }
 },onSelect={vm.chooseSticker(it);stickers=false},onClose={stickers=false},onEmoji={icon->
  if(vm.draft.length+icon.length>4000)false else {vm.draft+=icon;true}
 })}
 LaunchedEffect(chat.id,vm.focusedMessage){vm.focusedMessage?.let{id->val index=vm.lines.indexOfFirst{it.id==id};if(index>=0){scroll.scrollToItem(index+if(vm.messageCursor!=null)1 else 0);positioned=true}}}
 LaunchedEffect(chat.id,vm.lines.lastOrNull()?.id,vm.viewingHistory){
  if(!vm.viewingHistory && vm.lines.isNotEmpty() && selection.isEmpty()){
   val offset=if(vm.messageCursor!=null)1 else 0
   val unreadIndex=vm.lines.indexOfFirst{it.id==firstUnread}
   if(returningToLatest){
    scroll.scrollToItem(vm.lines.lastIndex+offset)
    positioned=true
    returningToLatest=false
   }else if(!positioned){
    scroll.scrollToItem((if(unreadIndex>=0)unreadIndex else vm.lines.lastIndex)+offset)
    positioned=true
   }else if((scroll.layoutInfo.visibleItemsInfo.lastOrNull()?.index?:0)>=vm.lines.size-4){
    scroll.animateScrollToItem(vm.lines.lastIndex+offset)
   }
  }
 }
 LaunchedEffect(chat.id,selectedId){
  if(selectedId!=null){
   focus.clearFocus()
   val index=vm.lines.indexOfFirst{it.id==selectedId}
   if(index>=0){
    withFrameNanos{}
    val info=scroll.layoutInfo
    val item=info.visibleItemsInfo.firstOrNull{it.key==selectedId}
    if(item==null || item.offset<0 || item.offset+item.size>info.viewportEndOffset)
     scroll.scrollToItem(index+if(vm.messageCursor!=null)1 else 0)
   }
  }
 }
 val newest=vm.lines.lastOrNull()
 val unread=vm.chats.firstOrNull{it.id==chat.id}?.unread?:chat.unread
 val boundaryReady=firstUnread==null || sawBoundary || (vm.lines.firstOrNull()?.id ?: Long.MAX_VALUE)<=firstUnread
 LaunchedEffect(chat.id,newest?.id,vm.viewingHistory,unread,selection.isEmpty(),boundaryReady){
  if(newest!=null && unread>0 && !vm.viewingHistory && selection.isEmpty() && boundaryReady){
   snapshotFlow{scroll.layoutInfo.visibleItemsInfo.lastOrNull()?.key==newest.id}.first{it}
   vm.markVisibleRead(chat.id,newest.id)
  }
 }
 Box(Modifier.weight(1f).fillMaxWidth()){
  ChatWallpaperView(style.wallpaper,Modifier.matchParentSize())
  CompositionLocalProvider(LocalContentColor provides colors.ink){
   Column(Modifier.fillMaxSize()){
    if(selection.isNotEmpty())SelectionHeader(vm,chat.id,picked)
    if(reactions.error || reactions.writeFailed)TextButton(onClick={reactions.writeFailed=false;reactions.revision++}){
     Text(stringResource(R.string.chat_retry_reactions))
    }
    if(firstUnread!=null && unread>0 && !vm.viewingHistory && vm.lines.isNotEmpty() && firstUnread<vm.lines.first().id){
     TextButton(onClick={vm.jumpToMessage(org.json.JSONObject().put("conversation_id",chat.id).put("id",firstUnread))},
      enabled=!vm.busy && selection.isEmpty(),modifier=Modifier.align(Alignment.CenterHorizontally)){
      Text(stringResource(R.string.chat_new))
     }
    }
    BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()){
     val bubbleWidth=maxWidth*.82f
     val reactionTarget=picked.singleOrNull()?.takeIf { it.id==selectedId && !it.service && !it.deleted }
     LazyColumn(state=scroll,modifier=Modifier.fillMaxSize().padding(top=if(reactionTarget!=null)60.dp else 0.dp),contentPadding=PaddingValues(horizontal=12.dp,vertical=8.dp),verticalArrangement=Arrangement.spacedBy(5.dp)){
      if(vm.messageCursor!=null)item(key="older"){Box(Modifier.fillMaxWidth(),contentAlignment=Alignment.Center){TextButton(onClick={vm.olderMessages()},enabled=!vm.busy){Text("Предыдущие сообщения",color=colors.ink)}}}
      if(vm.lines.isEmpty())item{Box(Modifier.fillMaxWidth().padding(24.dp),contentAlignment=Alignment.Center){Text(if(vm.busy)"Загрузка сообщений…"else "Начните общение",color=colors.muted)}}
      itemsIndexed(vm.lines,key={_,line->line.id}){i,line->
       val date=feedDate(line.at).substringBefore(',');val previous=vm.lines.getOrNull(i-1)?.let{feedDate(it.at).substringBefore(',')}
       if(date!=previous)Box(Modifier.fillMaxWidth().padding(vertical=8.dp),contentAlignment=Alignment.Center){Surface(shape=RoundedCornerShape(16.dp),color=colors.glass,contentColor=colors.muted){Text(date,Modifier.padding(horizontal=12.dp,vertical=4.dp),fontSize=12.sp)}}
       if(line.id==firstUnread)Surface(Modifier.fillMaxWidth().padding(vertical=6.dp),color=colors.accent){
        Box(contentAlignment=Alignment.Center){Text(stringResource(R.string.chat_new),color=colors.background,
         modifier=Modifier.padding(vertical=5.dp),style=MaterialTheme.typography.labelLarge)}
       }
       val checked=line.id in selection
       fun select(){if(!composerLocked && !reactions.writing)vm.toggleSelection(line)}
       Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
        if(selection.isNotEmpty())Checkbox(checked=checked,enabled=!line.deleted&&!vm.busy,onCheckedChange={select()})
        Box(Modifier.weight(1f),contentAlignment=if(line.mine)Alignment.CenterEnd else Alignment.CenterStart){
         Surface(border=if(checked||line.id==vm.focusedMessage)BorderStroke(2.dp,colors.accent)else null,
          shape=RoundedCornerShape(topStart=18.dp,topEnd=18.dp,bottomStart=if(line.mine)18.dp else 5.dp,bottomEnd=if(line.mine)5.dp else 18.dp),
          color=if(line.mine)colors.outgoing else colors.incoming,contentColor=colors.ink,
          modifier=Modifier.widthIn(max=bubbleWidth).combinedClickable(
           enabled=!line.deleted && !composerLocked,
           onClick={if(selection.isNotEmpty())select()},onLongClickLabel=actionLabel,onLongClick={select()})
           .semantics{if(!line.deleted)customActions=listOf(CustomAccessibilityAction(actionLabel){select();true})}){
         Box {
         Column(Modifier.padding(horizontal=12.dp,vertical=8.dp)){
          line.quote?.let{quote->
           val removed=quote.deleted || vm.lines.any{it.id==quote.id && it.deleted}
           Surface(Modifier.widthIn(max=bubbleWidth-24.dp).padding(bottom=5.dp)
            .combinedClickable(enabled=!removed && !vm.busy && selection.isEmpty(),onClickLabel=stringResource(R.string.chat_jump),
             onLongClickLabel=actionLabel,onLongClick={select()},onClick={
             vm.jumpToMessage(org.json.JSONObject().put("conversation_id",chat.id).put("id",quote.id))
            }),shape=RoundedCornerShape(9.dp),color=colors.accent.copy(alpha=.11f),contentColor=colors.ink){
            Column(Modifier.padding(horizontal=10.dp,vertical=6.dp)){
             if(removed)Text(stringResource(R.string.chat_original_deleted),style=MaterialTheme.typography.bodySmall)
             else{
              Text(quote.author,color=colors.accent,style=MaterialTheme.typography.labelLarge,maxLines=1,overflow=TextOverflow.Ellipsis)
              Text(quote.snippet.ifBlank{stringResource(R.string.stars_attachment)},maxLines=2,overflow=TextOverflow.Ellipsis,style=MaterialTheme.typography.bodySmall)
             }
            }
           }
          }
          if(line.deleted)Text(stringResource(R.string.chat_deleted))
          else if(line.encrypted)Text(stringResource(R.string.stars_encrypted))
          else if(line.body.isNotBlank())SafeLinkText(line.body)
          albumOrder(line).forEach { (kind,index) ->
           when(kind){
            AlbumKind.PHOTO -> {val url=line.photos[index];RemoteArtwork(vm.api,url,Modifier.width(bubbleWidth-24.dp).heightIn(min=140.dp,max=320.dp).aspectRatio(1f).clip(RoundedCornerShape(12.dp)).combinedClickable(role=Role.Button,onClickLabel="Открыть фото из сообщения",onLongClickLabel=actionLabel,onLongClick={select()},onClick={photoIndex=index;photoGallery=line.photos.mapIndexed{i,path->org.json.JSONObject().put("id","${line.id}-$i").put("url",path)}}),fit=true)}
            AlbumKind.MEDIA -> {
           val a=line.media[index]
           val url = a.optString("url")
           ChatMediaPreview(vm.api, url, a.optString("kind") == "video")
           if (a.optString("kind") == "voice" && !line.deleted && !line.encrypted && !line.service) {
            SocialVoiceAction(vm.api, chat.id, line.id, url)
           }
          }
            AlbumKind.FILE -> {
           val f=line.files[index]
           val title=f.first.lowercase().removeSuffix(".gif")
           val open: @Composable ()->Unit = {TextButton(onClick={vm.openFile(f.second,f.first)},enabled=!vm.busy){Icon(Icons.Default.AttachFile,null);Text(f.first)}}
           if(liveFileName.matches(title+".gif") && f.second.startsWith("/api/v1/documents/")){
            LiveGif(f.second,Modifier.size(184.dp),load={vm.api.download(vm.api.mediaPath(f.second))},fallback=open)
           }else open()
            }
           }
          }
          if(!line.deleted)ReactionCounts(reactions,line.id,selection.isNotEmpty()){select()}
          Text(messageClock(line.at),Modifier.align(Alignment.End).padding(top=2.dp),fontSize=11.sp,lineHeight=14.sp,color=colors.muted)
         }
         if(selection.isNotEmpty() && !line.deleted)Box(Modifier.matchParentSize().clickable{select()})
         }
         }
        }
       }
      }
     }
     if(reactionTarget!=null){
      Box(Modifier.align(Alignment.TopEnd).padding(horizontal=12.dp,vertical=4.dp).heightIn(max=maxHeight*.72f)){
       ReactionPicker(reactions,reactionTarget.id)
      }
     }
    }
    if(vm.viewingHistory)TextButton(onClick={returningToLatest=true;vm.latestMessages()},enabled=!vm.busy && selection.isEmpty(),modifier=Modifier.align(Alignment.CenterHorizontally)){Text(stringResource(R.string.chat_latest))}
    if(selection.isNotEmpty())SelectionFooter(vm,picked) else {
    if(vm.pending.isNotEmpty())LazyColumn(Modifier.heightIn(max=220.dp).padding(horizontal=12.dp)){items(vm.pending,key={it.id}){op->
     Column {
      Row(verticalAlignment=Alignment.CenterVertically){Text(op.text+if(op.error.isNotBlank())" · "+op.error else if(op.status=="failed")" · Ошибка отправки"else " · Ожидает отправки",Modifier.weight(1f),maxLines=2,fontSize=12.sp);if(op.status=="failed")IconButton(onClick={vm.retry(op.id)}){Icon(Icons.Default.Refresh,"Повторить сообщение")}}
      if(op.attachments.isNotEmpty())LazyRow(horizontalArrangement=Arrangement.spacedBy(8.dp),contentPadding=PaddingValues(vertical=6.dp)){
       items(op.attachments,key={it.id}){file->AttachmentTransferCard(transferStates[file.id]?:file,retry={vm.retryAttachment(op.id,file.id)})}
      }
     }
    }}
    androidx.compose.animation.AnimatedVisibility(vm.attachments.isNotEmpty()){
     Column(Modifier.fillMaxWidth().padding(horizontal=12.dp)){
      Text("Вложения · ${vm.attachments.size} / $MAX_CHAT_ATTACHMENTS",fontSize=12.sp,color=colors.muted)
      LazyRow(horizontalArrangement=Arrangement.spacedBy(8.dp),contentPadding=PaddingValues(vertical=6.dp)){
       itemsIndexed(vm.attachments,key={_,file->file.id}){index,file->
        Column(Modifier.animateItem()){
        if(vm.attachments.size>1)Row(Modifier.width(240.dp),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){
         IconButton({vm.moveAttachment(file.id,-1)},enabled=index>0&&!vm.busy){
          Icon(Icons.Default.ChevronLeft,"Переместить раньше · ${file.name}")
         }
         Text("${index+1} из ${vm.attachments.size}",style=MaterialTheme.typography.labelLarge)
         IconButton({vm.moveAttachment(file.id,1)},enabled=index<vm.attachments.lastIndex&&!vm.busy){
          Icon(Icons.Default.ChevronRight,"Переместить позже · ${file.name}")
         }
        }
        AttachmentTransferCard(PendingAttachment(file.id,file.name,"draft",bytes=file.size),remove=if(vm.busy)null else ({vm.removeAttachment(file.id)}))
        }
       }
      }
     }
    }
    if(vm.draftError.isNotBlank())Text(vm.draftError,color=MaterialTheme.colorScheme.error,modifier=Modifier.padding(horizontal=12.dp),fontSize=12.sp)
    else if(vm.savingDraft)Text("Сохранение черновика…",color=colors.muted,modifier=Modifier.padding(horizontal=12.dp),fontSize=11.sp)
    if(vm.reply!=null||vm.editing!=null)ChatDraftStrip(stringResource(if(vm.editing!=null)R.string.chat_editing else R.string.chat_replying,(vm.editing?:vm.reply)!!.body.take(80).ifBlank{stringResource(R.string.stars_attachment)}),onRemove={if(vm.editing!=null)vm.draft="";vm.editing=null;vm.reply=null})
    vm.sticker?.let{sticker->Row(Modifier.padding(horizontal=12.dp),verticalAlignment=Alignment.CenterVertically){RemoteArtwork(vm.api,sticker.url,Modifier.size(56.dp),fit=true);Text(sticker.title,Modifier.weight(1f),fontSize=13.sp);IconButton(onClick={vm.sticker=null}){Icon(Icons.Default.Close,"Убрать стикер")}}}
    ChatNoteStatus(note)
    Row(Modifier.fillMaxWidth().padding(horizontal=10.dp,vertical=8.dp),verticalAlignment=Alignment.Bottom,horizontalArrangement=Arrangement.spacedBy(8.dp)){
     Surface(modifier=Modifier.weight(1f),color=colors.glass,contentColor=colors.ink,shape=RoundedCornerShape(26.dp)){
      Row(verticalAlignment=Alignment.CenterVertically){
       Box{
        IconButton(onClick={attachments=true},enabled=!vm.busy&&vm.editing==null&&!composerLocked){Icon(Icons.Default.AttachFile,"Прикрепить")}
        SocialDropdownMenu(expanded=attachments,onDismissRequest={attachments=false}){
         SocialDropdownMenuItem(text={Text("Фото и файлы")},leadingIcon={Icon(Icons.Default.AttachFile,null)},onClick={attachments=false;onAttach()})
         if(cloudEnabled==true)SocialDropdownMenuItem(text={Text("CloudBox")},leadingIcon={Icon(Icons.Default.Cloud,null)},onClick={attachments=false;cloudBox=true})
         SocialDropdownMenuItem(text={Text("Видеосообщение")},leadingIcon={Icon(Icons.Default.Videocam,null)},onClick={attachments=false;videoMode=true;note.notice("Удерживайте кнопку камеры для записи видеосообщения.")})
        }
       }
       BasicTextField(value=vm.draft,onValueChange={if(it.length<=4000)vm.draft=it},enabled=!vm.busy&&!composerLocked,modifier=Modifier.weight(1f).heightIn(min=48.dp).padding(vertical=13.dp).semantics{contentDescription="Сообщение"},textStyle=MaterialTheme.typography.bodyLarge.copy(color=colors.ink,fontSize=16.sp),cursorBrush=SolidColor(colors.accent),maxLines=5,decorationBox={inner->Box{if(vm.draft.isEmpty())Text("Сообщение",fontSize=16.sp,color=colors.muted);inner()}})
       IconButton(onClick={stickers=true},enabled=!vm.busy&&vm.editing==null&&!composerLocked){Icon(Icons.Default.EmojiEmotions,"Стикеры")}
      }
     }
     val canSend=vm.draft.isNotBlank()||vm.attachments.isNotEmpty()||vm.sticker!=null
     if(canSend&&!note.active)FilledIconButton(onClick={vm.send()},enabled=!vm.busy&&!note.sending,modifier=Modifier.size(48.dp),shape=RoundedCornerShape(20.dp),colors=IconButtonDefaults.filledIconButtonColors(containerColor=colors.accent,contentColor=colors.background)){
      Icon(Icons.AutoMirrored.Filled.Send,"Отправить")
     }else ChatRecordButton(note,videoMode,!vm.busy&&vm.editing==null&&!note.sending&&!note.retry,onMode={if(!note.active)videoMode=!videoMode},onStart={startNote()})
    }
    }
   }
  }
 }
}

@Composable private fun ChatDraftStrip(text:String,onRemove:()->Unit){
 val colors=chatColors()
 Surface(color=colors.glass,shape=RoundedCornerShape(12.dp),modifier=Modifier.padding(horizontal=12.dp,vertical=3.dp)){
  Row(Modifier.padding(start=12.dp),verticalAlignment=Alignment.CenterVertically){Text(text,Modifier.weight(1f),maxLines=2,fontSize=13.sp,color=colors.ink);IconButton(onClick=onRemove){Icon(Icons.Default.Close,stringResource(R.string.chat_remove_draft_item),tint=colors.muted)}}
 }
}

@Composable private fun CloudBoxDialog(draft:String,enabled:Boolean,close:()->Unit,add:(String)->Unit){
 val context=LocalContext.current
 var raw by remember{mutableStateOf("")}
 var picking by remember{mutableStateOf(true)}
 if(picking){
  ChatCloudBoxPicker({picking=false}){chosen->
   picking=false
   raw=chosen
   if(enabled&&cloudBoxDraft(draft,chosen)!=null)add(chosen)
  }
  return
 }
 val link=cloudBoxLink(raw)
 val fits=cloudBoxDraft(draft,raw)!=null
 AlertDialog(
  onDismissRequest=close,
  title={Text(stringResource(R.string.chat_cloud_title))},
  text={
   Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(10.dp)){
    Text(stringResource(R.string.chat_cloud_hint))
    FilledTonalButton(onClick={picking=true}){Text("Выбрать файл или папку")}
   OutlinedButton(onClick={openCheckedLink(context,"$CLOUD_BOX_ORIGIN/")}){Text(stringResource(R.string.chat_cloud_open))}
    OutlinedTextField(value=raw,onValueChange={raw=it},singleLine=true,modifier=Modifier.fillMaxWidth(),
     label={Text(stringResource(R.string.chat_cloud_label))},placeholder={Text("$CLOUD_BOX_ORIGIN/s/…")},
     isError=raw.isNotBlank()&&!fits)
    if(raw.isNotBlank()&&!fits)Text(stringResource(if(link==null)R.string.chat_cloud_invalid else R.string.chat_cloud_long),color=MaterialTheme.colorScheme.error)
    Text(stringResource(R.string.chat_cloud_privacy),style=MaterialTheme.typography.bodySmall)
   }
  },
  confirmButton={TextButton(enabled=enabled&&fits,onClick={add(raw)}){Text(stringResource(R.string.chat_cloud_add))}},
  dismissButton={TextButton(onClick=close){Text(stringResource(android.R.string.cancel))}}
 )
}
