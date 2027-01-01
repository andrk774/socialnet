package com.socialnet.mobile

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.*
import org.json.JSONObject

@Composable fun PhotoViewer(api:SocialnetApi,photos:List<JSONObject>,initial:Int,editLocation:((JSONObject)->Unit)?=null,onClose:()->Unit){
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
 if(editLocation!=null) {
  val activePhoto=photos.getOrNull(pager.currentPage)
  var edit by remember(activePhoto){mutableStateOf(false)}
  TextButton({edit=true},enabled=activePhoto!=null){Text("Место")}
  if(edit && activePhoto!=null)AtlasEditLocation(api,activePhoto,true,{edit=false},editLocation)
 }
 IconButton(enabled=pager.currentPage>0,onClick={scope.launch{pager.animateScrollToPage(pager.currentPage-1)}}){Icon(Icons.Outlined.ChevronLeft,"Предыдущее фото")}
 IconButton(enabled=pager.currentPage<photos.lastIndex,onClick={scope.launch{pager.animateScrollToPage(pager.currentPage+1)}}){Icon(Icons.Outlined.ChevronRight,"Следующее фото")}
 }
 HorizontalPager(state=pager,userScrollEnabled=!zoomed,modifier=Modifier.weight(1f).fillMaxWidth(),key={photos[it].optString("id",it.toString())}){page->
 val photo=photos[page]
 var original by remember(photo){ mutableStateOf<ByteArray?>(null) }
 var error by remember(photo){ mutableStateOf("") }
 var revision by remember(photo){ mutableIntStateOf(0) }
 val active = pager.currentPage == page
 val required = active || pager.settledPage == page
 LaunchedEffect(photo, revision, required) {
     if (!required) {
         original = null
         return@LaunchedEffect
     }
     if (active) zoomed = false
     error = ""
     try {
         original = api.download(api.mediaPath(photo.optString("url")))
     } catch (e: CancellationException) {
         throw e
     } catch (e: Exception) {
         error = e.message ?: "Фото недоступно"
     }
 }
 Box(Modifier.fillMaxSize().clipToBounds().graphicsLayer {
     val distance=(pager.currentPage-page+pager.currentPageOffsetFraction).coerceIn(-1f,1f)
     rotationY=distance*16f
     cameraDistance=18f*density
     scaleX=1f-kotlin.math.abs(distance)*.08f
     scaleY=scaleX
     alpha=1f-kotlin.math.abs(distance)*.25f
 },contentAlignment=Alignment.Center){
 original?.let { bytes ->
     TiledPhoto(bytes, "Фотография ${page+1}", active, onZoom = { zoomed = it }) {
         original = null
         if (active) zoomed = false
         error = "Не удалось прочитать фотографию"
     }
 }
 if(original==null&&error.isBlank())CircularProgressIndicator(color=Color.White)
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
