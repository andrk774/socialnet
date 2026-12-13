package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

internal fun voluntaryExcerpt(encrypted:Boolean, consent:Boolean, text:String):String? {
    if (!encrypted || !consent) return null
    require(text.isNotBlank() && text.length <= 4000)
    return text.trim()
}

internal fun messageComplaint(line: Line, reason: String, consent: Boolean, excerpt: String): JSONObject {
    require(!line.mine && !line.deleted && reason.isNotBlank() && reason.length <= 1000)
    return JSONObject().put("target_type","message").put("target_id",line.id).put("reason",reason.trim()).apply {
        voluntaryExcerpt(line.encrypted,consent,excerpt)?.let {
            put("share_excerpt",true)
            put("submitted_excerpt",it)
        }
    }
}

@Composable internal fun ReportMessageDialog(vm: MobileModel, line: Line, close: () -> Unit) {
    val scope = rememberCoroutineScope()
    var reason by remember(line.id) { mutableStateOf("") }
    var excerpt by remember(line.id) { mutableStateOf("") }
    var consent by remember(line.id) { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var sent by remember { mutableStateOf(false) }
    AlertDialog(properties=androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth=false),
        modifier=Modifier.chatDialogSize(),onDismissRequest={ if (!busy) close() },title={ Text(stringResource(R.string.recovery_report)) },text={
        Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(10.dp)) {
            if (sent) Text(stringResource(R.string.recovery_sent)) else {
                Text(stringResource(R.string.recovery_notice))
                OutlinedTextField(reason,{ if(it.length<=1000) reason=it },enabled=!busy,label={Text(stringResource(R.string.recovery_reason))})
                if (line.encrypted) {
                    Row {
                        Checkbox(consent,{ consent=it;excerpt="" },enabled=!busy)
                        Text(stringResource(R.string.recovery_consent))
                    }
                    if (consent) OutlinedTextField(excerpt,{ if(it.length<=4000) excerpt=it },enabled=!busy,label={Text(stringResource(R.string.recovery_excerpt))})
                }
                if (error.isNotEmpty()) Text(error,color=MaterialTheme.colorScheme.error)
            }
        }
    },confirmButton={
        if (!sent) TextButton(enabled=!busy && reason.isNotBlank() && (!consent||excerpt.isNotBlank()),onClick={
            busy=true
            scope.launch {
                try {
                    vm.api.request("/reports",messageComplaint(line,reason,consent,excerpt),allowOffline=false)
                    excerpt=""; reason=""; sent=true
                } catch(e:CancellationException){throw e}
                catch(e:Exception){error=mobileOperationError(e)}
                finally{busy=false}
            }
        }) { Text(stringResource(R.string.recovery_send)) }
    },dismissButton={ TextButton(enabled=!busy,onClick=close){ Text(stringResource(R.string.recovery_close)) } })
}

@Composable internal fun TrashDialog(vm:MobileModel, chat:Long, close:()->Unit) {
    val scope=rememberCoroutineScope()
    var rows by remember(chat){mutableStateOf(emptyList<JSONObject>())}
    var before by remember(chat){mutableStateOf<Long?>(null)}
    var selected by remember(chat){mutableStateOf<Long?>(null)}
    var busy by remember {mutableStateOf(false)}
    var error by remember {mutableStateOf("")}
    fun request(block:suspend ()->Unit) {
        if(busy)return
        busy=true;error=""
        scope.launch {
            try {block()} catch(e:CancellationException){throw e}
            catch(e:Exception){error=mobileOperationError(e)}
            finally{busy=false}
        }
    }
    fun load()=request {
        val data=vm.api.request("/conversations/$chat/trash"+(before?.let{"?before=$it"}?:""),allowOffline=false)
        val items=data.objectItems()
        rows=if(before==null)items else (rows+items).distinctBy{it.getLong("id")}
        before=if(data.optBoolean("more"))items.lastOrNull()?.getLong("id") else null
    }
    LaunchedEffect(chat){load()}
    AlertDialog(onDismissRequest=close,title={Text(stringResource(R.string.recovery_trash))},text={
        Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(10.dp)) {
            Text(stringResource(R.string.recovery_hint))
            val target=selected
            if(target!=null){
                Text(stringResource(R.string.recovery_confirm))
                TextButton(enabled=!busy,onClick={
                    request {
                        selected=null
                        val restored=vm.api.request("/conversations/$chat/messages/$target/restore",JSONObject(),allowOffline=false)
                        if(vm.selected?.id==chat)vm.jumpToMessage(restored)
                        close()
                    }
                }){Text(stringResource(R.string.recovery_restore))}
                TextButton(onClick={selected=null}){Text(stringResource(android.R.string.cancel))}
            }else{
                rows.forEach { item ->
                    HorizontalDivider()
                    Text(if(item.optBoolean("encrypted"))stringResource(R.string.stars_encrypted) else item.optString("body"),maxLines=5)
                    Text(stringResource(R.string.recovery_until,item.optString("expires_at"),item.optInt("files")))
                    TextButton(enabled=!busy,onClick={selected=item.getLong("id")}){Text(stringResource(R.string.recovery_restore))}
                }
                if(!busy && rows.isEmpty() && error.isEmpty()) Text(stringResource(R.string.recovery_empty))
                if(error.isNotEmpty()) Text(error,color=MaterialTheme.colorScheme.error)
                if(before!=null || error.isNotEmpty()) TextButton(enabled=!busy,onClick={load()}){Text(stringResource(R.string.recovery_load))}
                if(busy) CircularProgressIndicator()
            }
        }
    },confirmButton={TextButton(onClick=close){Text(stringResource(R.string.recovery_close))}})
}
