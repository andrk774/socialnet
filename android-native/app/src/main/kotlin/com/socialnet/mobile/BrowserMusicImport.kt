package com.socialnet.mobile

import android.graphics.BitmapFactory
import android.media.MediaPlayer
import android.webkit.*
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.*
import org.json.JSONObject
import java.io.File

@OptIn(ExperimentalMaterial3Api::class)
@Composable internal fun VkMusicImport(api:SocialnetApi,onClose:()->Unit) {
 val context=LocalContext.current;val scope=rememberCoroutineScope()
 val engine=remember{VkImportEngine(context)}
 val files=remember{mutableListOf<File>()}
 val ledger=remember{context.getSharedPreferences("vk-import-history",0)}
 var account by remember{mutableStateOf("")}
 var browser by remember{mutableStateOf(false)}
 var address by remember{mutableStateOf("vk.com")}
 var page by remember{mutableStateOf(ImportPage())}
 var pageProgress by remember{mutableIntStateOf(0)}
 var pageSlow by remember{mutableStateOf(false)}
 var pageSequence by remember{mutableIntStateOf(0)}
 var desktop by remember{mutableStateOf(false)}
 var rows by remember{mutableStateOf(emptyList<JSONObject>())}
 val streams=remember{mutableStateListOf<String>()}
 var selected by remember{mutableStateOf<JSONObject?>(null)}
 var title by remember{mutableStateOf("")};var artist by remember{mutableStateOf("")}
 var audio by remember{mutableStateOf<VkAudio?>(null)}
 var cover by remember{mutableStateOf<ByteArray?>(null)}
 var coverNote by remember{mutableStateOf("")}
 var verified by remember{mutableStateOf(false)}
 var status by remember{mutableStateOf("")};var busy by remember{mutableStateOf(false)}
 var job by remember{mutableStateOf<Job?>(null)}
 var player by remember{mutableStateOf<MediaPlayer?>(null)}
 fun stopPlayer(){player?.release();player=null}
 fun run(block:suspend()->Unit){if(busy)return;job=scope.launch{busy=true;status="";try{block()}catch(e:CancellationException){status="Остановлено";throw e}catch(e:Exception){status=when(e){is java.io.IOException->"Не удалось получить файл. Проверьте сеть и обновите источник в исходном сервисе.";else->e.message?.take(240)?:"Операция не выполнена"}}finally{busy=false}}}
 val core=remember{context.assets.open("vk-import/core.js").bufferedReader().use{it.readText()}}
 val collect=remember{context.assets.open("vk-import/collect.js").bufferedReader().use{it.readText()}.trim().removeSuffix(";")}
 val playing=remember{context.assets.open("vk-import/playing.js").bufferedReader().use{it.readText()}.trim().removeSuffix(";")}
 val web=remember{WebView(context).apply{
  // Percentage-height внешнего сервиса входа layouts collapse when WebView retains WRAP_CONTENT.
  layoutParams=android.view.ViewGroup.LayoutParams(android.view.ViewGroup.LayoutParams.MATCH_PARENT,android.view.ViewGroup.LayoutParams.MATCH_PARENT)
  settings.javaScriptEnabled=true;settings.domStorageEnabled=true;settings.allowFileAccess=false;settings.allowContentAccess=false
  settings.mixedContentMode=WebSettings.MIXED_CONTENT_NEVER_ALLOW;settings.setSupportMultipleWindows(false)
  // Keep the device WebView user agent for внешнего сервиса входа instead of impersonating old desktop Chrome.
  settings.useWideViewPort=true;settings.loadWithOverviewMode=true;settings.setSupportZoom(true);settings.builtInZoomControls=true;settings.displayZoomControls=false
  CookieManager.getInstance().setAcceptThirdPartyCookies(this,false)
  webChromeClient=object:WebChromeClient(){
   override fun onProgressChanged(v:WebView,progress:Int){pageProgress=progress}
  }
  webViewClient=object:WebViewClient(){
   override fun shouldOverrideUrlLoading(v:WebView,r:WebResourceRequest):Boolean {
    if(!r.isForMainFrame)return false
    if(VkImportPolicy.navigation(r.url.toString()))return false
    page=page.fail("Сервис предложил переход за пределы разрешённых страниц. Выберите другой способ входа на странице источника.")
    return true
   }
   override fun onPageStarted(v:WebView,u:String,b:android.graphics.Bitmap?){
    address=android.net.Uri.parse(u).host.orEmpty()
    page=page.start(u);pageProgress=0;pageSlow=false;pageSequence++
   }
   override fun onPageFinished(v:WebView,u:String){
    page=page.finish(u)
    if(!page.loading)pageSlow=false
    CookieManager.getInstance().flush()
   }
   override fun onReceivedError(v:WebView,r:WebResourceRequest,e:WebResourceError){
    if(r.isForMainFrame&&page.error.isBlank())page=page.fail(
     if(e.errorCode==ERROR_FAILED_SSL_HANDSHAKE) ImportPage.TLS_ERROR
     else "Страница источника не загрузилась. Проверьте подключение и нажмите «Обновить».")
   }
   override fun onReceivedHttpError(v:WebView,r:WebResourceRequest,e:WebResourceResponse){
    if(r.isForMainFrame)page=page.fail("Сервис вернул ошибку ${e.statusCode}. Попробуйте обновить страницу позже.")
   }
   override fun onReceivedSslError(v:WebView,h:SslErrorHandler,e:android.net.http.SslError){
    h.cancel()
    page=page.certificateFailed(e.url)
   }
   override fun shouldInterceptRequest(v:WebView,r:WebResourceRequest):WebResourceResponse?{
    val u=r.url.toString();if(VkImportPolicy.manifest(u))v.post{if(!streams.contains(u)){if(streams.size>=30)streams.removeAt(0);streams.add(u)}}
    return null
   }
  }
  addOnLayoutChangeListener(object:android.view.View.OnLayoutChangeListener{
   override fun onLayoutChange(v:android.view.View,l:Int,t:Int,r:Int,b:Int,ol:Int,ot:Int,or:Int,ob:Int){
    if(r>l&&b>t){removeOnLayoutChangeListener(this);if(url==null)loadUrl("https://vk.com/audio")}
   }
  })
 }}
 LaunchedEffect(pageSequence,browser){
  if(browser&&page.loading){delay(25000);if(page.loading)pageSlow=true}
 }
 LaunchedEffect(Unit){try{account=api.request("/users/me").getString("id")}catch(_:Exception){status="Для импорта нужен вход в SocialNet"}}
 DisposableEffect(Unit){onDispose{job?.cancel();stopPlayer();web.stopLoading();web.destroy();engine.close();files.forEach{it.delete()}}}
 fun choose(item:JSONObject){stopPlayer();selected=item;title=item.optString("title");artist=item.optString("artist");audio=null;cover=null;verified=false;status="";coverNote=""}
 suspend fun readCover(){
  val url=selected?.optString("cover").orEmpty();cover=null
  if(!VkImportPolicy.media(url,true)){coverNote="Обложка не найдена — можно выбрать изображение";return}
  try{val bytes=engine.bytes(url,VkImportPolicy.COVER_LIMIT,true);val options=BitmapFactory.Options().apply{inJustDecodeBounds=true};BitmapFactory.decodeByteArray(bytes,0,bytes.size,options)
   require(options.outWidth in 1..4096&&options.outHeight in 1..4096){"Обложка слишком большая"};cover=bytes;coverNote="Обложка готова"
  }catch(e:CancellationException){throw e}catch(_:Exception){coverNote="Обложку скачать не удалось — можно выбрать изображение"}
 }
 fun download(url:String,stream:Boolean){run{stopPlayer();audio=null;verified=false;val result=engine.audio(url,stream){status=it};files.add(result.file);audio=result;readCover();status="Файл готов · ${result.ext.uppercase()} · ${result.seconds.toInt()} с. Прослушайте и подтвердите песню."}}
 val export=rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("audio/*")){uri->if(uri!=null)run{val file=requireNotNull(audio).file;withContext(Dispatchers.IO){context.contentResolver.openOutputStream(uri)?.use{out->file.inputStream().use{it.copyTo(out)}}?:error("Не удалось сохранить файл")};status="Аудиофайл сохранён"}}
 val localCover=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){uri->if(uri!=null)run{
  val bytes=withContext(Dispatchers.IO){context.contentResolver.openInputStream(uri)!!.use{val out=java.io.ByteArrayOutputStream();val b=ByteArray(8192);while(true){val n=it.read(b);if(n<0)break;require(out.size()+n<=VkImportPolicy.COVER_LIMIT){"Обложка больше 5 МБ"};out.write(b,0,n)};out.toByteArray()}}
  val o=BitmapFactory.Options().apply{inJustDecodeBounds=true};BitmapFactory.decodeByteArray(bytes,0,bytes.size,o);require(o.outWidth in 1..4096&&o.outHeight in 1..4096){"Выберите изображение до 4096 × 4096"};cover=bytes;coverNote="Выбрана обложка"
 }}
 val localAudio=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){uri->if(uri!=null)run{
  stopPlayer();verified=false;audio=null
  val f=File.createTempFile("vk-import-",".audio",context.cacheDir);files.add(f)
  withContext(Dispatchers.IO){context.contentResolver.openInputStream(uri)!!.use{input->f.outputStream().use{out->val b=ByteArray(65536);var total=0;while(true){currentCoroutineContext().ensureActive();val n=input.read(b);if(n<0)break;total+=n;require(total<=VkImportPolicy.AUDIO_LIMIT){"Трек больше 50 МБ"};out.write(b,0,n)}}}}
  audio=engine.inspect(f);if(selected==null)choose(JSONObject().put("key","local-${java.util.UUID.randomUUID()}").put("title","Мой трек"))
  audio=engine.inspect(f);status="Файл открыт. Проверьте название и исполнителя."
 }}
 fun scan(){run{
  require(page.ready&&VkImportPolicy.page(web.url.orEmpty())){"Откройте музыку на странице источника"}
  val result=web.json("(()=>{ $core;const list=$collect;const current=$playing;try{const t=SocialnetVK.playingTrack(current,list.items);list.items=[t,...list.items.filter(x=>x.key!==t.key)];}catch(e){}return list;})()").getJSONObject("value")
  rows=(0 until result.getJSONArray("items").length().coerceAtMost(200)).map{result.getJSONArray("items").getJSONObject(it)}
  browser=false;status=if(rows.isEmpty())"Треки не найдены. Откройте «Моя музыка», прокрутите список и повторите." else "Найдено ${rows.size}. Выберите песню."
 }}
 fun importTrack(){run{
  val item=requireNotNull(selected);val file=requireNotNull(audio);require(verified&&title.isNotBlank()&&account.isNotBlank())
  val key=BuildConfig.SERVER_URL+"|"+account+"|"+item.getString("key")
  var id=ledger.getString(key,null)
  require(id!="pending"){"Результат прошлой отправки неизвестен. Проверьте «Мою музыку», прежде чем повторять импорт."}
  if(id==null){
   require(ledger.edit().putString(key,"pending").commit()){"Не удалось сохранить состояние переноса"}
   status="Отправка аудио в SocialNet…"
   try{id=api.importMusic(file.file,file.mime,title,artist,account).getString("id");require(id!!.matches(Regex("[a-fA-F0-9-]{36}")));require(ledger.edit().putString(key,id).commit())}
   catch(e:ApiFailure){if(e.status in listOf(400,401,403,413,415,422,429,451))ledger.edit().remove(key).commit();throw e}
  }
  status="Аудио сохранено";val picture=cover
  if(picture!=null){
   require(api.request("/users/me").getString("id")==account){"Аккаунт изменился"}
   try{val options=BitmapFactory.Options().apply{inJustDecodeBounds=true};BitmapFactory.decodeByteArray(picture,0,picture.size,options);val mime=options.outMimeType?:error("Формат обложки не определён");val ext=mapOf("image/jpeg" to "jpg","image/png" to "png","image/webp" to "webp","image/gif" to "gif")[mime]?:error("Формат обложки не поддерживается");api.upload("/tracks/$id/cover","cover.$ext",mime,picture);status="Готово: трек и обложка в SocialNet"}
   catch(e:CancellationException){throw e}catch(_:Exception){status="Трек сохранён, обложка не отправлена. Повторный импорт отправит только обложку."}
  }else status="Готово: трек в SocialNet без обложки"
 }}
 Dialog(onDismissRequest={if(browser)browser=false else if(!busy&&selected!=null){selected=null;audio=null;stopPlayer()}else if(!busy)onClose()},properties=DialogProperties(usePlatformDefaultWidth=false)){
  Surface(Modifier.fillMaxSize()){Column(Modifier.fillMaxSize().systemBarsPadding().imePadding()){
   CenterAlignedTopAppBar(title={Text(if(browser)address else "Музыка из браузера")},windowInsets=WindowInsets(0,0,0,0),actions={IconButton(onClick={if(browser)browser=false else if(!busy)onClose()}){Icon(Icons.Default.Close,"Закрыть")}})
   if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
   if(browser){
    if(page.music&&page.error.isBlank())Text("Запустите нужный трек, затем получите список.",Modifier.padding(horizontal=12.dp,vertical=4.dp),style=MaterialTheme.typography.bodySmall)
    if(page.loading)LinearProgressIndicator(progress={pageProgress/100f},modifier=Modifier.fillMaxWidth())
    if(page.error.isNotBlank())Text(page.error,Modifier.padding(horizontal=12.dp),color=MaterialTheme.colorScheme.error,style=MaterialTheme.typography.bodySmall)
    if(page.resourceRejected&&page.ready)Text("Часть ресурсов не загрузилась. Некоторые обложки или записи могут быть недоступны.",Modifier.padding(horizontal=12.dp),style=MaterialTheme.typography.bodySmall)
    if(status.isNotBlank()&&!busy&&page.error.isBlank())Text(status,Modifier.padding(horizontal=12.dp),style=MaterialTheme.typography.bodySmall,maxLines=3,overflow=TextOverflow.Ellipsis)
    if(pageSlow&&page.loading&&page.error.isBlank())Text("Сервис долго загружается. Можно подождать или обновить страницу.",Modifier.padding(horizontal=12.dp),style=MaterialTheme.typography.bodySmall)
    Row(Modifier.fillMaxWidth().padding(horizontal=12.dp),horizontalArrangement=Arrangement.SpaceBetween){
     TextButton(onClick={page=page.start(web.url.orEmpty());pageSlow=false;web.reload()}){Text("Обновить")}
     if(page.music)TextButton(onClick={page=page.start(web.url.orEmpty());pageSlow=false;desktop=!desktop;web.settings.userAgentString=if(desktop)WebSettings.getDefaultUserAgent(context).replace(Regex("\\([^)]*\\)"),"(X11; Linux x86_64)").replace(" Mobile","") else WebSettings.getDefaultUserAgent(context);web.reload()}){Text(if(desktop)"Мобильная версия" else "Версия для компьютера")}
    }
    AndroidView(factory={web},modifier=Modifier.fillMaxWidth().weight(1f))
    if(page.music)Button(onClick=::scan,enabled=!busy&&page.ready,shape=RoundedCornerShape(14.dp),modifier=Modifier.fillMaxWidth().padding(12.dp).heightIn(min=48.dp)){Text("Получить список треков")}
   }else Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
    Surface(color=MaterialTheme.colorScheme.surfaceContainer,shape=RoundedCornerShape(18.dp),modifier=Modifier.fillMaxWidth()){
     Column(Modifier.padding(18.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
      Text(if(selected==null)"Любимая музыка — в SocialNet" else "Подготовьте трек к переносу",style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold)
      Text("1. Откройте источник и включите песню\n2. Получите аудио и проверьте обложку\n3. Прослушайте и перенесите трек",style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
     }
    }
    Button(onClick={status="";browser=true},enabled=!busy,shape=RoundedCornerShape(14.dp),modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(if(selected==null)"Открыть источник" else "Получить аудио из источника")}
    OutlinedButton(onClick={localAudio.launch(arrayOf("audio/*"))},enabled=!busy,shape=RoundedCornerShape(14.dp),modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text("Выбрать аудиофайл на телефоне")}
    if(status.isNotBlank())Text(status,style=MaterialTheme.typography.bodyMedium)
    if(busy)TextButton(onClick={job?.cancel()}){Text("Остановить")}
    if(selected==null){if(rows.isNotEmpty())Text("Выберите трек · ${rows.size}",style=MaterialTheme.typography.titleMedium);rows.forEach{item->OutlinedCard(onClick={choose(item)},enabled=!busy,shape=RoundedCornerShape(14.dp),modifier=Modifier.fillMaxWidth()){
     Column(Modifier.padding(14.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){Text(item.optString("title"),style=MaterialTheme.typography.titleMedium,maxLines=2,overflow=TextOverflow.Ellipsis);Text(item.optString("artist"),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant);Text(if(VkImportPolicy.media(item.optString("url")))"Аудио доступно · выбрать" else "Открыть и получить аудио",style=MaterialTheme.typography.labelMedium,color=MaterialTheme.colorScheme.primary)}
    }}}else{
     TextButton(onClick={selected=null;audio=null;stopPlayer()},enabled=!busy){Text("Выбрать другую песню")}
     SocialTextField(title,{title=it.take(200);verified=false},label={Text("Название")},enabled=!busy,singleLine=true,modifier=Modifier.fillMaxWidth())
     SocialTextField(artist,{artist=it.take(200);verified=false},label={Text("Исполнитель")},enabled=!busy,singleLine=true,modifier=Modifier.fillMaxWidth())
     val direct=selected!!.optString("url")
     if(audio==null&&!VkImportPolicy.media(direct)&&streams.isEmpty())Surface(color=MaterialTheme.colorScheme.surfaceContainer,shape=RoundedCornerShape(14.dp)){
      Text("Пока найдены только название и исполнитель. Нажмите «Получить аудио из источника», включите именно эту песню и снова получите список. Если источник не появится, выберите готовый аудиофайл на телефоне.",Modifier.padding(16.dp),style=MaterialTheme.typography.bodyMedium)
     }
     if(VkImportPolicy.media(direct))Button(onClick={download(direct,false)},enabled=!busy){Text("Скачать выбранную запись")}
     if(audio==null&&streams.isNotEmpty()){
      Text("Найденные потоки",style=MaterialTheme.typography.titleMedium)
      Text("Поток может относиться к другой песне. После скачивания обязательно прослушайте файл.",style=MaterialTheme.typography.bodySmall)
      streams.asReversed().forEachIndexed{i,u->OutlinedButton(onClick={download(u,true)},enabled=!busy,modifier=Modifier.fillMaxWidth()){Text("Поток ${i+1} · ${android.net.Uri.parse(u).host}")}}
     }
     audio?.let{a->
      Text("${a.ext.uppercase()} · ${a.seconds.toInt()} с · ${a.file.length()/1024} КБ")
      OutlinedButton(enabled=!busy,onClick={if(player!=null)stopPlayer() else {player=MediaPlayer().apply{setDataSource(a.file.absolutePath);setOnPreparedListener{it.start()};setOnCompletionListener{stopPlayer()};setOnErrorListener{_,_,_->stopPlayer();status="Не удалось воспроизвести файл";true};prepareAsync()}}}){Text(if(player==null)"Прослушать" else "Остановить воспроизведение")}
      cover?.let{b->val bitmap=remember(b){BitmapFactory.decodeByteArray(b,0,b.size,BitmapFactory.Options().apply{inSampleSize=4})};if(bitmap!=null)Image(bitmap.asImageBitmap(),"Обложка",Modifier.size(96.dp))}
      if(coverNote.isNotBlank())Text(coverNote,style=MaterialTheme.typography.bodySmall)
      TextButton(onClick={localCover.launch(arrayOf("image/*"))},enabled=!busy){Text("Выбрать обложку")}
      Row{Checkbox(verified,{verified=it},enabled=!busy);Text("Я прослушал файл: песня, название и исполнитель совпадают",Modifier.padding(top=10.dp))}
      OutlinedButton(onClick={export.launch(VkImportPolicy.filename(artist,title,a.ext))},enabled=!busy,modifier=Modifier.fillMaxWidth()){Text("Сохранить аудиофайл на телефон")}
     }
     Button(onClick=::importTrack,enabled=!busy&&audio!=null&&verified&&title.isNotBlank()&&account.isNotBlank(),shape=RoundedCornerShape(14.dp),modifier=Modifier.fillMaxWidth().heightIn(min=50.dp)){Text(if(busy)"Перенос…" else "Перенести в SocialNet")}
     if(audio==null)Text("Кнопка станет доступна после получения и проверки аудио.",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
     else if(!verified)Text("Прослушайте трек и подтвердите, что название и исполнитель совпадают.",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
    }
    Text("Переносятся доступные файлы и поддерживаемые незашифрованные потоки. Загружайте музыку, которую вы вправе размещать. Обложка добавляется к треку в SocialNet отдельно.",style=MaterialTheme.typography.bodySmall)
   }
  }}
 }
}
