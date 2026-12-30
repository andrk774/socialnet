package com.socialnet.mobile

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.*
import org.json.JSONObject
import java.util.UUID

data class NativeSticker(val id:String,val title:String,val url:String,val source:String=url) {
 companion object { fun from(json:JSONObject)=NativeSticker(json.getString("id"),json.optString("title").ifBlank{"Мой стикер"},json.optString("thumb_url").ifBlank{json.optString("url")},json.optString("url").ifBlank{json.optString("thumb_url")}) }
}

/** Owned by MobileModel: requests survive rotation and are cancelled on logout. */
class NativeStickerState(private val scope:CoroutineScope,private val api:SocialnetApi) {
 var items by mutableStateOf<List<NativeSticker>>(emptyList());private set
 var busy by mutableStateOf(false);private set
 var error by mutableStateOf("");private set
 var aiEnabled by mutableStateOf<Boolean?>(null);private set
 var prompt by mutableStateOf("")
 var title by mutableStateOf("")
 var result by mutableStateOf<NativeSticker?>(null);private set
 var notice by mutableStateOf("");private set
 private var task:Job?=null
 private fun run(block:suspend ()->Unit){if(busy)return;busy=true;error="";notice="";task=scope.launch{try{block()}catch(e:CancellationException){throw e}catch(e:Exception){error=mobileOperationError(e)}finally{busy=false}}}
 private suspend fun list(){val rows=api.request("/stickers").optJSONArray("items");items=if(rows==null)emptyList()else(0 until rows.length()).map{NativeSticker.from(rows.getJSONObject(it))}}
 fun load()=run{list();aiEnabled=try{api.request("/ai/status").optBoolean("images")}catch(e:CancellationException){throw e}catch(_:Exception){null}}
 fun stamp(icon:String)=run{
  val bytes=withContext(Dispatchers.Default){stampPng(icon)}
  result=NativeSticker.from(api.upload("/media","stamp.png","image/png",bytes,purpose="sticker"))
  title=stampLabels.getValue(icon)
 }
 fun generate()=run{check(aiEnabled==true){"Генерация изображений недоступна"};val text=prompt.trim();require(text.length in 3..1000);result=NativeSticker.from(api.request("/ai/generate",JSONObject().put("kind","image").put("prompt",text)));if(title.isBlank())title="Стикер с ИИ"}
 fun upload(context:android.content.Context,uri:Uri)=run{
  val mime=context.contentResolver.getType(uri).orEmpty();require(mime in listOf("image/png","image/jpeg","image/gif")){"Выберите PNG, JPEG или GIF"}
  val bytes=withContext(Dispatchers.IO){context.contentResolver.openInputStream(uri)?.use{input->val out=java.io.ByteArrayOutputStream();val buffer=ByteArray(8192);while(true){val n=input.read(buffer);if(n<0)break;require(out.size()+n<=10*1024*1024){"Картинка должна быть не больше 10 МБ"};out.write(buffer,0,n)};out.toByteArray()}?:error("Не удалось прочитать картинку")}
  result=NativeSticker.from(api.upload("/media","sticker."+when(mime){"image/png"->"png";"image/gif"->"gif";else->"jpg"},mime,bytes,purpose="sticker"));if(title.isBlank())title="Мой стикер"
 }
 fun save()=run{val photo=result?:return@run;val name=title.trim();require(name.length in 1..64);api.request("/stickers",JSONObject().put("id",photo.id).put("title",name));result=null;title="";list();notice="Стикер добавлен. Выберите его и нажмите «Отправить» в чате."}
 fun clear(){task?.cancel();items=emptyList();result=null;prompt="";title="";error="";notice="";aiEnabled=null}
}

@Composable fun NativeStickers(state:NativeStickerState,api:SocialnetApi,onSelect:(NativeSticker)->Unit,onClose:()->Unit,onEmoji:((String)->Boolean)?=null,onLive:((Uri)->Unit)?=null){
 var live by remember(state){mutableStateOf<Boolean?>(null)}
 var art by remember(state){mutableStateOf<String?>(null)}
 var group by remember{mutableStateOf(emojiSections.keys.first())}
 var emojiTab by remember{mutableStateOf(false)}
 var tooLong by remember{mutableStateOf(false)}
 val context=LocalContext.current
 val picker=rememberLauncherForActivityResult(ActivityResultContracts.GetContent()){it?.let{uri->state.upload(context,uri)}}
 LaunchedEffect(state){state.load()}
 Dialog(onDismissRequest=onClose,properties=DialogProperties(usePlatformDefaultWidth=false)){
  Surface(Modifier.fillMaxSize()) { Column(Modifier.safeDrawingPadding().imePadding().padding(16.dp)){
   Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){Text(if(emojiTab)"Эмодзи" else "Мои стикеры",Modifier.weight(1f),style=MaterialTheme.typography.headlineSmall);IconButton(onClick=onClose){Icon(Icons.Default.Close,"Закрыть стикеры")}}
   if(onEmoji!=null){
    Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
     FilterChip(selected=!emojiTab,onClick={emojiTab=false},label={Text("Стикеры")})
     FilterChip(selected=emojiTab,onClick={emojiTab=true},label={Text("Эмодзи")})
    }
    if(emojiTab){
     Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(8.dp)){
      for(name in emojiSections.keys)FilterChip(selected=group==name,onClick={group=name},label={Text(name)})
     }
     if(tooLong)Text("В сообщении уже 4000 символов",color=MaterialTheme.colorScheme.error)
     key(group){LazyVerticalGrid(columns=GridCells.Adaptive(50.dp),modifier=Modifier.weight(1f)){
      items(emojiSections.getValue(group).split(" ")){icon->
       TextButton(onClick={if(onEmoji(icon))onClose() else tooLong=true},contentPadding=PaddingValues(0.dp),
        modifier=Modifier.height(52.dp)){Text(icon,style=MaterialTheme.typography.headlineSmall)}
      }
     }}
    }
   }
   if(!emojiTab){
   if(state.busy)LinearProgressIndicator(Modifier.fillMaxWidth())
   LazyColumn(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(14.dp),contentPadding=PaddingValues(vertical=12.dp)){
    if(onLive!=null){
     item{LiveButtons(!state.busy){art=null;live=it}}
     item{VectorPicks(!state.busy,onLive)}
    }
    item{
     Text("Готовые стикеры",style=MaterialTheme.typography.titleMedium)
     Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(6.dp)){
      for((icon,label) in stampLabels)OutlinedButton(onClick={state.stamp(icon)},enabled=!state.busy){
       Text("$icon $label")
      }
     }
    }
    if(state.error.isNotBlank())item{Text(state.error,color=MaterialTheme.colorScheme.error)}
    if(state.notice.isNotBlank())item{Text(state.notice,color=MaterialTheme.colorScheme.primary)}
    if(state.items.isEmpty()&&!state.busy)item{Text("Пока нет стикеров. Добавьте картинку или создайте с ИИ.")}
    state.items.chunked(3).forEach{row->item(key=row.first().id){Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp)){row.forEach{sticker->OutlinedCard(onClick={onSelect(sticker)},enabled=!state.busy,modifier=Modifier.weight(1f)){Column(Modifier.padding(8.dp)){RemoteArtwork(api,sticker.url,Modifier.fillMaxWidth().height(90.dp),fit=true);Text(sticker.title,maxLines=2,style=MaterialTheme.typography.labelMedium)}}};repeat(3-row.size){Spacer(Modifier.weight(1f))}}}}
    item{OutlinedButton(onClick={picker.launch("image/*")},enabled=!state.busy,modifier=Modifier.fillMaxWidth()){Text("Добавить картинку · до 10 МБ")}}
    item{Text("Создать с ИИ",style=MaterialTheme.typography.titleLarge)}
    item{when(state.aiEnabled){false->Text("Генерация изображений не включена для вашего аккаунта. Её настраивает администратор.");null->Text("Не удалось проверить доступность ИИ. Нажмите «Обновить».");true->Column(verticalArrangement=Arrangement.spacedBy(10.dp)){
     SocialTextField(state.prompt,{if(it.length<=1000)state.prompt=it},enabled=!state.busy,label={Text("Опишите стикер")},placeholder={Text("Рыжий кот радуется, прозрачный фон, без текста")},minLines=3,modifier=Modifier.fillMaxWidth())
     Text("Описание передаётся провайдеру ИИ. Генерация может расходовать лимит сервиса. В чат ничего не отправляется автоматически.",style=MaterialTheme.typography.bodySmall)
     Button(onClick=state::generate,enabled=!state.busy&&state.prompt.trim().length>=3,modifier=Modifier.fillMaxWidth()){Text("Сгенерировать стикер")}
    }}}
    state.result?.let{photo->item{Column(verticalArrangement=Arrangement.spacedBy(10.dp)){RemoteArtwork(api,photo.url,Modifier.fillMaxWidth().height(200.dp),fit=true)
     if(onLive!=null)FilledTonalButton(enabled=!state.busy,onClick={art=photo.source;live=false},modifier=Modifier.fillMaxWidth()){Text("Оживить стикер")}
     SocialTextField(state.title,{if(it.length<=64)state.title=it},enabled=!state.busy,label={Text("Название стикера")},modifier=Modifier.fillMaxWidth());Button(onClick=state::save,enabled=!state.busy&&state.title.isNotBlank(),modifier=Modifier.fillMaxWidth()){Text("Добавить в мои стикеры")}}}}
    item{TextButton(onClick=state::load,enabled=!state.busy){Text("Обновить")}}
   }
  }}
 }
 if(onLive!=null)live?.let{gifts->
  val url=art
  LiveStudio(gifts=gifts,source=if(url==null)null else ({api.download(api.mediaPath(url))}),
   onAttach={uri->onLive(uri);live=null;art=null},onClose={live=null;art=null})
 }
}
}
