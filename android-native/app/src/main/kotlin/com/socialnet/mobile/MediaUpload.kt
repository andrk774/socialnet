package com.socialnet.mobile

import android.net.Uri
import java.io.File
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.*
import org.json.JSONObject
import org.json.JSONArray

@Composable fun MediaUploadDialog(api:SocialnetApi,kind:String,onClose:()->Unit,onDone:()->Unit, remixId:String?=null, initialTrackId:String?=null, initialTrackTitle:String=""){
 val context=LocalContext.current;val scope=rememberCoroutineScope();val video=kind!="photo";val clip=kind=="clip"
 var displayName by remember{mutableStateOf("")}
 var uri by remember{mutableStateOf<Uri?>(null)};var title by remember{mutableStateOf("")};var error by remember{mutableStateOf("")};var busy by remember{mutableStateOf(false)};var progress by remember{mutableIntStateOf(0)};var phase by remember{mutableStateOf("")};var uploaded by remember{mutableStateOf<JSONObject?>(null)}
 var editorFile by remember { mutableStateOf<File?>(null) }
 var edited by remember { mutableStateOf(false) }
 var rendering by remember { mutableStateOf(false) }
 var originalRemix by remember { mutableStateOf<File?>(null) }
 DisposableEffect(originalRemix){val source=originalRemix;onDispose{source?.delete()}}
 DisposableEffect(editorFile) {
  val owned=editorFile?.takeIf { it != originalRemix }
  onDispose { owned?.delete() }
 }
 var soundtrack by remember { mutableStateOf(initialTrackId?.takeIf { it.isNotBlank() }?.let { DraftMedia(it, initialTrackTitle) }) }
 var chooseTrack by remember { mutableStateOf(false) }
 var offerRemix by remember { mutableStateOf(clip && remixId!=null) }
 var captionsAvailable by remember { mutableStateOf<Boolean?>(null) }
 var autoCaptions by remember { mutableStateOf(false) }
 LaunchedEffect(api, video) {
  if (video) captionsAvailable = try { api.request("/ai/status", allowOffline = false).optBoolean("auto_captions") }
   catch (e: CancellationException) { throw e } catch (_: Exception) { false }
 }
 var trial by remember { mutableStateOf(false) }
 var audience by remember { mutableStateOf(PostAudience.Everyone) }
 val picker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){value->if(value!=null){offerRemix=false;editorFile=null;originalRemix=null;edited=false;uri=value;error=""
  displayName=runCatching { context.contentResolver.query(value,arrayOf(android.provider.OpenableColumns.DISPLAY_NAME),null,null,null)
   ?.use { if(it.moveToFirst()) it.getString(0) else null } }.getOrNull() ?: value.lastPathSegment.orEmpty()
  title=displayName.substringBeforeLast('.').take(200)}}
 fun failure(e:Exception)=if(!video)mobileOperationError(e) else when((e as? ApiFailure)?.status){428->"Для загрузки нужно принять актуальные условия в настройках аккаунта.";413->"Файл слишком большой";415->"Формат файла не поддерживается";422->"Не удалось обработать файл. Проверьте формат и длительность.";503->"Обработка видео временно недоступна на сервере";else->e.message?:"Не удалось загрузить файл"}
 suspend fun refreshVideo(){val current=uploaded?:return;uploaded=api.request("/videos/${current.getString("id")}")}
 AlertDialog(onDismissRequest={if(!busy&&!rendering)onClose()},title={Text(when(kind){"photo"->"Загрузить фото";"clip"->"Добавить клип";else->"Загрузить видео"})},text={Column(Modifier.verticalScroll(rememberScrollState())){
 if(video && uploaded == null && captionsAvailable == true) {
  Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
   Checkbox(checked = autoCaptions, onCheckedChange = { autoCaptions = it }, enabled = !busy)
   Text("Создать автоматические субтитры")
  }
  Text("Звуковая дорожка будет передана провайдеру ИИ для распознавания речи.", style = MaterialTheme.typography.bodySmall)
 }
 if(clip) {
  if(offerRemix && remixId!=null && uri==null) {
   FilledTonalButton(enabled=!busy,onClick={
    busy=true;phase="Загрузка своей копии";progress=0;error=""
    scope.launch {
     var working:File?=null
     try {
      val output=File.createTempFile("remix-", ".mp4", context.cacheDir)
      working=output
      OfflineVideo.open(context,api).copyForEdit(remixId,output) { progress=it }
      originalRemix=output;editorFile=output
      working=null
      uri=Uri.fromFile(output);title="Ремикс";displayName="remix.mp4"
      offerRemix=false
     } catch(e:CancellationException){throw e}
     catch(e:Exception){error=failure(e)}
     finally{working?.delete();busy=false}
    }
   }) { Text("Загрузить мой клип в редактор") }
  }
  val song=soundtrack
  if(song!=null) Text("Прикреплённый трек · "+song.title,style=MaterialTheme.typography.bodyMedium)
  Row(Modifier.horizontalScroll(rememberScrollState())) {
   TextButton(enabled=!busy&&!rendering,onClick={chooseTrack=true}){Text(if(song==null)"Прикрепить трек" else "Заменить трек")}
   if(song!=null) TextButton(enabled=!busy&&!rendering,onClick={soundtrack=null}){Text("Убрать трек")}
  }
  if(song!=null) Text("Трек появится рядом с роликом. Звук самого видео сохранится.",style=MaterialTheme.typography.bodySmall)
  Text("Кто увидит клип", style = MaterialTheme.typography.titleSmall)
  Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
   PostAudience.entries.forEach { option ->
    FilterChip(selected = audience == option, enabled = !busy, onClick = {
     audience = option
     if (option != PostAudience.Everyone) trial = false
    }, label = { Text(option.label) })
   }
  }
  if (audience == PostAudience.Everyone) Row(verticalAlignment=androidx.compose.ui.Alignment.CenterVertically) {
   Checkbox(checked=trial,enabled=!busy&&!rendering,onCheckedChange={trial=it})
   Text("Пробный показ на 24 часа")
  }
  if(trial) Text("Для открытого профиля. Клип доступен по ссылке, но первые сутки не появится в лентах подписчиков.", style=MaterialTheme.typography.bodySmall)
 }
 Text(if(video)"MP4, MOV, MKV или WEBM · до 1 ГБ"else "JPEG, PNG или GIF · до 10 МБ")
 if(clip)Text("Клип — видео до 3 минут. Аудитория ограничивает публикацию. В разделе «Видео» видимость ролика зависит от настроек профиля.", style=MaterialTheme.typography.bodySmall)
 if(uploaded==null){TextButton(onClick={picker.launch(if(video)arrayOf("video/*")else arrayOf("image/jpeg","image/png","image/gif"))},enabled=!busy&&!rendering){Text(if(uri==null)"Выбрать файл"else "Выбрать другой файл")};if(uri!=null)SocialTextField(title,{title=it.take(200)},label={Text("Название")},enabled=!busy&&!rendering)}
 if(video && uploaded==null && uri!=null && !busy) {
  val source=editorFile
  if(source==null) {
   OutlinedButton(onClick={
    val selected=uri ?: return@OutlinedButton
    busy=true; progress=0; phase="Открываем видео"; error=""
    scope.launch {
     try { editorFile=copyUploadSource(context,selected,true,".video") }
     catch(e:CancellationException){throw e}
     catch(e:Exception){error=failure(e)}
     finally {busy=false}
    }
   }) { Text("Открыть редактор") }
  } else key(source) {
   if (!rendering) ShotVideoPlayer(source,Modifier.fillMaxWidth().height(188.dp))
   ClipTrim(source,{rendering=it}) { result -> editorFile=result; edited=true }
   TextButton(enabled=!rendering,onClick={if(originalRemix!=null&&!edited){uri=null;originalRemix=null;offerRemix=true};editorFile=originalRemix;edited=false}) {
    Text(if(edited) "Вернуть оригинал" else "Закрыть редактор")
   }
  }
 }
 if(busy){LinearProgressIndicator(progress={progress/100f},modifier=Modifier.fillMaxWidth());Text("$phase · $progress%")}
 uploaded?.let{v->Text(if(!video)"Фото добавлено в библиотеку"else when(v.optString("status")){"ready"->"Видео готово";"failed"->"Обработка не удалась. Видео сохранено в библиотеке со статусом ошибки.";else->"Видео загружено и обрабатывается. Его можно найти в разделе «Видео»."})
 if(video&&v.optString("status")!="ready")TextButton(enabled=!busy&&!rendering,onClick={scope.launch{busy=true;try{refreshVideo();error=""}catch(e:Exception){if(e is CancellationException)throw e;error=failure(e)}finally{busy=false}}}){Text("Проверить обработку")}
 if(clip&&v.optString("status")=="ready"&&v.optInt("duration_sec")>180)Text("Этот ролик длиннее 3 минут. Он останется в разделе «Видео».")
 }
 if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
 }},confirmButton={
 if(uploaded==null)TextButton(enabled=uri!=null&&!busy&&!rendering,onClick={scope.launch{busy=true;error="";progress=0;phase="Подготовка";var cached:java.io.File?=null;try{
 val selected=uri!!
 val rawType=context.contentResolver.getType(selected)
 val mime=if(edited)"video/mp4" else if(video)rawType?:"video/mp4" else attachmentMime(rawType,displayName)
 val suffix=when(mime){"image/png"->".png";"image/gif"->".gif";else->if(video)".mp4" else ".jpg"}
 val source=editorFile ?: copyUploadSource(context,selected,video,suffix).also { cached=it }
 if(clip)withContext(Dispatchers.IO){val metadata=android.media.MediaMetadataRetriever();try{metadata.setDataSource(source.absolutePath);val duration=metadata.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()?:error("Не удалось определить длительность");require(duration in 1000..180000){"Для клипа выберите видео от 1 секунды до 3 минут"}}finally{metadata.release()}}
 phase="Загрузка";uploaded=api.uploadFile(if(video)"/videos"else "/media",source,mime,title, autoCaptions = autoCaptions && captionsAvailable == true){progress=it}
 if(!video)onDone()else{phase="Обработка";repeat(8){if(uploaded!!.optString("status")=="processing"){delay(1500);refreshVideo()}}}
 }catch(e:CancellationException){throw e}catch(e:Exception){error=failure(e)}finally{cached?.delete();busy=false}}}){Text("Загрузить")}
 else if(clip&&uploaded!!.optString("status")=="ready"&&uploaded!!.optInt("duration_sec") in 1..180)TextButton(enabled=!busy&&!rendering,onClick={scope.launch{busy=true;error="";try{api.request("/posts",JSONObject().put("text",title).put("audience",audience.value).put("video_ids",JSONArray().put(uploaded!!.getString("id"))).apply { soundtrack?.let { put("track_ids",JSONArray().put(it.id)) };if(trial && audience == PostAudience.Everyone) put("trial",true) });onDone()}catch(e:CancellationException){throw e}catch(e:Exception){error=failure(e)}finally{busy=false}}}){Text(if(trial) "Начать пробный показ" else "Опубликовать · " + audience.label)}
 else TextButton(enabled=!busy&&!rendering,onClick=if(clip)onClose else onDone){Text("Готово")}
 },dismissButton={TextButton(enabled=!busy&&!rendering,onClick={if(uploaded!=null&&!clip)onDone()else onClose()}){Text("Закрыть")}})
 if(chooseTrack) PostMediaPicker(api,false,0L,listOfNotNull(soundtrack),choose={soundtrack=it;chooseTrack=false},close={chooseTrack=false})
}

internal suspend fun copyUploadSource(context: android.content.Context, selected: Uri, video: Boolean, suffix: String): File {
    val copy = File.createTempFile("upload-", suffix, context.cacheDir)
    try {
        withContext(Dispatchers.IO) {
            val limit = if (video) 1024L * 1024 * 1024 else 10L * 1024 * 1024
            val source = context.contentResolver.openInputStream(selected) ?: error("Файл недоступен")
            source.use { input ->
                copy.outputStream().use { out ->
                    val buffer = ByteArray(65536)
                    var total = 0L
                    while (true) {
                        currentCoroutineContext().ensureActive()
                        val n = input.read(buffer)
                        if (n < 0) break
                        total += n
                        require(total <= limit) { "Файл слишком большой. Максимум " + if (video) "1 ГБ." else "10 МБ." }
                        out.write(buffer, 0, n)
                    }
                    require(total > 0) { "Файл пуст" }
                }
            }
        }
        return copy
    } catch (failure: Throwable) {
        copy.delete()
        throw failure
    }
}
