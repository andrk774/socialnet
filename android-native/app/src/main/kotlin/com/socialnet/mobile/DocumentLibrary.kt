package com.socialnet.mobile

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.OpenMultipleDocuments
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import org.json.JSONObject
import java.util.Locale

private fun documentSize(bytes: Long): String = if (bytes<1_048_576L) "${(bytes+1023)/1024} КБ"
    else String.format(Locale.forLanguageTag("ru"),"%.1f МБ",bytes/1048576.0)

@Composable
internal fun DocumentLibrary(api: SocialnetApi, refresh: Int) {
    val context=LocalContext.current
    var query by rememberSaveable { mutableStateOf("") }
    var keyword by remember { mutableStateOf(query) }
    var kind by rememberSaveable { mutableStateOf("all") }
    var limit by remember(api) { mutableIntStateOf(50) }
    LaunchedEffect(api) {
        try {
            if (api.request("/users/me",allowOffline=false).optBoolean("plus")) limit=100
        } catch(e: CancellationException){throw e} catch(_:Exception){ /* Standard account limit. */ }
    }
    LaunchedEffect(query) { delay(300);keyword=query.trim() }
    val page=collectionPage(api,documentsPath(kind,keyword),refresh)
    val upload=rememberLauncherForActivityResult(OpenMultipleDocuments()) { selected ->
        val files=selected.distinct()
        if(files.isNotEmpty()) page.change {
            var completed=0
            var reason=""
            for(uri in files) {
                try {
                    require(uri.scheme=="content" && uri.authority?.startsWith(BuildConfig.APPLICATION_ID)==false)
                    uploadPostDocument(api,context,uri,limit)
                    completed++
                } catch(e:CancellationException) { throw e }
                catch(e:Exception) {
                    reason=when {
                        e is IllegalArgumentException || e is ApiFailure && e.status==413 -> "Проверьте размер и доступ к файлу."
                        e is ApiFailure && e.status==415 -> "Для JPG и PNG откройте раздел «Фото»."
                        else -> mobileOperationError(e)
                    }
                    break
                }
            }
            page.fetch()
            page.notice="Загружено $completed из ${files.size}. $reason"
        }
    }
    Row(Modifier.padding(horizontal=16.dp,vertical=8.dp),verticalAlignment=Alignment.CenterVertically) {
        FilledTonalButton(onClick={upload.launch(arrayOf("*/*"))},enabled=!page.busy && keyword==query.trim()) {
            Icon(Icons.Outlined.UploadFile,null)
            Text("Загрузить",Modifier.padding(start=6.dp))
        }
        Spacer(Modifier.weight(1f))
        TextButton(onClick={
            try { context.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse("$CLOUD_BOX_ORIGIN/"))) }
            catch (_:android.content.ActivityNotFoundException){page.error="Не удалось открыть CloudBox."}
        }){Icon(Icons.Outlined.CloudQueue,null);Text("CloudBox",Modifier.padding(start=6.dp))}
    }
    Text("Документы, книги, GIF и архивы до $limit МБ",Modifier.padding(horizontal=16.dp),
        style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
    if(!page.saving) {
        SocialSearch(query,{query=it.take(120)},"Поиск файлов",Modifier.fillMaxWidth().padding(12.dp))
        SocialTabs(documentKinds.values.toList(),documentKinds.keys.indexOf(kind)){kind=documentKinds.keys.elementAt(it)}
    }
    CollectionProgress(page)
    if (keyword!=query.trim()) {
        LinearProgressIndicator(Modifier.fillMaxWidth())
        return
    }
    key(page) {
        var rename by remember { mutableStateOf<JSONObject?>(null) }
        var remove by remember { mutableStateOf<JSONObject?>(null) }
        LazyColumn(Modifier.fillMaxSize(),contentPadding=PaddingValues(horizontal=16.dp,vertical=12.dp),
            verticalArrangement=Arrangement.spacedBy(8.dp)) {
            if (!page.loading && page.total>0) item { Text("Файлов · ${page.total}",style=MaterialTheme.typography.titleMedium) }
            items(page.rows,key={it.getString("id")}) { doc ->
                Column {
                    FeedDocument(api,doc)
                    Row(verticalAlignment=Alignment.CenterVertically) {
                        val ext=doc.optString("ext").uppercase()
                        Text("$ext · ${documentSize(doc.optLong("size"))}\n${feedDate(doc.optString("created_at"))}",
                            Modifier.weight(1f),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                        IconButton(onClick={rename=doc},enabled=!page.busy) {Icon(Icons.Outlined.Edit,"Переименовать файл")}
                        IconButton(onClick={remove=doc},enabled=!page.busy) {Icon(Icons.Outlined.DeleteOutline,"Удалить файл")}
                    }
                    HorizontalDivider()
                }
            }
            collectionFooter(page,if(keyword.isNotBlank())"По вашему запросу файлы не найдены." else "В этой категории пока нет файлов.")
        }
        rename?.let { doc ->
            var title by remember(doc) { mutableStateOf(doc.optString("title")) }
            AlertDialog(onDismissRequest={rename=null},title={Text("Переименовать файл")},text={
                SocialTextField(title,{title=it.take(120)},singleLine=true,label={Text("Название")},suffix={Text("."+doc.optString("ext"))})
            },confirmButton={TextButton(enabled=!page.busy&&title.isNotBlank(),onClick={
                val value=title.trim()
                rename=null
                page.change {
                    api.update("/documents/"+Uri.encode(doc.getString("id")),JSONObject().put("title",value),"PATCH")
                    page.fetch()
                }
            }){Text("Сохранить")}},dismissButton={TextButton(onClick={rename=null}){Text("Отмена")}})
        }
        remove?.let { doc ->
            CollectionConfirm("Удалить файл?","«${doc.optString("title")}» исчезнет из записей и сообщений.","Удалить",{remove=null}) {
                page.change {
                    api.update("/documents/"+Uri.encode(doc.getString("id")),JSONObject(),"DELETE")
                    page.fetch()
                }
            }
        }
    }
}
