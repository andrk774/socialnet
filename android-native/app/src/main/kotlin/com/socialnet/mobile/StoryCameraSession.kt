package com.socialnet.mobile

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.view.Window
import androidx.camera.core.*
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.*
import androidx.camera.view.PreviewView
import androidx.compose.runtime.*
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.face.*
import com.google.mlkit.vision.segmentation.Segmentation
import com.google.mlkit.vision.segmentation.selfie.SelfieSegmenterOptions
import kotlinx.coroutines.*
import java.io.File
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlin.math.*

internal enum class CameraLight(val label:String) {
    OFF("Вспышка выключена"), AUTO("Автовспышка"), ON("Вспышка включена"), SCREEN("Подсветка экраном")
}

internal data class CameraFrame(val faces:List<StoryFace>,val bitmap:Bitmap?,val subject:Boolean)

internal class CameraProcessor {
    private val detector=FaceDetection.getClient(FaceDetectorOptions.Builder()
        .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_FAST)
        .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_ALL).enableTracking().build())
    private val model=lazy {
        Segmentation.getClient(SelfieSegmenterOptions.Builder()
            .setDetectorMode(SelfieSegmenterOptions.SINGLE_IMAGE_MODE).enableRawSizeMask().build())
    }
    fun close(){
        detector.close()
        if(model.isInitialized())model.value.close()
    }

    private suspend fun person(bitmap:Bitmap):PersonMap? = suspendCancellableCoroutine { continuation ->
        model.value.process(InputImage.fromBitmap(bitmap,0)).addOnSuccessListener { mask ->
            if(continuation.isActive){
                val values=FloatArray(mask.width*mask.height)
                mask.buffer.rewind()
                mask.buffer.asFloatBuffer().get(values)
                continuation.resume(PersonMap(mask.width,mask.height,values))
            }
        }.addOnFailureListener { if(continuation.isActive)continuation.resume(null) }
    }

    suspend fun process(bitmap:Bitmap,tuning:PhotoTuning,final:Boolean):CameraFrame {
        val faces=try{detectStoryFaces(detector,bitmap)}
            catch(e:CancellationException){throw e}catch(_:Exception){emptyList()}
        if(!tuning.processed)return CameraFrame(faces,if(final)bitmap else null,false)
        val mask=if(tuning.needsPerson && tuning.blur>0)person(bitmap) else null
        val image=withContext(Dispatchers.Default) {
            val w=bitmap.width
            val h=bitmap.height
            val pixels=IntArray(w*h)
            bitmap.getPixels(pixels,0,w,0,0,w,h)
            PhotoProcessor.apply(pixels,w,h,tuning,faces,mask)
            Bitmap.createBitmap(pixels,w,h,Bitmap.Config.ARGB_8888)
        }
        return CameraFrame(faces,image,mask?.hasSubject==true)
    }
}

// Only unbind use cases owned by this screen. Calls and video messages use the same provider.
internal class StoryCameraSession(private val context:Context, val view:PreviewView, val video:Boolean) {
    private val executor=ContextCompat.getMainExecutor(context)
    private var provider:ProcessCameraProvider?=null
    private var camera:Camera?=null
    private var useCases=emptyArray<UseCase>()
    private var capture:ImageCapture?=null
    private var recorder:Recorder?=null
    private var recording:Recording?=null
    private var disposed=false
    private var front=true
    var ready by mutableStateOf(false)
        private set
    var canFlip by mutableStateOf(false)
        private set
    var lights by mutableStateOf(listOf(CameraLight.OFF))
        private set
    var light by mutableStateOf(CameraLight.OFF)
        private set
    var zoom by mutableFloatStateOf(1f)
        private set
    var minZoom by mutableFloatStateOf(1f)
        private set
    var maxZoom by mutableFloatStateOf(1f)
        private set
    var error by mutableStateOf("")
    var filming by mutableStateOf(false)
        private set
    var stopping by mutableStateOf(false)
        private set
    var seconds by mutableIntStateOf(0)
        private set

    fun bind(owner:LifecycleOwner,wantFront:Boolean,window:Window?) {
        val future=ProcessCameraProvider.getInstance(context)
        future.addListener({
            if(disposed)return@addListener
            try {
                val cameras=future.get()
                provider=cameras
                val hasFront=cameras.hasCamera(CameraSelector.DEFAULT_FRONT_CAMERA)
                val hasBack=cameras.hasCamera(CameraSelector.DEFAULT_BACK_CAMERA)
                canFlip=hasFront && hasBack
                front=hasFront && (wantFront || !hasBack)
                val lens=if(front)CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
                val preview=Preview.Builder().build().also{it.setSurfaceProvider(view.surfaceProvider)}
                val rotation=view.display.rotation
                val output:UseCase=if(video){
                    val rec=Recorder.Builder().setQualitySelector(QualitySelector.from(Quality.HD,
                        FallbackStrategy.lowerQualityOrHigherThan(Quality.HD))).build()
                    recorder=rec
                    VideoCapture.withOutput(rec).also{it.targetRotation=rotation}
                }else{
                    ImageCapture.Builder().setTargetRotation(rotation)
                        .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY).build().also{capture=it}
                }
                useCases=arrayOf(preview,output)
                val group=UseCaseGroup.Builder().addUseCase(preview).addUseCase(output)
                view.viewPort?.let{group.setViewPort(it)}
                val bound=cameras.bindToLifecycle(owner,lens,group.build())
                camera=bound
                val info=bound.cameraInfo
                info.zoomState.value?.let{minZoom=it.minZoomRatio;maxZoom=it.maxZoomRatio;zoom=it.zoomRatio}
                lights=when {
                    info.hasFlashUnit() && video -> listOf(CameraLight.OFF,CameraLight.ON)
                    info.hasFlashUnit() -> listOf(CameraLight.OFF,CameraLight.AUTO,CameraLight.ON)
                    front && !video && window!=null -> {
                        view.setScreenFlashWindow(window)
                        capture?.screenFlash=view.screenFlash
                        listOf(CameraLight.OFF,CameraLight.SCREEN)
                    }
                    else -> listOf(CameraLight.OFF)
                }
                ready=true
            } catch(_:Exception){error="Не удалось открыть камеру. Закройте другие приложения с камерой и повторите."}
        },executor)
    }
    fun changeZoom(value:Float) {
        val current=camera ?: return
        zoom=cameraZoom(value,1f,minZoom,maxZoom)
        current.cameraControl.setZoomRatio(zoom)
    }
    fun focus(point:CameraPoint) {
        val current=camera ?: return
        if(!ready || view.width==0 || view.height==0)return
        val tap=view.meteringPointFactory.createPoint(point.x*view.width,point.y*view.height)
        val action=FocusMeteringAction.Builder(tap,FocusMeteringAction.FLAG_AF or FocusMeteringAction.FLAG_AE)
            .setAutoCancelDuration(3,TimeUnit.SECONDS).build()
        if(current.cameraInfo.isFocusMeteringSupported(action))current.cameraControl.startFocusAndMetering(action)
    }
    fun night(enabled:Boolean){
        val bound=camera ?: return
        val state=bound.cameraInfo.exposureState
        if(state.isExposureCompensationSupported){
            val steps=if(enabled)(.65f/state.exposureCompensationStep.toFloat().coerceAtLeast(.01f)).roundToInt() else 0
            bound.cameraControl.setExposureCompensationIndex(state.exposureCompensationRange.clamp(steps))
        }
    }
    fun cycleLight(){
        val next=lights[(lights.indexOf(light)+1)%lights.size]
        if(video) {
            val pending=camera?.cameraControl?.enableTorch(next==CameraLight.ON) ?: return
            pending.addListener({
                if(!disposed && runCatching{pending.get()}.isFailure) {
                    light=CameraLight.OFF
                    error="Не удалось включить подсветку"
                }
            },executor)
        } else {
            capture?.flashMode=when(next){
                CameraLight.AUTO -> ImageCapture.FLASH_MODE_AUTO
                CameraLight.ON -> ImageCapture.FLASH_MODE_ON
                CameraLight.SCREEN -> ImageCapture.FLASH_MODE_SCREEN
                else -> ImageCapture.FLASH_MODE_OFF
            }
        }
        light=next
    }

    private fun tempFile(suffix:String):File {
        val dir=File(context.cacheDir,"story-camera").apply{mkdirs()}
        dir.listFiles()?.filter{System.currentTimeMillis()-it.lastModified()>86400000L}?.forEach{it.delete()}
        return File.createTempFile("shot-",suffix,dir)
    }

    suspend fun photo():Bitmap {
        val source=checkNotNull(capture)
        val target=tempFile(".jpg")
        try {
            suspendCancellableCoroutine<Unit>{c->
                val meta=ImageCapture.Metadata().apply{isReversedHorizontal=front}
                val opts=ImageCapture.OutputFileOptions.Builder(target).setMetadata(meta).build()
                source.takePicture(opts,executor,object:ImageCapture.OnImageSavedCallback{
                    override fun onImageSaved(result:ImageCapture.OutputFileResults){
                        if(c.isActive)c.resume(Unit) else target.delete()
                    }
                    override fun onError(e:ImageCaptureException){
                        if(c.isActive)c.resumeWithException(e) else target.delete()
                    }
                })
            }
            return withContext(Dispatchers.IO){readStoryPhoto(context,Uri.fromFile(target))}
        }finally{target.delete()}
    }

    @android.annotation.SuppressLint("MissingPermission")
    fun start(sound:Boolean,onVideo:(File)->Unit) {
        val source=recorder ?: return
        if(filming||disposed)return
        var target:File?=null
        try {
            val file=tempFile(".mp4")
            target=file
            val opts=FileOutputOptions.Builder(file).setDurationLimitMillis(60_000)
                .setFileSizeLimit(49L*1024*1024).build()
            val pending=source.prepareRecording(context,opts)
            if(sound){
                check(ContextCompat.checkSelfPermission(context,Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED)
                pending.withAudioEnabled()
            }
            seconds=0
            filming=true
            recording=pending.start(executor){event->
                if(event is VideoRecordEvent.Finalize){
                    recording=null
                    filming=false
                    stopping=false
                    val ok=!event.hasError() || event.error==VideoRecordEvent.Finalize.ERROR_DURATION_LIMIT_REACHED ||
                        event.error==VideoRecordEvent.Finalize.ERROR_FILE_SIZE_LIMIT_REACHED
                    val tooShort=event.recordingStats.recordedDurationNanos<1_000_000_000
                    if(disposed || !ok || tooShort || file.length()==0L){
                        file.delete()
                        if(!disposed)error=if(tooShort)"Снимите не меньше секунды видео" else "Не удалось сохранить видео"
                    }else onVideo(file)
                }else if(!disposed)seconds=(event.recordingStats.recordedDurationNanos/1_000_000_000L).toInt()
            }
        }catch(_:Exception){
            target?.delete()
            filming=false
            error="Не удалось начать запись. Проверьте разрешения камеры и микрофона."
        }
    }
    fun stop(){
        if(!filming || stopping)return
        stopping=true
        recording?.stop()
    }
    fun release(){
        disposed=true
        ready=false
        recording?.close()
        if(video && light==CameraLight.ON)camera?.cameraControl?.enableTorch(false)
        if(useCases.isNotEmpty())provider?.unbind(*useCases)
        camera=null
    }
}
