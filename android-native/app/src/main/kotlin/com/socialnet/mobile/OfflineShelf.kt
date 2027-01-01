package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.*
import org.json.JSONObject

@Composable
internal fun OfflineShelf(api: SocialnetApi) {
    val context=LocalContext.current
    val player=remember(context){ MusicSession.get(context) }
    var owner by remember(api){mutableLongStateOf(0L)}
    var tracks by remember(api){mutableStateOf(emptyList<JSONObject>())}
    var videos by remember(api){mutableStateOf(emptyList<JSONObject>())}
    var selected by remember(api){mutableStateOf<JSONObject?>(null)}
    var busy by remember{mutableStateOf(true)}
    var error by remember{mutableStateOf("")}
    var revision by remember{mutableIntStateOf(0)}
    var tab by remember{mutableIntStateOf(0)}
    LaunchedEffect(api,revision) {
        busy=true
        error=""
        try {
            val saved = OfflineVideo.open(context,api)
            val audio=withContext(Dispatchers.IO) { OfflineMusic(context.applicationContext,saved.owner).tracks() }
            videos=saved.videos()
            owner=saved.owner
            tracks=audio
        } catch(e:CancellationException){throw e}
        catch(e:Exception){error=mobileOperationError(e)}
        finally{busy=false}
    }
    selected?.let { video -> VideoDetail(api,video){selected=null;revision++} }
    Column {
        SectionTabs(listOf("Музыка · "+tracks.size,"Видео · "+videos.size),tab){tab=it}
        if(busy) LinearProgressIndicator(Modifier.fillMaxWidth())
        if(error.isNotEmpty()) Text(error,color=MaterialTheme.colorScheme.error)
        Row {
            TextButton({revision++},enabled=!busy){Text("Обновить список")}
            TextButton({openSection(context,"offline/routes")}){Text("Карты маршрутов")}
        }
        val rows=if(tab==0) tracks else videos
        if(!busy && rows.isEmpty()) Text("Здесь появятся скачанные файлы этого аккаунта.")
        LazyColumn {
            itemsIndexed(rows,key={_,row->row.getString("id")}) { index, row ->
                Surface(onClick={
                    if(tab==1) selected=row
                    else if(player.offline?.owner==owner && owner>0) player.start(tracks,index,source="Скачанные")
                    else error="Откройте музыку в текущем аккаунте и повторите попытку"
                }) {
                    ListItem(headlineContent={Text(row.optString("title"))},
                        supportingContent={Text(if(tab==0)row.optString("artist") else "Смотреть без сети")})
                }
            }
        }
    }
}
