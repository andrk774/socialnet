package com.socialnet.mobile

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import org.json.JSONObject

internal class FormPage(private val scope: CoroutineScope) {
    var response by mutableStateOf<JSONObject?>(null)
    var busy by mutableStateOf(false)
    var error by mutableStateOf("")
    var notice by mutableStateOf("")
    fun run(action:suspend () -> Unit) {
        if (busy) return
        busy = true
        error = ""
        notice = ""
        scope.launch {
            try { action() }
            catch (e:CancellationException) { throw e }
            catch (e:Exception) {
                if(e is ApiFailure && e.status in setOf(401,403,404)) response=null
                error = if (e is ApiFailure && e.status==409)
                    "Данные уже изменились. Обновите раздел и проверьте правки."
                else mobileOperationError(e)
            } finally { busy = false }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun SectionForm(title:String, back:()->Unit, load:suspend ()->JSONObject,
    tools:@Composable ()->Unit = {}, content:@Composable ColumnScope.(FormPage,JSONObject)->Unit) {
    val scope=rememberCoroutineScope()
    val page=remember { FormPage(scope) }
    val scroll=rememberScrollState()
    fun refresh()=page.run { page.response=load() }
    LaunchedEffect(Unit) { refresh() }
    BackHandler(onBack=back)
    Scaffold(topBar={ TopAppBar(title={Text(title,maxLines=1)},navigationIcon={
        IconButton(onClick=back){ Icon(Icons.AutoMirrored.Outlined.ArrowBack,"Назад") }
    }, actions={ tools(); TextButton(enabled=!page.busy,onClick=::refresh){ Text("Обновить") } }) }) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding).imePadding()) {
            if(page.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            if(page.error.isNotBlank()) Text(page.error,Modifier.padding(12.dp),color=MaterialTheme.colorScheme.error)
            if(page.notice.isNotBlank()) Text(page.notice,Modifier.padding(12.dp),color=MaterialTheme.colorScheme.primary)
            Column(Modifier.fillMaxSize().verticalScroll(scroll).padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)) {
                page.response?.let { content(page,it) }
            }
        }
    }
}

@Composable
internal fun FormChoice(label:String, keys:Map<String,String>, selected:String, enabled:Boolean, choose:(String)->Unit) {
    var expanded by remember { mutableStateOf(false) }
    Box {
        OutlinedButton(onClick={expanded=true},enabled=enabled) { Text(label+" · "+(keys[selected]?:selected)+" ▾") }
        SocialDropdownMenu(expanded=expanded,onDismissRequest={expanded=false}) {
            keys.forEach { (id,name) -> SocialDropdownMenuItem(text={Text(name)},onClick={expanded=false;choose(id)}) }
        }
    }
}

@Composable
internal fun FormInput(label:String, value:String, enabled:Boolean, max:Int, multiline:Boolean=false, change:(String)->Unit) {
    OutlinedTextField(value,{ if(it.codePointCount(0,it.length)<=max) change(it) },Modifier.fillMaxWidth(),
        enabled=enabled,label={Text(label)},minLines=if(multiline)3 else 1,singleLine=!multiline)
}
