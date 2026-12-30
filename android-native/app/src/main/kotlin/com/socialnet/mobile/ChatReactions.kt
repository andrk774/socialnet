package com.socialnet.mobile

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items as gridItems
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.platform.testTag
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

internal class ChatReactionState(val owner:Long) {
    var rows by mutableStateOf(emptyMap<Long,List<ChatReaction>>())
    var palette by mutableStateOf(legacyReactions)
    var dialog by mutableStateOf<Long?>(null)
    var writing by mutableStateOf(false)
    var error by mutableStateOf(false)
    var writeFailed by mutableStateOf(false)
    var revision by mutableIntStateOf(0)
    var choose:(Long,String)->Unit={_,_->}
    fun mine(mid:Long)=rows[mid]?.firstOrNull{it.user==owner}?.emoji
}

// Keep the HTTP window near the viewport even after a long history scroll.
@Composable internal fun rememberChatReactions(vm:MobileModel,cid:Long,scroll:LazyListState):ChatReactionState {
    val state=remember(cid,vm.recordingOwner){ChatReactionState(vm.recordingOwner)}
    val scope=rememberCoroutineScope()
    val lines=vm.lines
    val window by remember(lines,scroll,state){
        derivedStateOf {
            val visible=scroll.layoutInfo.visibleItemsInfo
            val first=((visible.firstOrNull()?.index?:0)-1).coerceAtLeast(0)
            val last=visible.lastOrNull()?.index?:0
            val start=(first/40)*40
            val end=((last/40)+1)*40
            lines.subList(start.coerceAtMost(lines.size),end.coerceAtMost(lines.size))
                .filterNot{it.deleted}.map{it.id}
        }
    }
    val ids=(window+listOfNotNull(state.dialog,vm.selectedIds.singleOrNull())).distinct()
    LaunchedEffect(cid,ids,vm.reactionRevision,state.revision,state.writing) {
        if(state.writing)return@LaunchedEffect
        try{
            val grouped=mutableMapOf<Long,MutableList<ChatReaction>>()
            var supported=legacyReactions
            for(batch in ids.chunked(100)){
                val result=vm.api.request("/conversations/$cid/reactions?ids="+batch.joinToString(","),allowOffline=false)
                result.optJSONArray("palette")?.let { arr ->
                    supported=supportedReactions((0 until minOf(arr.length(),256)).map { arr.optString(it) }.toSet())
                }
                for(item in result.objectItems()){
                    val id=item.getLong("message_id")
                    if(id in batch)grouped.getOrPut(id){mutableListOf()}.add(
                        ChatReaction(item.getLong("user_id"),item.optString("name"),item.getString("emoji")))
                }
            }
            state.palette=supported
            state.rows=ids.associateWith{grouped[it].orEmpty()}
            state.error=false
        }catch(e:CancellationException){throw e}
        catch(_:Exception){state.error=true}
    }
    SideEffect {
        state.choose={mid,emoji->
            if(emoji in state.palette && !state.writing && state.rows.containsKey(mid) && vm.selected?.id==cid){
                val next=reactionChange(state.mine(mid),emoji)
                state.writing=true
                state.writeFailed=false
                scope.launch {
                    try{
                        vm.api.update("/conversations/$cid/messages/$mid/reaction",
                            JSONObject().put("emoji",next),if(next==null)"DELETE" else "PUT")
                        // Even a response faster than a Compose frame must invalidate the window.
                        val others=state.rows[mid].orEmpty().filterNot{it.user==state.owner}
                        val updated=if(next==null)others else others+ChatReaction(state.owner,"",next)
                        state.rows=state.rows+(mid to updated)
                        state.revision++
                        state.dialog=null
                        if(vm.selected?.id==cid && vm.selectedIds==setOf(mid))vm.clearSelection()
                    }catch(e:CancellationException){throw e}
                    catch(_:Exception){state.writeFailed=true;state.dialog=null}
                    finally{state.writing=false}
                }
            }
        }
    }
    return state
}

@Composable private fun ReactionButton(state:ChatReactionState,mid:Long,emoji:String,modifier:Modifier=Modifier){
    val active=state.mine(mid)==emoji
    val description=stringResource(if(active)R.string.chat_unreact else R.string.chat_react,emoji)
    IconToggleButton(checked=active,enabled=state.rows.containsKey(mid) && !state.writing,
        onCheckedChange={state.choose(mid,emoji)},
        modifier=modifier.testTag("reaction-$emoji").semantics{contentDescription=description},
        colors=IconButtonDefaults.iconToggleButtonColors(checkedContainerColor=chatColors().accent.copy(alpha=.25f))){
        VectorReaction(emoji,30.dp) { Text(emoji,fontSize=23.sp,maxLines=1) }
    }
}

@Composable internal fun ReactionPicker(state:ChatReactionState,mid:Long,expanded:Boolean=false){
    var showGrid by remember(mid){mutableStateOf(false)}
    val colors=chatColors()
    BackHandler(showGrid && !expanded){showGrid=false}
    Surface(color=colors.glass.copy(alpha=.97f),contentColor=colors.ink,shadowElevation=4.dp,
        shape=RoundedCornerShape(24.dp),modifier=Modifier.widthIn(max=360.dp).fillMaxWidth()){
        if(expanded || showGrid){
            key(mid) {
                LazyVerticalGrid(columns=GridCells.Fixed(6),
                    modifier=Modifier.fillMaxWidth().heightIn(max=168.dp).testTag("reaction-grid"),
                    contentPadding=PaddingValues(4.dp)){
                    gridItems(state.palette,key={it}){emoji->
                        ReactionButton(state,mid,emoji,Modifier.height(48.dp))
                    }
                }
            }
        }else{
            Row(Modifier.fillMaxWidth().padding(3.dp),verticalAlignment=Alignment.CenterVertically){
                for(emoji in quickReactions) ReactionButton(state,mid,emoji,Modifier.weight(1f))
                IconButton(onClick={showGrid=true},modifier=Modifier.weight(1f).testTag("reaction-more")){
                    Icon(Icons.Default.MoreHoriz,stringResource(R.string.chat_reactions))
                }
            }
        }
    }
}

@Composable internal fun ReactionCounts(state:ChatReactionState,mid:Long,selection:Boolean,onSelect:()->Unit){
    val rows=state.rows[mid].orEmpty()
    if(rows.isEmpty())return
    Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(5.dp)){
        for((emoji,people) in rows.groupBy{it.emoji}){
            val mine=state.mine(mid)==emoji
            Surface(shape=CircleShape,color=if(mine)chatColors().accent.copy(alpha=.18f) else chatColors().glass){
                Row(Modifier.combinedClickable(enabled=!selection,
                    onLongClick=onSelect,onClick={state.dialog=mid})
                    .semantics{selected=mine}.padding(horizontal=10.dp,vertical=6.dp),
                    verticalAlignment=Alignment.CenterVertically) {
                    VectorReaction(emoji,20.dp) { Text(emoji,style=MaterialTheme.typography.labelLarge) }
                    Text(" ${people.size}",style=MaterialTheme.typography.labelLarge)
                }
            }
        }
    }
}

@Composable internal fun ReactionParticipants(state:ChatReactionState,lines:List<Line>){
    val id=state.dialog?:return
    if(lines.none{it.id==id&&!it.deleted}){
        LaunchedEffect(id){state.dialog=null}
        return
    }
    val people=state.rows[id].orEmpty()
    AlertDialog(properties=DialogProperties(usePlatformDefaultWidth=false),modifier=Modifier.chatDialogSize(),
        onDismissRequest={state.dialog=null},title={Text(stringResource(R.string.chat_reactions))},
        text={Column {
            ReactionPicker(state,id,expanded=true)
            if(people.isEmpty())Text(stringResource(R.string.chat_no_reactions))
            LazyColumn(Modifier.heightIn(max=300.dp).fillMaxWidth()){
                items(people,key={it.user}){row->
                    Row(Modifier.fillMaxWidth().padding(vertical=8.dp),verticalAlignment=Alignment.CenterVertically){
                        Text(row.emoji,Modifier.padding(end=12.dp),fontSize=21.sp)
                        Text(if(row.user==state.owner)stringResource(R.string.chat_you) else row.name)
                    }
                }
            }
        }},
        confirmButton={TextButton(onClick={state.dialog=null}){Text(stringResource(R.string.recovery_close))}})
}
