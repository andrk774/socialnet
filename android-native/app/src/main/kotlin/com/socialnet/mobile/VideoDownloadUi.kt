package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.*
import org.json.JSONObject

internal fun videoJobLabel(job: JSONObject?): String = when(job?.optString("state")) {
    "running" -> "Загрузка · ${job.optInt("progress")}%"
    "queued" -> "В очереди · ожидание сети, заряда или свободного места"
    "waiting" -> job.optString("error", "Ожидание сети")
    "paused" -> "Приостановлено"
    "failed" -> job.optString("error", "Не удалось скачать")
    "completed" -> "Скачано"
    "cancelled" -> "Отменено"
    else -> ""
}

@OptIn(ExperimentalLayoutApi::class)
@Composable internal fun QueuedVideoAction(store: OfflineVideo, video: JSONObject, saved: Boolean, removed: () -> Unit) {
    val context = LocalContext.current
    val queue = remember(store.owner) { VideoDownloadQueue(context.applicationContext, store.owner) }
    val id = video.optString("id")
    val scope = rememberCoroutineScope()
    var job by remember(store.owner,id) { mutableStateOf<JSONObject?>(null) }
    var downloaded by remember(store.owner,id) { mutableStateOf(saved) }
    var error by remember(store.owner,id) { mutableStateOf("") }
    var confirm by remember(store.owner,id) { mutableStateOf(false) }
    var exception by remember(store.owner,id) { mutableStateOf(false) }
    LaunchedEffect(store.owner,id) {
        while (isActive) {
            try {
                job = withContext(Dispatchers.IO) { queue.read(id) }
                downloaded = store.file(id) != null
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = mobileOperationError(e); break }
            delay(1000)
        }
    }
    fun run(action: suspend () -> Unit) { scope.launch {
        try { error = ""; withContext(Dispatchers.IO) { action() } }
        catch(e: CancellationException) { throw e }
        catch(e: Exception) { error = mobileOperationError(e) }
    } }
    if (confirm) AlertDialog(onDismissRequest = { confirm = false }, title = { Text("Удалить видео с устройства?") },
        text = { Text("Исходное видео останется на сервере.") },
        dismissButton = { TextButton(onClick = { confirm = false }) { Text("Отмена") } },
        confirmButton = { TextButton(onClick = { confirm = false; run {
            queue.stop(id, paused = false); store.remove(id)
            withContext(Dispatchers.Main) { downloaded = false; removed() }
        } }) { Text("Удалить") } })
    if (exception) AlertDialog(onDismissRequest = { exception = false }, title = { Text("Скачать через текущую сеть?") },
        text = { Text("Может расходовать мобильный трафик и роуминг сверх лимита. Ограничения заряда и свободного места сохраняются.") },
        dismissButton = { TextButton(onClick = { exception = false }) { Text("Отмена") } },
        confirmButton = { TextButton(onClick = { exception = false; run { queue.enqueue(video, exception = true) } }) { Text("Скачать") } })
    Column(Modifier.fillMaxWidth()) {
        if (downloaded) TextButton(onClick = { confirm = true }) { Text("Скачано · удалить с устройства") }
        else if (downloadableVideo(id, video.optString("mp4_url"))) {
            job?.let { current ->
                Text(videoJobLabel(current), style = MaterialTheme.typography.bodySmall)
                if(current.optString("state") == "running") LinearProgressIndicator(progress = { current.optInt("progress") / 100f }, modifier = Modifier.fillMaxWidth())
            }
            val active = job?.optString("state") in listOf("queued", "running", "waiting")
            FlowRow {
                if(active) {
                    TextButton(onClick = { run { queue.stop(id, paused = true) } }) { Text("Пауза") }
                    TextButton(onClick = { run { queue.stop(id, paused = false) } }) { Text("Отменить") }
                } else TextButton(onClick = { run { queue.enqueue(video) } }) {
                    Text(if(job == null) "Скачать для просмотра без сети" else "Повторить загрузку")
                }
                if(job?.optString("state") in listOf("waiting", "queued", "failed", "paused"))
                    TextButton(onClick = { exception = true }) { Text("Скачать сейчас…") }
            }
            Text("Загрузка продолжится после закрытия плеера. После обрыва файл скачивается заново; незавершённая копия не открывается.", style = MaterialTheme.typography.bodySmall)
        }
        if(error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable internal fun VideoDownloadSettings() {
    val context = LocalContext.current
    var policy by remember { mutableStateOf(VideoDownloadPolicy.load(context)) }
    var jobs by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var queue by remember { mutableStateOf<VideoDownloadQueue?>(null) }
    var bytes by remember { mutableLongStateOf(0) }
    var error by remember { mutableStateOf("") }
    var menu by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) {
        try {
            val store = OfflineVideo.open(context, MobileSync.get(context).api)
            val q = VideoDownloadQueue(context.applicationContext, store.owner); queue = q
            while(isActive) {
                jobs = withContext(Dispatchers.IO) { q.jobs() }
                bytes = store.videos().sumOf { it.optLong("saved_bytes") }
                delay(1500)
            }
        } catch(e: CancellationException) { throw e }
        catch(e: Exception) { error = mobileOperationError(e) }
    }
    fun run(action: suspend () -> Unit) { scope.launch {
        try { error = ""; withContext(Dispatchers.IO) { action() } }
        catch(e: CancellationException) { throw e }
        catch(e: Exception) { error = mobileOperationError(e) }
    } }
    fun save(value: VideoDownloadPolicy) {
        value.save(context); policy = value
        run {
            queue?.jobs()?.filter { it.optString("state") in listOf("queued", "waiting") }?.forEach { queue?.enqueue(it.getJSONObject("video"), it.optBoolean("exception")) }
        }
    }
    ConnectionSettingsCard("Скачивание видео") {
        Row(verticalAlignment=Alignment.CenterVertically) { Text("Разрешить мобильную сеть", Modifier.weight(1f)); Switch(policy.mobile, { save(policy.copy(mobile=it)) }) }
        Row(verticalAlignment=Alignment.CenterVertically) { Text("Разрешить роуминг", Modifier.weight(1f)); Switch(policy.roaming, { save(policy.copy(roaming=it)) }, enabled=policy.mobile) }
        Box {
            TextButton(onClick={menu=true}) { Text("Лимит видео в мобильной сети: ${policy.mobileLimitMb} МБ") }
            DropdownMenu(menu, onDismissRequest={menu=false}) {
                listOf(20,50,100,500,2000).forEach { limit -> DropdownMenuItem(text={Text("$limit МБ")}, onClick={menu=false;save(policy.copy(mobileLimitMb=limit))}) }
            }
        }
        Text("Скачанные видео: " + android.text.format.Formatter.formatShortFileSize(context, bytes))
        Text("Эти параметры действуют на скачивание видео. Экономия трафика ленты и музыкальный кэш настраиваются отдельно.", style=MaterialTheme.typography.bodySmall)
        jobs.take(30).forEach { job ->
            HorizontalDivider()
            Text(job.getJSONObject("video").optString("title").ifBlank { "Видео" }, style=MaterialTheme.typography.titleSmall)
            Text(videoJobLabel(job), style=MaterialTheme.typography.bodySmall)
            FlowRow {
                if(job.optString("state") !in listOf("completed", "cancelled")) TextButton(onClick={run { queue?.stop(job.getString("id"),false) }}) { Text("Отменить") }
                if(job.optString("state") in listOf("failed", "paused", "cancelled")) TextButton(onClick={run { queue?.enqueue(job.getJSONObject("video")) }}) { Text("Повторить") }
            }
        }
        if(error.isNotBlank()) Text(error, color=MaterialTheme.colorScheme.error)
    }
}
