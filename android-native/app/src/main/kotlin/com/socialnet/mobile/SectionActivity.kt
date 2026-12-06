package com.socialnet.mobile

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.*
import androidx.activity.ComponentActivity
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
class SectionActivity:ComponentActivity(){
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
 override fun onCreate(state:Bundle?){super.onCreate(state);val url=intent.getStringExtra("url")?:run{finish();return}
 setContent{com.socialnet.mobile.theme.MangoTheme{val uri=Uri.parse(url);val base=Uri.parse(BuildConfig.SERVER_URL);val parts=uri.pathSegments;if(uri.scheme==base.scheme&&uri.host==base.host&&uri.port==base.port&&uri.userInfo==null&&parts.size==2&&parts[0]=="u"){NativeProfile(MobileSync.get(this@SectionActivity).api,parts[1]){finish()}}else if(uri.scheme==base.scheme&&uri.host==base.host&&uri.port==base.port&&uri.userInfo==null&&uri.path=="/photos"&&uri.query==null){NativePhotos(MobileSync.get(this@SectionActivity).api){finish()}}else SectionContent(url)}}}
 @Composable private fun SectionContent(url:String){
 var allowed by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var loading by remember{mutableStateOf(true)}
 var retry by remember{mutableIntStateOf(0)}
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
 LaunchedEffect(url,retry){loading=true;error="";try{require(internal(Uri.parse(url)));if(Uri.parse(url).path?.startsWith("/admin")==true){val role=MobileSync.get(this@SectionActivity).api.request("/users/me").optString("role");require(role in listOf("admin","moderator")){"Нет доступа"}};val offlineGame=Uri.parse(url).path in setOf("/static/games/index.html","/static/games/tetris/index.html","/static/games/snake/index.html","/static/games/merge/index.html","/static/games/mines/index.html","/static/games/sudoku/index.html");if(offlineGame){allowed=true;try{MobileSync.get(this@SectionActivity).api.prepareWebSession()}catch(e:CancellationException){throw e}catch(_:Exception){}}else{try{MobileSync.get(this@SectionActivity).api.prepareWebSession()}catch(e:java.io.IOException){if(!MobileSync.get(this@SectionActivity).api.hasSession())throw e}};allowed=true}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message?:"Раздел недоступен";loading=false}}
 BackHandler{if(web?.canGoBack()==true)web?.goBack()else finish()}
 Scaffold{padding->Column(Modifier.padding(padding).fillMaxSize()){
 if(loading)LinearProgressIndicator(Modifier.fillMaxWidth())
 if(error.isNotBlank())Column{Text(error);TextButton(onClick={if(web==null)retry++ else web?.reload()}){Text("Повторить")}}
 if(allowed)AndroidView(modifier=Modifier.fillMaxWidth().weight(1f),factory={context->WebView(context).also{v->web=v;
 // WRAP_CONTENT makes CSS viewport units zero in embedded Android pages.
 v.layoutParams=android.view.ViewGroup.LayoutParams(android.view.ViewGroup.LayoutParams.MATCH_PARENT,android.view.ViewGroup.LayoutParams.MATCH_PARENT)
 v.settings.javaScriptEnabled=true;v.settings.userAgentString=v.settings.userAgentString+" SocialNetAndroid";v.settings.domStorageEnabled=true;v.settings.allowFileAccess=false;v.settings.allowContentAccess=false;v.settings.mixedContentMode=WebSettings.MIXED_CONTENT_NEVER_ALLOW;CookieManager.getInstance().setAcceptThirdPartyCookies(v,false)
 val resourceCache=WebScreenCache(MobileSync.get(this@SectionActivity).api.screenCache){MobileSync.get(this@SectionActivity).api.networkClient()}
 v.webViewClient=object:WebViewClient(){override fun shouldInterceptRequest(view:WebView,request:WebResourceRequest):WebResourceResponse?=resourceCache.load(request)
override fun shouldOverrideUrlLoading(view:WebView,request:WebResourceRequest):Boolean{
 if(request.isForMainFrame&&internal(request.url)&&request.url.path?.matches(Regex("/calls/room/[0-9a-fA-F-]{36}"))==true&&request.url.getQueryParameter("open_browser")=="1"){
  val publicLink=request.url.buildUpon().clearQuery().build()
  view.loadUrl(publicLink.toString())
  return true
 }
 if(internal(request.url))return false;if(request.isForMainFrame&&request.hasGesture()){if(request.url.scheme in listOf("mailto","tel"))runCatching{startActivity(Intent(Intent.ACTION_VIEW,request.url))}else openCheckedLink(this@SectionActivity,request.url.toString())};return true}
 override fun onPageStarted(view:WebView,url:String,icon:android.graphics.Bitmap?){cancelMediaRequest();loading=true;error=""}
 private fun adapt(view:WebView,url:String){if(internal(Uri.parse(url))){
  val mobileCSS=assets.open("vk-import/mobile-layout.css").bufferedReader().use{it.readText()}+"\n"+assets.open("native-diamond.css").bufferedReader().use{it.readText()}
  view.evaluateJavascript("""(function(){${themeScript()}if(!document.getElementById('socialnet-native-layout')){const style=document.createElement('style');style.id='socialnet-native-layout';style.textContent=${org.json.JSONObject.quote(mobileCSS)};document.head.appendChild(style);}function adapt(){document.querySelectorAll('.shell > .topbar').forEach(function(e){e.style.setProperty('display','none','important');});}adapt();if(!window.socialnetShellObserver){window.socialnetShellObserver=new MutationObserver(adapt);window.socialnetShellObserver.observe(document.documentElement,{childList:true,subtree:true});}})();""",null)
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
 }}
 DisposableEffect(Unit){onDispose{cancelMediaRequest();chooser?.onReceiveValue(null);web?.stopLoading();web?.destroy();web=null}}
 }
 override fun onPause(){web?.onPause();super.onPause()}
 override fun onResume(){super.onResume();web?.onResume()}
}
