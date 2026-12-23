package com.socialnet.mobile

import androidx.compose.runtime.*
import androidx.compose.material3.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import java.io.File

// Upload starts only from the composer's Publish button. Retain the ID across
// processing delays and errors so that a status check never uploads another copy.
internal class CameraVideoDraft(val file:File) {
    private var uploadedId:String?=null
    var phase by mutableStateOf("")
        private set
    var accepted by mutableStateOf(false)
    suspend fun readyId(api:SocialnetApi):String = ensureReady(
        upload={
            api.uploadFile("/videos",file,"video/mp4","Видео с камеры"){
                phase="Загрузка видео · $it%"
            }.getString("id")
        },
        status={id->api.request("/videos/$id",allowOffline=false).optString("status")}
    )

    internal suspend fun ensureReady(upload:suspend ()->String,status:suspend (String)->String,wait:suspend ()->Unit={delay(2000)}):String {
        check(accepted){"Подтвердите добавление ролика в раздел «Видео»."}
        if(uploadedId==null){
            phase="Загрузка видео"
            uploadedId=upload().also{require(it.isNotBlank())}
        }
        val id=checkNotNull(uploadedId)
        phase="Обработка видео"
        repeat(16){ attempt->
            when(status(id)){
                "ready" -> {phase="Видео готово";return id}
                "failed" -> error("Не удалось обработать видео. Переснимите его.")
            }
            if(attempt<15)wait()
        }
        error("Видео ещё обрабатывается. Повторите публикацию позже, чтобы проверить готовность.")
    }
}

@Composable internal fun VideoDraftPanel(draft:CameraVideoDraft,story:Boolean,busy:Boolean,remove:()->Unit) {
    key(draft.file){ShotVideoPlayer(draft.file,Modifier.fillMaxWidth().height(if(story)250.dp else 162.dp))}
    Row(Modifier.toggleable(draft.accepted,enabled=!busy,role=Role.Checkbox){draft.accepted=it}.padding(vertical=8.dp)){
        Checkbox(draft.accepted,null,enabled=!busy,modifier=Modifier.padding(end=12.dp))
        Text(if(story)"При публикации ролик появится и в разделе «Видео». Там он останется после окончания истории."
            else "Ролик появится и в разделе «Видео». Там его видимость зависит от настроек профиля.",
            style=MaterialTheme.typography.bodySmall)
    }
    if(busy)Text(draft.phase,style=MaterialTheme.typography.bodySmall)
    TextButton(enabled=!busy,onClick=remove){Text("Убрать из черновика")}
}

@Composable internal fun rememberVideoDraft():MutableState<CameraVideoDraft?> {
    val draft=remember{mutableStateOf<CameraVideoDraft?>(null)}
    val current=draft.value
    DisposableEffect(current){onDispose{current?.file?.delete()}}
    return draft
}
