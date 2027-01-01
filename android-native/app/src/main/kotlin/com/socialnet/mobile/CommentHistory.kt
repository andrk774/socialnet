package com.socialnet.mobile

import android.content.Context
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.*
import org.json.JSONObject

// Prevent spreadsheet software interpreting comments as formulas, including after whitespace.
internal fun csvCell(value:String):String {
    val clean=value.trimStart { it.isWhitespace() || it=='\uFEFF' }
    val prefix=if(clean.firstOrNull() in listOf('=','+','-','@') || value.startsWith('\t') || value.startsWith('\r')) "'" else ""
    return "\""+prefix+value.replace("\"","\"\"")+"\""
}

private suspend fun exportComments(context:Context,destination:Uri,api:SocialnetApi,owner:Long,progress:(Int)->Unit) =
    withContext(Dispatchers.IO) {
        val stream=requireNotNull(context.contentResolver.openOutputStream(destination,"wt"))
        stream.bufferedWriter().use { writer ->
            writer.write("\uFEFFID;Post ID;Date UTC;Comment\r\n")
            var count=0
            var cursor=0L
            do {
                ensureActive()
                val result=api.ownComments(owner,cursor)
                for(comment in result.objectItems()) {
                    writer.write(listOf("id","post_id","created_at","text").joinToString(";"){ csvCell(comment.getString(it)) })
                    writer.write("\r\n")
                    count++
                }
                val next=result.optLong("next_cursor")
                check(next==0L || next>cursor)
                cursor=next
                withContext(Dispatchers.Main) { progress(count) }
            } while(cursor>0)
        }
    }

@Composable
internal fun CommentHistory(api:SocialnetApi,onBack:()->Unit) {
    val context=LocalContext.current
    var before by remember { mutableLongStateOf(0) }
    key(before) {
        val scope=rememberCoroutineScope()
        var exporting by remember { mutableStateOf<Job?>(null) }
        var progress by remember { mutableIntStateOf(0) }
        SectionForm("Мои комментарии",onBack,{
            val owner=api.request("/users/me",allowOffline=false).getLong("id")
            api.ownComments(owner,before).put("viewer",owner)
        }) { page,data ->
            val owner=data.getLong("viewer")
            val picker=rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/csv")) { uri ->
                if(uri!=null && exporting==null) {
                    progress=0
                    page.error=""
                    page.notice=""
                    exporting=scope.launch {
                        try {
                            exportComments(context,uri,api,owner){progress=it}
                            page.notice="Сохранено комментариев · $progress"
                        } catch(e:CancellationException) {
                            page.notice="Остановлено. Файл может быть неполным."
                            throw e
                        } catch(e:Exception) {
                            page.error="Выгрузка не завершена. Файл может быть неполным."
                        } finally { exporting=null }
                    }
                }
            }
            if(exporting==null) Button(onClick={picker.launch("socialnet-my-comments.csv")},enabled=!page.busy){
                Text("Скачать все комментарии в CSV")
            } else TextButton(onClick={exporting?.cancel()}) { Text("Отменить выгрузку · $progress") }
            if(data.objectItems().isEmpty()) Text("У вас пока нет комментариев")
            data.objectItems().forEach { item ->
                HorizontalDivider()
                Text(item.getString("text"))
                TextButton(enabled=exporting==null,onClick={openSection(context,"p/${item.getLong("post_id")}")}) {
                    Text(item.optString("created_at")+" · К записи")
                }
            }
            if(before>0) TextButton(enabled=exporting==null,onClick={before=0}) { Text("К началу") }
            if(data.optLong("next_cursor")>0) TextButton(enabled=exporting==null,onClick={before=data.getLong("next_cursor")}) {
                Text("Ещё комментарии")
            }
        }
    }
}
