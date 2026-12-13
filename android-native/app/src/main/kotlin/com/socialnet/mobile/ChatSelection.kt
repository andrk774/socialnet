package com.socialnet.mobile

import android.content.ClipData
import android.content.ClipboardManager
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.*
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.DialogProperties

internal fun Modifier.chatDialogSize() =
    padding(horizontal=16.dp,vertical=24.dp).widthIn(max=560.dp).fillMaxWidth()

@Composable internal fun SelectionHeader(vm:MobileModel, chat:Long, picked:List<Line>) {
    val context=LocalContext.current
    val copyLabel = stringResource(R.string.chat_copy)
    val line=picked.singleOrNull()
    val colors=chatColors()
    var menu by remember(chat,line?.id){mutableStateOf(false)}
    var report by remember(chat,line?.id){mutableStateOf(false)}
    val text=picked.filter{!it.encrypted && it.body.isNotBlank()}.joinToString("\n"){it.body}
    Surface(color=colors.glass,contentColor=colors.ink) {
        Row(Modifier.statusBarsPadding().fillMaxWidth().padding(vertical=4.dp),
            verticalAlignment=Alignment.CenterVertically) {
            IconButton(onClick=vm::clearSelection,enabled=!vm.busy) {
                Icon(Icons.Default.Close,stringResource(R.string.chat_clear_selection))
            }
            Text(stringResource(R.string.chat_selected,picked.size),Modifier.weight(1f),
                style=MaterialTheme.typography.titleMedium,maxLines=1,overflow=TextOverflow.Ellipsis)
            if(line!=null && line.canQuote()) {
                IconButton(enabled=!vm.busy,onClick={
                    vm.editing=null
                    vm.reply=line
                    vm.clearSelection()
                }) { Icon(Icons.AutoMirrored.Filled.Reply,stringResource(R.string.chat_reply)) }
            }
            IconButton(enabled=text.isNotBlank()&&!vm.busy,onClick={
                context.getSystemService(ClipboardManager::class.java).setPrimaryClip(
                    ClipData.newPlainText(copyLabel,text))
                vm.clearSelection()
            }) { Icon(Icons.Default.ContentCopy,copyLabel) }
            if(line!=null) Box {
                IconButton(enabled=!vm.busy,onClick={menu=true}) {
                    Icon(Icons.Default.MoreHoriz,stringResource(R.string.chat_more))
                }
                SocialDropdownMenu(menu,{menu=false}){
                    if(!line.mine) SocialDropdownMenuItem(
                        text={Text(stringResource(R.string.recovery_report))},
                        leadingIcon={Icon(Icons.Default.ReportGmailerrorred,null)},
                        onClick={menu=false;report=true})
                    if(line.mine && line.canQuote()) SocialDropdownMenuItem(
                        text={Text(stringResource(R.string.chat_edit))},
                        leadingIcon={Icon(Icons.Default.Edit,null)},
                        onClick={menu=false;vm.clearSelection();vm.beginEdit(line)})
                    SocialDropdownMenuItem(text={Text(stringResource(R.string.chat_pin))},
                        leadingIcon={Icon(Icons.Default.PushPin,null)},
                        onClick={menu=false;vm.pinMessage(line)})
                    ImportantAction(vm,chat,line.id){menu=false;vm.clearSelection()}
                }
            }
        }
    }
    if(report && line!=null && !line.mine) ReportMessageDialog(vm,line){report=false;vm.clearSelection()}
}

@Composable internal fun SelectionFooter(vm:MobileModel,picked:List<Line>) {
    val colors=chatColors()
    var deleting by remember(vm.selectedIds){mutableStateOf(false)}
    var forwarding by remember(vm.selectedIds){mutableStateOf(false)}
    val canDelete=picked.canDeleteTogether()
    val canForward=picked.isNotEmpty() && picked.all{it.canForward()}
    Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal=12.dp,vertical=8.dp)) {
        if(!canForward) Text(stringResource(R.string.chat_cannot_forward),
            style=MaterialTheme.typography.bodySmall,modifier=Modifier.padding(bottom=6.dp))
        Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
            FilledTonalButton(onClick={deleting=true},enabled=!vm.busy&&canDelete,
                modifier=Modifier.weight(1f).heightIn(min=48.dp),
                contentPadding=PaddingValues(horizontal=6.dp),
                colors=ButtonDefaults.filledTonalButtonColors(containerColor=colors.glass,contentColor=colors.ink)) {
                Icon(Icons.Default.DeleteOutline,null)
                Spacer(Modifier.width(6.dp))
                Text(stringResource(R.string.chat_delete))
            }
            Button(onClick={forwarding=true},enabled=!vm.busy&&canForward,
                modifier=Modifier.weight(1f).heightIn(min=48.dp),contentPadding=PaddingValues(horizontal=6.dp)) {
                Icon(Icons.AutoMirrored.Filled.Forward,null)
                Spacer(Modifier.width(6.dp))
                Text(stringResource(R.string.chat_forward))
            }
        }
    }
    if(deleting && canDelete) AlertDialog(
        properties=DialogProperties(usePlatformDefaultWidth=false),modifier=Modifier.chatDialogSize(),
        onDismissRequest={deleting=false},
        title={Text(stringResource(R.string.chat_delete_count,picked.size))},
        text={Text(stringResource(R.string.chat_trash_notice))},
        confirmButton={TextButton(onClick={deleting=false;vm.deleteSelection()},enabled=!vm.busy) {
            Text(stringResource(R.string.chat_delete_everywhere))
        }},
        dismissButton={TextButton(onClick={deleting=false}){Text(stringResource(R.string.chat_cancel))}})
    if(forwarding && canForward) AlertDialog(
        properties=DialogProperties(usePlatformDefaultWidth=false),modifier=Modifier.chatDialogSize(),
        onDismissRequest={forwarding=false},
        title={Text(stringResource(R.string.chat_forward_count,picked.size))},
        text={
            Column {
                Text(stringResource(R.string.chat_forward_notice),style=MaterialTheme.typography.bodyMedium)
                LazyColumn(Modifier.heightIn(max=360.dp).fillMaxWidth()){
                    items(vm.chats,key={it.id}) { target ->
                        TextButton(modifier=Modifier.fillMaxWidth(),enabled=!vm.busy,onClick={
                            forwarding=false
                            vm.forwardSelection(target.id)
                        }){ Text(target.title,Modifier.fillMaxWidth(),maxLines=2,overflow=TextOverflow.Ellipsis) }
                    }
                    if(vm.chatCursor!=null)item{
                        TextButton(onClick={vm.olderChats()},enabled=!vm.busy){Text(stringResource(R.string.chat_more_chats))}
                    }
                }
            }
        },confirmButton={TextButton(onClick={forwarding=false}){Text(stringResource(R.string.chat_cancel))}})
}
