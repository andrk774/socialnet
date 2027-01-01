package com.socialnet.mobile

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.*
import androidx.activity.ComponentActivity
import androidx.activity.enableEdgeToEdge
import androidx.activity.compose.*
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.CancellationException

fun openSection(context:Context,path:String){
 val url=java.net.URI(BuildConfig.SERVER_URL.trimEnd('/')+"/").resolve(path)
 val base=java.net.URI(BuildConfig.SERVER_URL)
 require(url.scheme==base.scheme&&url.host==base.host&&url.port==base.port&&url.userInfo==null)
 context.startActivity(Intent(context,SectionActivity::class.java).putExtra("url",url.toString()))
}
class SectionActivity:ProtectedActivity(){
 private var web:WebView?=null
 private var mediaRequest by mutableStateOf<PermissionRequest?>(null)
 private var permissionInFlight:PermissionRequest?=null
 private fun trustedMediaOrigin(origin:Uri):Boolean = runCatching {
  val base=Uri.parse(BuildConfig.SERVER_URL)
  origin.scheme=="https" && origin.host==base.host && origin.port==base.port && origin.userInfo==null &&
   web?.url?.let { val current=Uri.parse(it);current.scheme==origin.scheme&&current.host==origin.host&&current.port==origin.port }==true &&
   !isFinishing && !isDestroyed
 }.getOrDefault(false)
 private fun cancelMediaRequest(){mediaRequest?.deny();mediaRequest=null;permissionInFlight?.deny();permissionInFlight=null}
 private val mediaPermissions=registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
  val request=permissionInFlight;permissionInFlight=null
  if(request!=null){
   val granted=request.resources.filter { resource ->
    val permission=when(resource){PermissionRequest.RESOURCE_AUDIO_CAPTURE->android.Manifest.permission.RECORD_AUDIO;PermissionRequest.RESOURCE_VIDEO_CAPTURE->android.Manifest.permission.CAMERA;else->null}
    permission!=null&&checkSelfPermission(permission)==android.content.pm.PackageManager.PERMISSION_GRANTED
   }
   if(trustedMediaOrigin(request.origin)&&granted.size==request.resources.size)request.grant(granted.toTypedArray())else request.deny()
  }
 }
 override fun onCreate(state:Bundle?){super.onCreate(state);enableEdgeToEdge();val url=intent.getStringExtra("url")?:run{finish();return}
 setContent {
  com.socialnet.mobile.theme.MangoTheme {
   ProtectedContent {
    val full=intent.getBooleanExtra("fullClient",false)
    val username=if(full) null else profileUsername(BuildConfig.SERVER_URL,url)
    val api=MobileSync.get(this@SectionActivity).api
    val section=remember(url) { if(full || intent.getBooleanExtra("site",false)) null else nativeSection(BuildConfig.SERVER_URL,url) }
    key(api,url) { when {
     username!=null -> NativeProfile(api,username){finish()}
     section=="photos" -> NativePhotos(api){finish()}
     section==null -> SectionContent(url,api,full)
     section==arcadeRoot -> OfflineArcade {finish()}
     isArcadePath(section) -> SectionContent(url,api,full)
     section.substringBefore('?') in setOf("coins","digital","loyalty") || section.startsWith("wallet?") -> NativeCoinStore(api, section){finish()}
     section.substringBefore('?') in setOf("ads","admin","admin/users","admin/errors") -> ManagementSection(api,section){finish()}
     section.substringBefore('?') in setOf("forms","booking","workflows") -> BusinessSection(api,section){finish()}
     section.substringBefore('?')=="market" -> NativeMarket(api){finish()}
     section=="spoken" -> NativeSpoken(api){finish()}
     section=="hikes/new" || section.startsWith("events/") -> NativeHike(api,section){finish()}
     section in setOf("studio","statistics","studio/insights") -> NativeInsights(api,section){finish()}
     section=="profile-preview" -> AudienceView(api){finish()}
     section=="help/comments" -> CommentHistory(api){finish()}
     section=="games" -> GameRankings(api){finish()}
     section=="dating" -> MeetPeople(api){finish()}
     section.substringBefore('?')=="edit" -> ProfileSections(api,section){finish()}
     section.substringBefore('?')=="support" || section=="reports/mine" -> SupportDesk(api,section){finish()}
     section.substringBefore('/')=="collections" -> PersonalCollections(api,section){finish()}
     section.substringBefore('?')=="search/geo" || section=="offline/routes" ||
         section.substringBefore('/') in setOf("routes","trails") -> NativeAtlas(api,section){finish()}
     section.substringBefore('?') in collectionSections -> NativeCollections(api,section){finish()}
     section.substringBefore('/') in readingSections -> NativeReading(api,section){finish()}
     section in travelSections || section.startsWith("p/") || section.startsWith("c/") -> SectionFrame(api,section){finish()}
     else -> NativeServices(api,section,onBack={finish()})
    } }
   }
  }
 }
 }
 @Composable private fun SectionContent(url:String,api:SocialnetApi,full:Boolean){
 var allowed by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var loading by remember{mutableStateOf(true)}
 var retry by remember{mutableIntStateOf(0)}
 var hasShell by remember{mutableStateOf(false)}
 var unread by remember{mutableIntStateOf(0)}
 val nativeCSS=remember{(assets.open("vk-import/mobile-layout.css").bufferedReader().use{it.readText()}+"\n"+assets.open("native-diamond.css").bufferedReader().use{it.readText()}).toByteArray(Charsets.UTF_8)}
 val music=remember{MusicSession.get(this@SectionActivity)}
 var fullMusic by remember{mutableStateOf(false)}
 LaunchedEffect(Unit){unread=MobileSync.get(this@SectionActivity).cached().optJSONObject("chats")?.objectItems()?.sumOf{it.optInt("unread")}?:0}
 if(fullMusic)MusicFull(api,music,onClose={fullMusic=false})
 val dark by rememberUpdatedState(MaterialTheme.colorScheme.surface.luminance()<0.5f)
 fun themeScript()="document.documentElement.setAttribute('data-native-theme','"+(if(dark)"dark" else "light")+"');document.documentElement.setAttribute('data-theme','"+(if(dark)"dark" else "light")+"');"
 LaunchedEffect(dark){web?.let{v->if(v.url?.startsWith(BuildConfig.SERVER_URL)==true)v.evaluateJavascript(themeScript(),null)}}
 var chooser by remember{mutableStateOf<ValueCallback<Array<Uri>>?>(null)}
 val picker=rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()){uris->chooser?.onReceiveValue(uris.toTypedArray());chooser=null}
 mediaRequest?.let { request -> AlertDialog(onDismissRequest={cancelMediaRequest()},title={Text("Доступ для звонка")},text={Text(if(request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE))"Разрешить SocialNet использовать камеру и микрофон для звонка?" else "Разрешить SocialNet использовать микрофон для звонка?")},confirmButton={TextButton(onClick={
  mediaRequest=null
  if(!trustedMediaOrigin(request.origin)){request.deny()}else{
   permissionInFlight=request
   mediaPermissions.launch(request.resources.map{if(it==PermissionRequest.RESOURCE_VIDEO_CAPTURE)android.Manifest.permission.CAMERA else android.Manifest.permission.RECORD_AUDIO}.distinct().toTypedArray())
  }
 }){Text("Разрешить")}},dismissButton={TextButton(onClick={cancelMediaRequest()}){Text("Не сейчас")}}) }
 fun internal(uri:Uri):Boolean{val base=Uri.parse(BuildConfig.SERVER_URL);return uri.scheme==base.scheme&&uri.host==base.host&&uri.port==base.port&&uri.userInfo==null}
 val client=remember(url) { if(intent.getBooleanExtra("site",false)) null else SectionAssets(assets, Uri.parse(url)) }
 LaunchedEffect(url,retry){
  loading=true
  error=""
  try {
   require(internal(Uri.parse(url)))
   if(Uri.parse(url).path?.startsWith("/admin")==true)
    require(canManageSocial(api.request("/users/me",allowOffline=false))){"Нет доступа"}
   // Local games start immediately. Cloud saves and rankings still require the session.
   if(client?.game==true) allowed=true
   if(api.hasSession())api.prepareWebSession()
   allowed=true
  }catch(e:CancellationException){throw e}
  catch(e:Exception){if(!allowed){error=e.message?:"Раздел недоступен";loading=false}}
 }
 BackHandler{if(web?.canGoBack()==true)web?.goBack()else finish()}
 val keyboardVisible=WindowInsets.ime.getBottom(androidx.compose.ui.platform.LocalDensity.current)>0
 val config=androidx.compose.ui.platform.LocalConfiguration.current
 val rail=railFits(config.screenWidthDp,config.screenHeightDp)
 Row(Modifier.fillMaxSize()) {
 if(hasShell&&rail)SocialRail("Меню",unread){openMainDestination(this@SectionActivity,it)}
 Scaffold(modifier=Modifier.weight(1f).imePadding(),bottomBar={if(hasShell&&!keyboardVisible)Column{
  MusicMini(api,music,onOpen={fullMusic=true})
  if(!rail)SocialBottomBar("Меню",unread){openMainDestination(this@SectionActivity,it)}
 }}){padding->Column(Modifier.padding(padding).consumeWindowInsets(padding).fillMaxSize()){
 if(loading)LinearProgressIndicator(Modifier.fillMaxWidth())
 if(error.isNotBlank())Column{Text(error);TextButton(onClick={if(web==null)retry++ else web?.reload()}){Text("Повторить")}}
 if(allowed)AndroidView(modifier=Modifier.fillMaxWidth().weight(1f),factory={context->WebView(context).also{v->web=v;
 // WRAP_CONTENT makes CSS viewport units zero in embedded Android pages.
 v.layoutParams=android.view.ViewGroup.LayoutParams(android.view.ViewGroup.LayoutParams.MATCH_PARENT,android.view.ViewGroup.LayoutParams.MATCH_PARENT)
 v.settings.javaScriptEnabled=true;v.settings.userAgentString=v.settings.userAgentString+" SocialNetAndroid";v.settings.domStorageEnabled=true;v.settings.allowFileAccess=false;v.settings.allowContentAccess=false;v.settings.mixedContentMode=WebSettings.MIXED_CONTENT_NEVER_ALLOW;CookieManager.getInstance().setAcceptThirdPartyCookies(v,false)
 val resourceCache=WebScreenCache(MobileSync.get(this@SectionActivity).api.screenCache){MobileSync.get(this@SectionActivity).api.networkClient()}
 v.webViewClient=object:WebViewClient(){override fun shouldInterceptRequest(view:WebView,request:WebResourceRequest):WebResourceResponse?{
  // Serve bundled styling as a same-origin stylesheet, preserving the site's CSP.
  if(request.method=="GET"&&internal(request.url)&&request.url.path=="/static/android-native-shell.css"&&request.url.query==null)
   return WebResourceResponse("text/css","UTF-8",java.io.ByteArrayInputStream(nativeCSS))
  if(request.method=="GET" && internal(request.url)) client?.load(request)?.let { return it }
  return resourceCache.load(request)
 }
 // pushState/replaceState from the web router bypass shouldOverrideUrlLoading.
 private var returningFromProfile=false
 override fun doUpdateVisitedHistory(view:WebView,url:String,isReload:Boolean){
  super.doUpdateVisitedHistory(view,url,isReload)
  if(full)return
  val username=profileUsername(BuildConfig.SERVER_URL,url)
  if(username==null){returningFromProfile=false;return}
  if(returningFromProfile || isFinishing || isDestroyed)return
  returningFromProfile=true
  view.post {
   if(web!==view || isFinishing || isDestroyed)return@post
   if(profileUsername(BuildConfig.SERVER_URL,view.url.orEmpty())!=username){returningFromProfile=false;return@post}
   val history=view.copyBackForwardList()
   val previous=(history.currentIndex-1 downTo 0).firstOrNull { index ->
    profileUsername(BuildConfig.SERVER_URL,history.getItemAtIndex(index).url.orEmpty())==null
   }
   openSection(this@SectionActivity,"/u/$username")
   if(previous==null)finish() else view.goBackOrForward(previous-history.currentIndex)
  }
 }
 override fun shouldOverrideUrlLoading(view:WebView,request:WebResourceRequest):Boolean{
 if(request.isForMainFrame && request.method=="GET" && internal(request.url)){
  if(client?.game==true && request.url.path=="/"+arcadeRoot) {
   finish()
   return true
  }
  if(!full && request.hasGesture() && request.url.toString()!=url) {
   nativeSection(BuildConfig.SERVER_URL,request.url.toString())?.let {
    openSection(this@SectionActivity,it)
    return true
   }
  }
  if(!full)profileUsername(BuildConfig.SERVER_URL,request.url.toString())?.let{
   openSection(this@SectionActivity,"/u/$it")
   return true
  }
 }
 if(!full&&request.isForMainFrame&&internal(request.url)&&request.hasGesture()&&request.url.query==null){
  nativeDestination(request.url.path)?.let{openMainDestination(this@SectionActivity,it);return true}
 }
 if(request.isForMainFrame&&internal(request.url)&&request.url.path?.matches(Regex("/calls/room/[0-9a-fA-F-]{36}"))==true&&request.url.getQueryParameter("open_browser")=="1"){
  val publicLink=request.url.buildUpon().clearQuery().build()
  view.loadUrl(publicLink.toString())
  return true
 }
 if(internal(request.url))return false;if(request.isForMainFrame&&request.hasGesture()){if(request.url.scheme in listOf("mailto","tel"))runCatching{startActivity(Intent(Intent.ACTION_VIEW,request.url))}else openCheckedLink(this@SectionActivity,request.url.toString())};return true}
 override fun onPageStarted(view:WebView,url:String,icon:android.graphics.Bitmap?){cancelMediaRequest();loading=true;error=""}
 private fun adapt(view:WebView,url:String,attempt:Int=0){if(internal(Uri.parse(url))){
  view.evaluateJavascript("""(function(){${themeScript()}if(!document.getElementById('socialnet-native-layout')){const style=document.createElement('link');style.id='socialnet-native-layout';style.rel='stylesheet';style.href=${org.json.JSONObject.quote(BuildConfig.SERVER_URL.trimEnd('/')+"/static/android-native-shell.css")};document.head.appendChild(style);}
   function adaptShell(){
    document.querySelectorAll('.shell > .topbar,.shell .tabbar,.shell .more-sheet').forEach(function(e){e.style.setProperty('display','none','important');});
    document.querySelectorAll('.shell .content').forEach(function(e){e.style.setProperty('padding-bottom','16px','important');});
   }
   adaptShell();
   if(!window.socialnetShellObserver){window.socialnetShellObserver=new MutationObserver(adaptShell);window.socialnetShellObserver.observe(document.documentElement,{childList:true,subtree:true});}
   return !!document.querySelector('.shell');})();"""){result->
   if(!isFinishing&&!isDestroyed&&web===view&&view.url==url){
    hasShell=result=="true"
    // The SPA can mount after onPageFinished. No JS bridge or extra permissions.
    if(!hasShell&&attempt<20)view.postDelayed({if(web===view&&view.url==url&&!isDestroyed)adapt(view,url,attempt+1)},250)
   }
  }
 }}
 override fun onPageCommitVisible(view:WebView,url:String){adapt(view,url)}
 override fun onPageFinished(view:WebView,url:String){adapt(view,url);loading=false}
 override fun onReceivedHttpError(view:WebView,request:WebResourceRequest,response:WebResourceResponse){if(request.isForMainFrame){error=when(response.statusCode){401->"Необходимо войти в аккаунт";403->"Нет доступа к разделу";404->"Раздел не найден";else->"Ошибка загрузки (${response.statusCode})"};loading=false}}
 override fun onReceivedError(view:WebView,request:WebResourceRequest,e:WebResourceError){if(request.isForMainFrame){error="Не удалось загрузить раздел. Проверьте соединение.";loading=false}}}
 v.webChromeClient=object:WebChromeClient(){
 override fun onPermissionRequest(request:PermissionRequest){
  if(!trustedMediaOrigin(request.origin)||request.resources.isEmpty()||request.resources.any{it!=PermissionRequest.RESOURCE_AUDIO_CAPTURE&&it!=PermissionRequest.RESOURCE_VIDEO_CAPTURE}||mediaRequest!=null||permissionInFlight!=null){request.deny();return}
  mediaRequest=request
 }
 override fun onPermissionRequestCanceled(request:PermissionRequest){if(mediaRequest===request)mediaRequest=null;if(permissionInFlight===request)permissionInFlight=null}
 override fun onShowFileChooser(view:WebView,callback:ValueCallback<Array<Uri>>,params:FileChooserParams):Boolean{chooser?.onReceiveValue(null);chooser=callback;picker.launch(params.acceptTypes.filter{it.isNotBlank()}.toTypedArray().ifEmpty{arrayOf("*/*")});return true}}
 v.loadUrl(url)}})
 }}}
 DisposableEffect(Unit){onDispose{cancelMediaRequest();chooser?.onReceiveValue(null);web?.stopLoading();web?.destroy();web=null}}
 }
 override fun onPause(){web?.onPause();super.onPause()}
 override fun onResume(){super.onResume();web?.onResume()}
}
