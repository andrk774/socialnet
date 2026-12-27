package com.socialnet.mobile

import android.net.Uri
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

@Composable fun MediaUploadDialog(api:SocialnetApi,kind:String,onClose:()->Unit,onDone:()->Unit){
 val context=LocalContext.current;val scope=rememberCoroutineScope();val video=kind!="photo";val clip=kind=="clip"
 var displayName by remember{mutableStateOf("")}
 var uri by remember{mutableStateOf<Uri?>(null)};var title by remember{mutableStateOf("")};var error by remember{mutableStateOf("")};var busy by remember{mutableStateOf(false)};var progress by remember{mutableIntStateOf(0)};var phase by remember{mutableStateOf("")};var uploaded by remember{mutableStateOf<JSONObject?>(null)}
 var captionsAvailable by remember { mutableStateOf<Boolean?>(null) }
 var autoCaptions by remember { mutableStateOf(false) }
 LaunchedEffect(api, video) {
  if (video) captionsAvailable = try { api.request("/ai/status", allowOffline = false).optBoolean("auto_captions") }
   catch (e: CancellationException) { throw e } catch (_: Exception) { false }
 }
 var trial by remember { mutableStateOf(false) }
 val picker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){value->if(value!=null){uri=value;error=""
  displayName=runCatching { context.contentResolver.query(value,arrayOf(android.provider.OpenableColumns.DISPLAY_NAME),null,null,null)
   ?.use { if(it.moveToFirst()) it.getString(0) else null } }.getOrNull() ?: value.lastPathSegment.orEmpty()
  title=displayName.substringBeforeLast('.').take(200)}}
 fun failure(e:Exception)=if(!video)mobileOperationError(e) else when((e as? ApiFailure)?.status){428->"Для загрузки нужно принять актуальные условия в настройках аккаунта.";413->"Файл слишком большой";415->"Формат файла не поддерживается";422->"Не удалось обработать файл. Проверьте формат и длительность.";503->"Обработка видео временно недоступна на сервере";else->e.message?:"Не удалось загрузить файл"}
 suspend fun refreshVideo(){val current=uploaded?:return;uploaded=api.request("/videos/${current.getString("id")}")}
 AlertDialog(onDismissRequest={if(!busy)onClose()},title={Text(when(kind){"photo"->"Загрузить фото";"clip"->"Добавить клип";else->"Загрузить видео"})},text={Column(Modifier.verticalScroll(rememberScrollState())){
 if(video && uploaded == null && captionsAvailable == true) {
  Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
   Checkbox(checked = autoCaptions, onCheckedChange = { autoCaptions = it }, enabled = !busy)
   Text("Создать автоматические субтитры")
  }
  Text("Звуковая дорожка будет передана провайдеру ИИ для распознавания речи.", style = MaterialTheme.typography.bodySmall)
 }
 if(clip) {
  Row(verticalAlignment=androidx.compose.ui.Alignment.CenterVertically) {
   Checkbox(checked=trial,enabled=!busy,onCheckedChange={trial=it})
   Text("Пробный показ на 24 часа")
  }
  if(trial) Text("Для открытого профиля. Клип доступен по ссылке, но первые сутки не появится в лентах подписчиков.", style=MaterialTheme.typography.bodySmall)
 }
 Text(if(video)"MP4, MOV, MKV или WEBM · до 1 ГБ"else "JPEG, PNG или GIF · до 10 МБ")
 if(clip)Text("Клип — видео до 3 минут. После обработки можно опубликовать его для всех.")
 if(uploaded==null){TextButton(onClick={picker.launch(if(video)arrayOf("video/*")else arrayOf("image/jpeg","image/png","image/gif"))},enabled=!busy){Text(if(uri==null)"Выбрать файл"else "Выбрать другой файл")};if(uri!=null)SocialTextField(title,{title=it.take(200)},label={Text("Название")},enabled=!busy)}
 if(busy){LinearProgressIndicator(progress={progress/100f},modifier=Modifier.fillMaxWidth());Text("$phase · $progress%")}
 uploaded?.let{v->Text(if(!video)"Фото добавлено в библиотеку"else when(v.optString("status")){"ready"->"Видео готово";"failed"->"Обработка не удалась. Видео сохранено в библиотеке со статусом ошибки.";else->"Видео загружено и обрабатывается. Его можно найти в разделе «Видео»."})
 if(video&&v.optString("status")!="ready")TextButton(enabled=!busy,onClick={scope.launch{busy=true;try{refreshVideo();error=""}catch(e:Exception){if(e is CancellationException)throw e;error=failure(e)}finally{busy=false}}}){Text("Проверить обработку")}
 if(clip&&v.optString("status")=="ready"&&v.optInt("duration_sec")>180)Text("Этот ролик длиннее 3 минут. Он останется в разделе «Видео».")
 }
 if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
 }},confirmButton={
 if(uploaded==null)TextButton(enabled=uri!=null&&!busy,onClick={scope.launch{busy=true;error="";progress=0;phase="Подготовка";var cached:java.io.File?=null;try{
 val selected=uri!!
 val rawType=context.contentResolver.getType(selected)
 val mime=if(video)rawType?:"video/mp4" else attachmentMime(rawType,displayName)
 val suffix=when(mime){"image/png"->".png";"image/gif"->".gif";else->if(video)".mp4" else ".jpg"}
 cached=withContext(Dispatchers.IO){val f=java.io.File.createTempFile("upload-",suffix,context.cacheDir);try{context.contentResolver.openInputStream(selected)?.use{input->f.outputStream().use{out->val buffer=ByteArray(65536);var total=0L;while(true){currentCoroutineContext().ensureActive();val n=input.read(buffer);if(n<0)break;total+=n;require(total<=if(video)1024L*1024*1024 else 10L*1024*1024){"Файл слишком большой. Максимум "+if(video)"1 ГБ." else "10 МБ."};out.write(buffer,0,n)}}}?:error("Файл недоступен");require(f.length()>0){"Файл пуст"};f}catch(e:Exception){f.delete();throw e}}
 if(clip)withContext(Dispatchers.IO){val metadata=android.media.MediaMetadataRetriever();try{metadata.setDataSource(cached!!.absolutePath);val duration=metadata.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()?:error("Не удалось определить длительность");require(duration in 1000..180000){"Для клипа выберите видео от 1 секунды до 3 минут"}}finally{metadata.release()}}
 phase="Загрузка";uploaded=api.uploadFile(if(video)"/videos"else "/media",cached!!,mime,title, autoCaptions = autoCaptions && captionsAvailable == true){progress=it}
 if(!video)onDone()else{phase="Обработка";repeat(8){if(uploaded!!.optString("status")=="processing"){delay(1500);refreshVideo()}}}
 }catch(e:CancellationException){throw e}catch(e:Exception){error=failure(e)}finally{cached?.delete();busy=false}}}){Text("Загрузить")}
 else if(clip&&uploaded!!.optString("status")=="ready"&&uploaded!!.optInt("duration_sec") in 1..180)TextButton(enabled=!busy,onClick={scope.launch{busy=true;error="";try{api.request("/posts",JSONObject().put("text",title).put("audience","everyone").put("video_ids",JSONArray().put(uploaded!!.getString("id"))).apply { if(trial) put("trial",true) });onDone()}catch(e:CancellationException){throw e}catch(e:Exception){error=failure(e)}finally{busy=false}}}){Text(if(trial) "Начать пробный показ" else "Опубликовать для всех")}
 else TextButton(enabled=!busy,onClick=if(clip)onClose else onDone){Text("Готово")}
 },dismissButton={TextButton(enabled=!busy,onClick={if(uploaded!=null&&!clip)onDone()else onClose()}){Text("Закрыть")}})
}
