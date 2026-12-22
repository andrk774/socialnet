package com.socialnet.mobile

import android.content.Context
import android.graphics.*
import android.net.Uri
import android.view.MotionEvent
import android.view.View
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color as UiColor
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.exifinterface.media.ExifInterface
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.face.*
import kotlinx.coroutines.*
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

internal data class StoryEffect(val mask:String="none",val x:Float=.5f,val y:Float=.35f,val size:Float=.55f,val angle:Float=0f,val frame:Boolean=false,val sticker:String="",val auto:Boolean=true,
    val emoji:String="",val placement:String="cheeks"){
 val hasFaceLayer get()=mask!="none"||emoji.isNotEmpty()
}
// Both the preview and exported JPEG use this renderer.
internal fun drawStoryEffects(c:Canvas,w:Float,h:Float,e:StoryEffect,faces:List<StoryFace>){
 val p=Paint(Paint.ANTI_ALIAS_FLAG)
 if(e.frame){p.color=Color.WHITE;p.style=Paint.Style.STROKE;p.strokeWidth=w*.035f;c.drawRoundRect(w*.035f,h*.025f,w*.965f,h*.975f,w*.04f,w*.04f,p);p.style=Paint.Style.FILL}
 if(e.sticker.isNotEmpty()){p.textSize=w*.17f;p.textAlign=Paint.Align.CENTER;c.drawText(e.sticker,w*.82f,h*.88f,p)}
 if(!e.hasFaceLayer)return
 val anchors=if(e.auto)faces else listOf(StoryFace(e.x,e.y,e.size,e.angle))
 anchors.forEach{f->
  c.save();c.translate(f.x*w,f.y*h);c.rotate(f.tilt);val size=f.width*w;c.scale(size,size)
  p.style=Paint.Style.FILL;p.strokeWidth=.035f;p.strokeJoin=Paint.Join.ROUND;p.strokeCap=Paint.Cap.ROUND
  when(e.mask){
   "glasses"->{p.color=Color.rgb(20,25,35);c.drawRoundRect(-.52f,-.14f,-.06f,.15f,.08f,.08f,p);c.drawRoundRect(.06f,-.14f,.52f,.15f,.08f,.08f,p);p.color=Color.rgb(255,207,77);p.style=Paint.Style.STROKE;c.drawRoundRect(-.52f,-.14f,-.06f,.15f,.08f,.08f,p);c.drawRoundRect(.06f,-.14f,.52f,.15f,.08f,.08f,p);c.drawLine(-.06f,-.03f,.06f,-.03f,p);p.style=Paint.Style.FILL}
   "cat"->{for(side in listOf(-1f,1f)){c.save();c.scale(side,1f);p.color=Color.rgb(60,40,70);val path=Path().apply{moveTo(.12f,-.32f);lineTo(.26f,-.86f);lineTo(.56f,-.30f);close()};c.drawPath(path,p);p.color=Color.rgb(244,154,187);val inner=Path().apply{moveTo(.24f,-.36f);lineTo(.29f,-.66f);lineTo(.44f,-.35f);close()};c.drawPath(inner,p);c.restore()}}
   "crown"->{p.color=Color.rgb(255,204,65);val path=Path().apply{moveTo(-.52f,-.68f);lineTo(-.28f,-.46f);lineTo(0f,-.86f);lineTo(.28f,-.46f);lineTo(.52f,-.68f);lineTo(.39f,-.22f);lineTo(-.39f,-.22f);close()};c.drawPath(path,p);p.color=Color.rgb(224,71,120);for(x in listOf(-.23f,0f,.23f))c.drawCircle(x,-.34f,.04f,p)}
   "hearts"->{p.color=Color.rgb(242,70,130);for(x in listOf(-.36f,0f,.36f)){c.save();c.translate(x,-.58f);c.scale(.24f,.24f);val path=Path().apply{moveTo(0f,.4f);cubicTo(-1f,-.2f,-.5f,-.85f,0f,-.4f);cubicTo(.5f,-.85f,1f,-.2f,0f,.4f)};c.drawPath(path,p);c.restore()}}
   "none" -> Unit
   else -> drawFaceMask(c,p,e.mask,f)
  }
  if(e.emoji.isNotEmpty()){
   p.style=Paint.Style.FILL;p.color=Color.WHITE;p.textAlign=Paint.Align.CENTER
   // Draw at a normal font size even for a very small preview.
   p.textSize=128f
   fun stamp(x:Float,y:Float,diameter:Float){
    c.save();c.translate(x,y)
    val scale=diameter/maxOf(1f,p.measureText(e.emoji))
    c.scale(scale,scale);c.drawText(e.emoji,0f,-(p.ascent()+p.descent())/2f,p);c.restore()
   }
   when(e.placement){
    "face"->stamp(0f,.13f,1.24f)
    "top"->stamp(0f,-.56f,.52f)
    "eyes"->{stamp(-f.eyeGap/2f,0f,.30f);stamp(f.eyeGap/2f,0f,.30f)}
    else->{stamp(-.30f,.165f,.20f);stamp(.30f,.165f,.20f)}
   }
  }
  c.restore()
 }
}
internal class StoryEffectView(context:Context):View(context){
 var photo:Bitmap?=null;var effect=StoryEffect();var faces:List<StoryFace> = emptyList();var onMove:((Float,Float)->Unit)?=null
 private fun rect():RectF{val b=photo?:return RectF(0f,0f,width.toFloat(),height.toFloat());val ratio=minOf(width.toFloat()/b.width,height.toFloat()/b.height);val w=b.width*ratio;val h=b.height*ratio;return RectF((width-w)/2,(height-h)/2,(width+w)/2,(height+h)/2)}
 override fun onDraw(c:Canvas){super.onDraw(c);val r=rect();photo?.let{c.drawBitmap(it,null,r,Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG))};c.save();c.translate(r.left,r.top);c.clipRect(0f,0f,r.width(),r.height());drawStoryEffects(c,r.width(),r.height(),effect,faces);c.restore()}
 override fun onTouchEvent(event:MotionEvent):Boolean{if(photo==null||effect.auto||!effect.hasFaceLayer)return false;val r=rect();if(event.action==MotionEvent.ACTION_DOWN||event.action==MotionEvent.ACTION_MOVE){parent.requestDisallowInterceptTouchEvent(true);onMove?.invoke(((event.x-r.left)/r.width()).coerceIn(0f,1f),((event.y-r.top)/r.height()).coerceIn(0f,1f));return true};if(event.action==MotionEvent.ACTION_UP){performClick();return true};return true}
 override fun performClick():Boolean{super.performClick();return true}
}
internal suspend fun detectStoryFaces(detector:FaceDetector,b:Bitmap):List<StoryFace> = suspendCancellableCoroutine{cont->
 val w=b.width
 val h=b.height
 detector.process(InputImage.fromBitmap(b,0)).addOnSuccessListener { faces ->
  if(cont.isActive) cont.resume(faces.map { face ->
   fun point(type:Int)=face.getLandmark(type)?.position?.let { CameraPoint(it.x,it.y) }
   val box=face.boundingBox
   maskAnchor(w,h,box.width().toFloat(),CameraPoint(box.exactCenterX(),box.top+box.height()*.4f),
     -face.headEulerAngleZ,point(FaceLandmark.LEFT_EYE),point(FaceLandmark.RIGHT_EYE),point(FaceLandmark.NOSE_BASE)).copy(trackId=face.trackingId)
  })
 }.addOnFailureListener{if(cont.isActive)cont.resumeWithException(it)}
}
internal fun readStoryPhoto(context:Context,uri:Uri):Bitmap{
 val bytes=context.contentResolver.openInputStream(uri)?.use{input->val bytes=input.readBytesLimited(20*1024*1024);bytes}?:error("Не удалось открыть фото")
 val options=BitmapFactory.Options().apply{inJustDecodeBounds=true};BitmapFactory.decodeByteArray(bytes,0,bytes.size,options);require(options.outWidth>0&&options.outHeight>0){"Формат фотографии не поддерживается"}
 var sample=1;while(maxOf(options.outWidth,options.outHeight)/sample>1800)sample*=2
 val b=BitmapFactory.decodeByteArray(bytes,0,bytes.size,BitmapFactory.Options().apply{inSampleSize=sample})?:error("Не удалось прочитать фото")
 val orientation=ExifInterface(bytes.inputStream()).getAttributeInt(ExifInterface.TAG_ORIENTATION,ExifInterface.ORIENTATION_NORMAL)
 val m=Matrix();when(orientation){2->m.setScale(-1f,1f);3->m.setRotate(180f);4->m.setScale(1f,-1f);5->{m.setRotate(90f);m.postScale(-1f,1f)};6->m.setRotate(90f);7->{m.setRotate(-90f);m.postScale(-1f,1f)};8->m.setRotate(-90f)}
 return if(m.isIdentity)b else Bitmap.createBitmap(b,0,0,b.width,b.height,m,true).also{if(it!==b)b.recycle()}
}
private fun java.io.InputStream.readBytesLimited(limit:Int):ByteArray{val out=java.io.ByteArrayOutputStream();val buffer=ByteArray(8192);while(true){val n=read(buffer);if(n<0)break;require(out.size()+n<=limit){"Выберите фото до 20 МБ"};out.write(buffer,0,n)};return out.toByteArray()}


@Composable internal fun StoryEffectsEditor(initial:Uri?,camera:Boolean,onClose:()->Unit,onReady:(Uri)->Unit,onVideo:(java.io.File)->Unit) {
 if(camera) StoryCamera(onClose,onReady,onVideo)
 else PhotoEditor(initial,null,StoryEffect(),onClose,onReady)
}

@Composable internal fun PhotoEditor(initial:Uri?,captured:Bitmap?,decor:StoryEffect,onClose:()->Unit,onReady:(Uri)->Unit){
 val context=LocalContext.current
 val scope=rememberCoroutineScope()
 var photo by remember{mutableStateOf(captured)}
 var faces by remember{mutableStateOf<List<StoryFace>>(emptyList())}
 val settings=remember{mutableStateOf(decor)}
 var effect by settings
 var error by remember{mutableStateOf("")}
 var busy by remember{mutableStateOf(true)}
 val detector=remember{FaceDetection.getClient(FaceDetectorOptions.Builder().setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_ALL).build())}
 DisposableEffect(Unit){onDispose{detector.close()}}
 LaunchedEffect(initial,captured){
  try{
   val frame=captured?:withContext(Dispatchers.IO){readStoryPhoto(context,requireNotNull(initial))}
   photo=frame
   faces=detectStoryFaces(detector,frame)
   if(faces.isEmpty())effect=effect.copy(auto=false)
  }catch(e:CancellationException){throw e}
  catch(e:Exception){
   if(photo!=null){ effect=effect.copy(auto=false);error="Не удалось найти лицо. Перетащите маску на снимке." }
   else error=e.message?:"Не удалось открыть фото"
  }
  finally{busy=false}
 }
 Dialog(onDismissRequest={if(!busy)onClose()},properties=DialogProperties(usePlatformDefaultWidth=false)){
  MaterialTheme(colorScheme=darkColorScheme(primary=UiColor(0xFF86BDFF))){
   Surface(Modifier.fillMaxSize(),color=UiColor(0xFF0C111B),contentColor=UiColor.White){
    Column(Modifier.fillMaxSize().systemBarsPadding()){
     Row(Modifier.fillMaxWidth().padding(horizontal=8.dp),verticalAlignment=Alignment.CenterVertically){
      IconButton(onClick=onClose,enabled=!busy){Icon(Icons.Default.Close,"Закрыть редактор")}
      Text("Ваш снимок",Modifier.weight(1f),style=MaterialTheme.typography.titleLarge)
      if(captured!=null)TextButton(onClick=onClose,enabled=!busy){Text("Переснять")}
     }
     if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error,modifier=Modifier.padding(horizontal=16.dp))
     if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
     Box(Modifier.weight(1f).fillMaxWidth().padding(horizontal=8.dp).clip(RoundedCornerShape(24.dp)).background(UiColor.Black)){
      AndroidView(factory={StoryEffectView(it)},update={v->
       v.photo=photo;v.effect=effect;v.faces=faces
       v.onMove={x,y->effect=effect.copy(x=x,y=y)};v.invalidate()
      },modifier=Modifier.fillMaxSize())
     }
     CameraDecorations(settings,faces,false,busy)
     Button(onClick={scope.launch{
      busy=true;error=""
      try{
   val b=photo!!;val currentEffect=effect;val currentFaces=faces
   val file=withContext(Dispatchers.IO){val rendered=b.copy(Bitmap.Config.ARGB_8888,true);drawStoryEffects(Canvas(rendered),rendered.width.toFloat(),rendered.height.toFloat(),currentEffect,currentFaces);val dir=java.io.File(context.cacheDir,"story-effects").apply{mkdirs()};dir.listFiles()?.filter{System.currentTimeMillis()-it.lastModified()>86400000}?.forEach{it.delete()};val f=java.io.File.createTempFile("story-",".jpg",dir);try{f.outputStream().use{check(rendered.compress(Bitmap.CompressFormat.JPEG,92,it))};f}finally{rendered.recycle()}}
   onReady(Uri.fromFile(file))

      }catch(e:CancellationException){throw e}
      catch(e:Exception){error=e.message?:"Не удалось подготовить снимок"}
      finally{busy=false}
     }},enabled=!busy&&photo!=null,shape=RoundedCornerShape(18.dp),
      modifier=Modifier.padding(12.dp).fillMaxWidth().heightIn(min=52.dp)){
      Icon(Icons.Default.Check,null);Spacer(Modifier.width(8.dp));Text("Использовать фото")
     }
    }
   }
  }
 }
}

@Composable internal fun CameraDecorations(settings:MutableState<StoryEffect>,faces:List<StoryFace>,live:Boolean,busy:Boolean){
 var effect by settings
 var toolsTab by remember{mutableStateOf("masks")}
 var group by remember { mutableStateOf("Все") }
 val visible = remember(group) {
  val ids = maskGroups[group]
  if (ids == null) effectNames else effectNames.filter { it.first == "none" || it.first in ids }
 }
 Column(Modifier.heightIn(max=if(toolsTab=="masks")248.dp else 210.dp).background(UiColor(0xFF111A28)).padding(horizontal=12.dp,vertical=8.dp)){
 Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(6.dp)){
 (listOf("masks" to "Маски","emoji" to "Эмодзи","design" to "Оформление")+if(!live)listOf("position" to "Положение")else emptyList()).forEach{(id,label)->
 TextButton(onClick={toolsTab=id},enabled=!busy,shape=RoundedCornerShape(14.dp),colors=ButtonDefaults.textButtonColors(containerColor=if(toolsTab==id)UiColor(0xFF263D59)else UiColor.Transparent,contentColor=if(toolsTab==id)UiColor(0xFFABD1FF)else UiColor(0xFF9CAAC0))){Text(label,style=MaterialTheme.typography.labelLarge)}
 }}
 Column(Modifier.verticalScroll(rememberScrollState()).padding(top=10.dp)){
 when(toolsTab){
 "masks"->{
  Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(6.dp)){
   for(name in listOf("Все")+maskGroups.keys){
    FilterChip(selected=group==name,onClick={group=name},enabled=!busy,label={Text(name)})
   }
  }
  key(group) {
   LazyRow(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp)){
    items(visible,key={it.first}){(id,label)->
  EffectTile(label,effect.mask==id,!busy,{effect=effect.copy(mask=id)}){
   androidx.compose.foundation.Canvas(Modifier.size(56.dp)){
    drawCircle(UiColor(0xFF36465D))
    drawIntoCanvas{canvas->val c=canvas.nativeCanvas;val p=Paint(Paint.ANTI_ALIAS_FLAG);val w=size.width;val h=size.height
     p.color=Color.rgb(249,204,160);c.drawCircle(w*.5f,h*.57f,w*.27f,p)
     p.color=Color.rgb(47,52,63);c.drawCircle(w*.4f,h*.54f,w*.023f,p);c.drawCircle(w*.6f,h*.54f,w*.023f,p)
     p.style=Paint.Style.STROKE;p.strokeWidth=w*.025f;c.drawArc(w*.4f,h*.59f,w*.6f,h*.72f,10f,160f,false,p)
     drawStoryEffects(c,w,h,StoryEffect(mask=id),listOf(StoryFace(.5f,.54f,.55f,0f)))
    }
   }
  }
  }}}
 if(effect.mask!="none")Text(when{
  !effect.auto -> "Перетащите маску на лицо. Размер и поворот — в «Положении»."
  faces.isNotEmpty() -> "На лице · "+effectNames.firstOrNull{it.first==effect.mask}?.second.orEmpty()
  live -> "Посмотрите в камеру — маска появится на лице"
  else -> "Лицо не найдено. Выберите ручное положение"
 },Modifier.padding(top=8.dp),style=MaterialTheme.typography.bodySmall,color=UiColor(0xFFB3BED0))
 }
 "emoji"->{
  Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(6.dp)){
   for((key,title) in listOf("cheeks" to "Щёки","eyes" to "Глаза","top" to "Над головой","face" to "Всё лицо")){
    FilterChip(selected=effect.placement==key,onClick={effect=effect.copy(placement=key)},label={Text(title)},enabled=!busy)
   }
  }
  Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(6.dp)){
   for(icon in listOf("")+faceEmoji){
    Surface(onClick={effect=effect.copy(emoji=icon)},enabled=!busy,shape=RoundedCornerShape(16.dp),
     color=if(effect.emoji==icon)UiColor(0xFF3260A2)else UiColor(0xFF202D40),
     modifier=Modifier.size(52.dp).semantics{selected=effect.emoji==icon}){
     Box(contentAlignment=Alignment.Center){
      if(icon.isEmpty())Icon(Icons.Default.Block,"Убрать эмодзи",tint=UiColor.White)
      else Text(icon,style=MaterialTheme.typography.headlineSmall)
     }
    }
   }
  }
  if(effect.emoji.isNotEmpty()) Text(when{
   !effect.auto->"Перетащите эмодзи по снимку"
   faces.isEmpty()->"Посмотрите в камеру, чтобы появился эмодзи"
   else->"На лице · "+effect.emoji
  },color=UiColor(0xFFB3BED0),style=MaterialTheme.typography.bodySmall)
 }
 "design"->Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(10.dp)){
 EffectTile("Рамка",effect.frame,!busy,{effect=effect.copy(frame=!effect.frame)}){Icon(Icons.Default.CropSquare,null,Modifier.size(32.dp),tint=UiColor.White)}
 listOf("" to "Без стикера","❤️" to "Любовь","⭐" to "Звезда","✨" to "Искры").forEach{(id,label)->EffectTile(label,effect.sticker==id,!busy,{effect=effect.copy(sticker=id)}){if(id.isEmpty())Icon(Icons.Default.Block,null,tint=UiColor(0xFF9CAAC0))else Text(id,style=MaterialTheme.typography.headlineMedium)}}
 }
 "position"->{if(!effect.hasFaceLayer)Text("Сначала выберите маску или эмодзи",Modifier.padding(16.dp),color=UiColor(0xFFB3BED0))else{
 Row(verticalAlignment=Alignment.CenterVertically){Text("Привязать к лицу",Modifier.weight(1f));Switch(effect.auto,{
  val face=faces.maxByOrNull{it.width}
  effect=if(!it && face!=null) effect.copy(auto=false,x=face.x.coerceIn(0f,1f),y=face.y.coerceIn(0f,1f),
    size=face.width.coerceIn(.15f,1.2f),angle=face.tilt) else effect.copy(auto=it)
 },enabled=!busy&&faces.isNotEmpty())}
 if(!effect.auto){Text("Перетаскивайте эффект по снимку",style=MaterialTheme.typography.bodySmall,color=UiColor(0xFF9CAAC0));Text("Размер",Modifier.padding(top=8.dp),style=MaterialTheme.typography.labelLarge);Slider(effect.size,{effect=effect.copy(size=it)},enabled=!busy,valueRange=.15f..1.2f);Text("Поворот",style=MaterialTheme.typography.labelLarge);Slider(effect.angle,{effect=effect.copy(angle=it)},enabled=!busy,valueRange=-180f..180f)}
 }}
 }
 }
 }
}

@Composable private fun EffectTile(label:String,active:Boolean,enabled:Boolean,onClick:()->Unit,content:@Composable ()->Unit){
 Column(Modifier.width(82.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(6.dp)){
 Surface(onClick=onClick,enabled=enabled,shape=RoundedCornerShape(22.dp),color=if(active)UiColor(0xFF284C77)else UiColor(0xFF202D40),contentColor=UiColor.White,border=BorderStroke(if(active)2.dp else 1.dp,if(active)UiColor(0xFF83BDFF)else UiColor(0xFF344359)),modifier=Modifier.size(66.dp).semantics{selected=active;contentDescription=label}){Box(contentAlignment=Alignment.Center){content()}}
 Text(label,style=MaterialTheme.typography.labelSmall,color=if(active)UiColor(0xFFABD1FF)else UiColor(0xFFB3BED0),maxLines=2)
 }
}
