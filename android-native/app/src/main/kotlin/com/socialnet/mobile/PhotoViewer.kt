package com.socialnet.mobile

import android.graphics.BitmapFactory
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.*
import org.json.JSONObject

@Composable fun PhotoViewer(api:SocialnetApi,photos:List<JSONObject>,initial:Int,onClose:()->Unit){
 if(photos.isEmpty())return
 val pager=rememberPagerState(initialPage=initial.coerceIn(0,photos.lastIndex),pageCount={photos.size})
 val scope=rememberCoroutineScope();var zoomed by remember{mutableStateOf(false)}
 Dialog(onDismissRequest=onClose,properties=DialogProperties(usePlatformDefaultWidth=false)){
 MaterialTheme(colorScheme=darkColorScheme()){
 Surface(Modifier.fillMaxSize(),color=Color.Black,contentColor=Color.White){
 Column(Modifier.fillMaxSize().systemBarsPadding()){
 Row(Modifier.fillMaxWidth().heightIn(min=56.dp).padding(horizontal=8.dp),verticalAlignment=Alignment.CenterVertically){
 IconButton(onClick=onClose){Icon(Icons.Outlined.Close,"Закрыть фото")}
 Text("${pager.currentPage+1} из ${photos.size}",Modifier.weight(1f),style=MaterialTheme.typography.titleMedium)
 IconButton(enabled=pager.currentPage>0,onClick={scope.launch{pager.animateScrollToPage(pager.currentPage-1)}}){Icon(Icons.Outlined.ChevronLeft,"Предыдущее фото")}
 IconButton(enabled=pager.currentPage<photos.lastIndex,onClick={scope.launch{pager.animateScrollToPage(pager.currentPage+1)}}){Icon(Icons.Outlined.ChevronRight,"Следующее фото")}
 }
 HorizontalPager(state=pager,userScrollEnabled=!zoomed,modifier=Modifier.weight(1f).fillMaxWidth(),key={photos[it].optString("id",it.toString())}){page->
 val photo=photos[page];var bitmap by remember(photo){mutableStateOf<android.graphics.Bitmap?>(null)};var error by remember(photo){mutableStateOf("")};var revision by remember{mutableIntStateOf(0)}
 var scale by remember{mutableFloatStateOf(1f)};var offset by remember{mutableStateOf(Offset.Zero)}
 LaunchedEffect(pager.currentPage){scale=1f;offset=Offset.Zero;zoomed=false}
 LaunchedEffect(photo,revision){error="";try{val bytes=api.download(api.mediaPath(photo.optString("url")));bitmap=withContext(Dispatchers.Default){val bounds=BitmapFactory.Options().apply{inJustDecodeBounds=true};BitmapFactory.decodeByteArray(bytes,0,bytes.size,bounds);var sample=1;while(maxOf(bounds.outWidth,bounds.outHeight)/sample>2560)sample*=2;BitmapFactory.decodeByteArray(bytes,0,bytes.size,BitmapFactory.Options().apply{inSampleSize=sample})?:error("Не удалось прочитать фотографию")}}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message?:"Фото недоступно"}}
 BoxWithConstraints(Modifier.fillMaxSize().clipToBounds().graphicsLayer {
     val distance=(pager.currentPage-page+pager.currentPageOffsetFraction).coerceIn(-1f,1f)
     rotationY=distance*16f
     cameraDistance=18f*density
     scaleX=1f-kotlin.math.abs(distance)*.08f
     scaleY=scaleX
     alpha=1f-kotlin.math.abs(distance)*.25f
 },contentAlignment=Alignment.Center){
 val width=constraints.maxWidth.toFloat();val height=constraints.maxHeight.toFloat()
 val transform=rememberTransformableState{change,pan,_->scale=(scale*change).coerceIn(1f,5f);val x=width*(scale-1)/2;val y=height*(scale-1)/2;offset=Offset((offset.x+pan.x).coerceIn(-x,x),(offset.y+pan.y).coerceIn(-y,y));zoomed=scale>1.01f}
 bitmap?.let{b->Image(b.asImageBitmap(),"Фотография ${page+1}",contentScale=ContentScale.Fit,modifier=Modifier.fillMaxSize().transformable(state=transform,canPan={scale>1.01f}).pointerInput(page){detectTapGestures(onDoubleTap={scale=if(scale>1f)1f else 2.5f;offset=Offset.Zero;zoomed=scale>1f})}.graphicsLayer{scaleX=scale;scaleY=scale;translationX=offset.x;translationY=offset.y})}
 if(bitmap==null&&error.isBlank())CircularProgressIndicator(color=Color.White)
 if(error.isNotBlank())Column(horizontalAlignment=Alignment.CenterHorizontally){Text(error,Modifier.padding(16.dp));TextButton(onClick={revision++}){Text("Повторить")}}
 }
 }
 val description=photos[pager.currentPage].optString("description").takeUnless{it=="null"}.orEmpty()
 if(description.isNotBlank())Text(description,Modifier.fillMaxWidth().heightIn(max=140.dp).verticalScroll(rememberScrollState()).padding(16.dp),style=MaterialTheme.typography.bodyMedium)
 Text(if(zoomed)"Двойное касание — исходный размер" else "Листайте фото · Двойное касание — увеличить",Modifier.padding(horizontal=16.dp,vertical=12.dp),color=Color(0xFFAAAAAA),style=MaterialTheme.typography.labelSmall)
 }
 }
 }
 }
}
