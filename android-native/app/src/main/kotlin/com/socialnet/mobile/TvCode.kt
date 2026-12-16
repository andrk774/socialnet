package com.socialnet.mobile

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.*
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.google.zxing.BinaryBitmap
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import java.net.URI
import java.util.concurrent.Executors
import kotlinx.coroutines.*
import org.json.JSONArray
import org.json.JSONObject

internal fun tvQR(link:String,server:String):String? {
    val prefix=server.trimEnd('/')+"/#tv="
    return link.removePrefix(prefix).takeIf{ link.startsWith(prefix) && it.matches(Regex("[0-9]{6}")) }
}

@Composable
private fun ScanTV(onPin:(String)->Unit,onFailure:()->Unit) {
    val context=LocalContext.current
    val lifecycle=LocalLifecycleOwner.current
    val view=remember(context){PreviewView(context).apply{implementationMode=PreviewView.ImplementationMode.COMPATIBLE}}
    AndroidView(factory={view},modifier=Modifier.fillMaxWidth().height(210.dp))
    DisposableEffect(view,lifecycle){
        val worker=Executors.newSingleThreadExecutor()
        val main=ContextCompat.getMainExecutor(context)
        val preview=Preview.Builder().build().also{it.surfaceProvider=view.surfaceProvider}
        val analysis=ImageAnalysis.Builder().setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
        var provider:ProcessCameraProvider?=null
        var active=true
        analysis.setAnalyzer(worker){frame->
            try{
                val plane=frame.planes[0]
                val bytes=ByteArray(plane.buffer.remaining())
                plane.buffer.get(bytes)
                val source=PlanarYUVLuminanceSource(bytes,plane.rowStride,frame.height,0,0,frame.width,frame.height,false)
                val text=QRCodeReader().decode(BinaryBitmap(HybridBinarizer(source))).text
                tvQR(text,BuildConfig.SERVER_URL)?.let{pin->main.execute{if(active)onPin(pin)}}
            }catch(_:Exception){ /* Continue until a SocialNet TV code is in frame. */ }
            finally{frame.close()}
        }
        val future=ProcessCameraProvider.getInstance(context)
        future.addListener({
            if(active)try{
                provider=future.get()
                provider?.bindToLifecycle(lifecycle,CameraSelector.DEFAULT_BACK_CAMERA,preview,analysis)
            }catch(_:Exception){onFailure()}
        },main)
        onDispose{active=false;analysis.clearAnalyzer();provider?.unbind(preview,analysis);worker.shutdown()}
    }
}

internal object ScreenLink {
    var key by mutableStateOf("")
    var waitingFor:Pair<String,Long>?=null
    fun clear(){key="";waitingFor=null}
}

@Composable
internal fun TvCodePanel(media:TvMedia?, queue:List<TvMedia>, index:Int, position:()->Long, pause:()->Unit) {
    val context=LocalContext.current
    val api=MobileSync.get(context).api
    val scope=rememberCoroutineScope()
    var pin by remember { mutableStateOf("") }
    var status by remember { mutableStateOf<JSONObject?>(null) }
    var busy by remember { mutableStateOf(false) }
    var scanning by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var drag by remember { mutableStateOf<Float?>(null) }
    val permission=rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()){granted->
        scanning=granted
        if(!granted)error="Разрешите доступ к камере или введите код вручную."
    }
    fun failure(e:Exception){
        if(e is CancellationException)throw e
        if(e is ApiFailure && e.status==404){ScreenLink.clear();status=null}
        error=if(e is ApiFailure)e.message.orEmpty() else "Нет связи с SocialNet TV. Проверьте сеть."
    }
    val key=ScreenLink.key
    val currentPause by rememberUpdatedState(pause)
    LaunchedEffect(key,busy,media?.url){
        if(key.isEmpty()||busy)return@LaunchedEffect
        while(isActive){
            try{
                val result=api.request("/tv/control",JSONObject().put("controller",key).put("action","status"))
                ensureActive()
                status=result
                ScreenLink.waitingFor?.let{(url,rev)->
                    if(result.optLong("applied")>=rev&&result.optString("state")=="playing"){
                        if(media?.url==url)currentPause()
                        ScreenLink.waitingFor=null
                    }
                }
            }catch(e:Exception){failure(e)}
            delay(1300)
        }
    }
    fun send(action:String,entire:Boolean=false,seek:Int=0){
        if(busy)return
        busy=true;error=""
        scope.launch {
            try{
                if(action=="link"){
                    val link=api.request("/tv/link",JSONObject().put("code",pin))
                    ensureActive()
                    ScreenLink.key=link.getString("controller")
                    status=link;pin="";scanning=false
                }else{
                    val req=JSONObject().put("action",action).put("controller",key)
                    if(action=="load"&&media!=null){
                        val list=if(entire)queue else listOf(media)
                        req.put("paths",JSONArray(list.map{URI(it.url).path})).put("index",if(entire)index else 0)
                            .put("position",position())
                    }else if(action=="seek")req.put("position",seek)
                    val result=api.request("/tv/control",req)
                    ensureActive()
                    if(action=="close"){ScreenLink.clear();status=null}
                    else{
                        status=result
                        if(action=="load"&&media!=null)ScreenLink.waitingFor=media.url to result.optLong("revision")
                    }
                }
            }catch(e:Exception){failure(e)}finally{busy=false}
        }
    }
    if(key.isBlank()){
        Text("Откройте "+URI(BuildConfig.SERVER_URL).host+"/tv на телевизоре. Для караоке и всей очереди подключитесь по коду.")
        if(scanning) ScanTV({pin=it;scanning=false},{scanning=false;error="Камера недоступна. Введите код вручную."})
        OutlinedTextField(pin,{pin=it.filter{c->c in '0'..'9'}.take(6)},singleLine=true,
            keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Number),label={Text("Код из 6 цифр")},modifier=Modifier.fillMaxWidth())
        Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
            Button({send("link")},enabled=!busy&&pin.length==6){Text("Подключить")}
            TextButton({
                if(scanning)scanning=false
                else if(context.checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED)scanning=true
                else permission.launch(Manifest.permission.CAMERA)
            }){Text(if(scanning)"Закрыть камеру" else "Сканировать QR")}
        }
    }else{
        val s=status
        if(s==null)LinearProgressIndicator()
        else if(!s.optBoolean("confirmed")){
            Text("Сверьте цифры и подтвердите подключение на ТВ")
            Text(s.optString("challenge"),style=MaterialTheme.typography.headlineLarge)
        }else{
            val count=s.optInt("count")
            val ready=!busy&&s.optLong("applied")==s.optLong("revision")
            Text("SocialNet TV подключён",style=MaterialTheme.typography.titleMedium)
            if(count>0){
                val i=s.optInt("index")
                val duration=s.optInt("duration")
                val playing=s.optString("state")=="playing"
                Text("${i+1} из $count · "+s.optString("title"))
                if(duration>0){
                    val v=drag?:s.optInt("position").toFloat()
                    Text(playerTime(v.toInt())+" / "+playerTime(duration))
                    Slider(value=v.coerceIn(0f,duration.toFloat()),onValueChange={drag=it},enabled=ready,
                        valueRange=0f..duration.toFloat(),onValueChangeFinished={drag?.let{send("seek",seek=it.toInt())};drag=null})
                }
                Row{
                    TextButton({send("previous")},enabled=ready&&i>0){Text("Назад")}
                    Button({send(if(playing)"pause" else "play")},enabled=ready){Text(if(playing)"Пауза" else "Играть")}
                    TextButton({send("next")},enabled=ready&&i+1<count){Text("Далее")}
                }
                when(s.optString("state")){
                    "blocked"->Text("Нажмите ОК на пульте телевизора.")
                    "error"->Text("Файл недоступен или не поддерживается.")
                }
            }
            if(media!=null){
                Button({send("load")},enabled=ready){Text("Передать на ТВ")}
                if(queue.size>1)OutlinedButton({send("load",true)},enabled=ready&&queue.size<=2000){Text("Вся очередь · "+queue.size)}
            }else Text("Выберите открытый трек или видео в плеере.")
        }
        TextButton({send("close")},enabled=!busy){Text("Отключить телевизор")}
    }
    if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
}
