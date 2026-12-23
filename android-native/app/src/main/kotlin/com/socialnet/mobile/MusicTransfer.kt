package com.socialnet.mobile

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.ui.res.stringResource
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.*
import org.json.JSONObject

private val TransferBlue=Color(0xFF2787F5)
private data class TransferMatch(val entry:MusicTransferEntry,val choices:List<JSONObject>,val selected:String?,val nextOffset:Int)

@Composable internal fun TransferArtwork(modifier:Modifier=Modifier){
 Canvas(modifier){withTransform({scale(size.width/180f,size.height/130f,pivot=Offset.Zero)}){
  drawCircle(Color(0xFF0C315C),50f,Offset(55f,65f))
  drawCircle(Color(0xFF214A75),39f,Offset(55f,65f),style=Stroke(1.5f))
  drawCircle(Color(0xFFC75CF5),23f,Offset(55f,65f))
  drawCircle(Color(0xFF0C315C),4f,Offset(55f,65f))
  drawArc(Color.White,210f,30f,false,Offset(13f,23f),Size(84f,84f),style=Stroke(3f,cap=StrokeCap.Round))
  drawArc(Color.White,30f,18f,false,Offset(13f,23f),Size(84f,84f),style=Stroke(3f,cap=StrokeCap.Round))
  val note=Path().apply{moveTo(130f,69f);lineTo(139f,30f);lineTo(170f,30f);lineTo(161f,69f)}
  drawPath(note,TransferBlue,style=Stroke(5f,cap=StrokeCap.Round))
  drawOval(TransferBlue,Offset(117f,63f),Size(17f,12f));drawOval(TransferBlue,Offset(148f,63f),Size(17f,12f))
 }}
}

@Composable private fun TransferService(name:String,spotify:Boolean,modifier:Modifier,onClick:()->Unit){
 Column(modifier.clickable(onClick=onClick),horizontalAlignment=Alignment.CenterHorizontally){
  Surface(onClick=onClick,shape=RoundedCornerShape(28.dp),color=if(spotify)Color(0xFFE4F6EB)else Color(0xFFFFF8DE),modifier=Modifier.semantics{contentDescription="Перенести список из $name"}.sizeIn(maxWidth=150.dp).fillMaxWidth().aspectRatio(1f)){
   Box(contentAlignment=Alignment.Center){Canvas(Modifier.size(78.dp)){
    if(spotify){
     drawCircle(Color(0xFF1ED760))
     for(i in 0..2){val y=size.height*(.34f+i*.16f);val left=size.width*(.19f+i*.035f);val right=size.width*(.81f-i*.035f)
      val p=Path().apply{moveTo(left,y);quadraticTo(size.width*.5f,y-size.height*.12f,right,y+size.height*.025f)}
      drawPath(p,Color.Black,style=Stroke(size.width*(.065f-i*.008f),cap=StrokeCap.Round))
     }
    }else{
     drawArc(Color(0xFFF4C700),-60f,310f,false,Offset(size.width*.1f,size.height*.1f),Size(size.width*.8f,size.height*.8f),style=Stroke(size.width*.14f))
     drawCircle(Color(0xFFFF4827),size.width*.18f,Offset(size.width*.48f,size.height*.58f))
     drawLine(Color(0xFFFF4827),Offset(size.width*.61f,size.height*.57f),Offset(size.width*.61f,size.height*.1f),size.width*.1f)
     drawLine(Color(0xFFFF4827),Offset(size.width*.61f,size.height*.15f),Offset(size.width*.78f,size.height*.27f),size.width*.1f)
    }
   }}
  }
  Text(name,Modifier.padding(top=12.dp),fontWeight=FontWeight.SemiBold,fontSize=19.sp)
  Text("По списку треков",color=MaterialTheme.colorScheme.onSurfaceVariant,style=MaterialTheme.typography.bodySmall)
 }
}

@Composable fun MusicTransfer(api:SocialnetApi,onClose:()->Unit){
 var library by rememberSaveable{mutableStateOf(false)}
 var vk by remember{mutableStateOf(false)}
 var service by rememberSaveable{mutableStateOf<String?>(null)}
 var text by rememberSaveable{mutableStateOf("")};var error by remember{mutableStateOf("")}
 var owner by remember{mutableStateOf("")}
 var matches by remember{mutableStateOf(emptyList<TransferMatch>())}
 var busy by remember{mutableStateOf(false)};var progress by remember{mutableStateOf("")}
 var help by remember{mutableStateOf(false)}
 var playlist by remember{mutableStateOf(false)};var job by remember{mutableStateOf<Job?>(null)}
 val scope=rememberCoroutineScope();val context=LocalContext.current
 val chosen=matches.mapNotNull{r->r.selected?.let{id->
  JSONObject().put("id",id).put("artist",r.entry.artist).put("title",r.entry.title)
 }}.distinctBy{it.getString("id")}
 fun back(){job?.cancel();if(service!=null){service=null;matches=emptyList();error=""}else onClose()}
 if(vk){
  VkMusicImport(api,onList={list->
   text=list;service="VK";matches=emptyList();owner="";error="";playlist=false;vk=false
  },onClose={vk=false})
  return
 }
 if(library){MusicListImport(api){library=false};return}
 val picker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){uri->if(uri!=null){job=scope.launch{
  busy=true;error="";try{
   text=withContext(Dispatchers.IO){context.contentResolver.openInputStream(uri)!!.use{input->
    val out=java.io.ByteArrayOutputStream();val buffer=ByteArray(4096)
    while(true){val n=input.read(buffer);if(n<0)break;require(out.size()+n<=64000){"Файл списка больше 64 КБ."};out.write(buffer,0,n)}
    out.toString("UTF-8")
   }};matches=emptyList()
  }catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty()}finally{busy=false}
 }}}
 fun search(index:Int?=null){
  if(busy)return
  busy=true;error="";progress=context.getString(R.string.transfer_searching)
  job=scope.launch{
   try{
    if(index==null){
     matches=emptyList()
     val entries=parseTransferList(text)
     owner=api.request("/users/me",allowOffline=false).getString("id")
     val result=api.matchTransferTracks(owner,entries)
     ensureActive()
     matches=result.mapIndexed{i,row->
      val choices=row.objectItems("choices")
      val selected=if(row.getString("status")=="ready")choices.singleOrNull()?.getString("id") else null
      TransferMatch(entries[i],choices,selected,row.optInt("next_choice_offset"))
     }
    }else{
     val old=matches[index]
     val row=api.matchTransferTracks(owner,listOf(old.entry),old.nextOffset).single()
     ensureActive()
     val choices=(old.choices+row.objectItems("choices")).distinctBy{it.getString("id")}
     matches=matches.toMutableList().also{it[index]=old.copy(choices=choices,nextOffset=row.optInt("next_choice_offset"))}
    }
   }catch(e:CancellationException){throw e}
   catch(e:Exception){error=if(e is ApiFailure&&e.status==404)context.getString(R.string.transfer_update_server) else e.message?:context.getString(R.string.transfer_failure)}
   finally{busy=false;progress=""}
  }
 }
 MaterialTheme(colorScheme=MaterialTheme.colorScheme){
 Dialog(onDismissRequest=::back,properties=DialogProperties(usePlatformDefaultWidth=false)){
  Surface(Modifier.fillMaxSize(),color=MaterialTheme.colorScheme.surface){Column(Modifier.fillMaxSize().systemBarsPadding()){
   Row(Modifier.fillMaxWidth().padding(8.dp),verticalAlignment=Alignment.CenterVertically){

    if(service!=null)IconButton(onClick=::back){Icon(Icons.Default.ArrowBack,"Назад к сервисам")}
    Spacer(Modifier.weight(1f));IconButton(onClick={job?.cancel();onClose()}){Icon(Icons.Default.Close,"Закрыть перенос музыки")}
   }
   Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal=24.dp).padding(bottom=24.dp),verticalArrangement=Arrangement.spacedBy(16.dp)){
    if(service==null){
     TransferArtwork(Modifier.align(Alignment.CenterHorizontally).width(180.dp).height(130.dp))
     Text("Перенос музыки",fontSize=28.sp,lineHeight=34.sp,fontWeight=FontWeight.Bold)
     Button(onClick={library=true},modifier=Modifier.fillMaxWidth()){Text(stringResource(R.string.transfer_entry)+" · CSV, JSON, M3U")}
     Button(onClick={vk=true},modifier=Modifier.fillMaxWidth().heightIn(min=52.dp),shape=RoundedCornerShape(14.dp)){Icon(Icons.Default.MusicNote,null);Spacer(Modifier.width(10.dp));Text("Из VK · треки и обложки")}
     Text("Соберите любимые треки в SocialNet",fontSize=18.sp,color=MaterialTheme.colorScheme.onSurfaceVariant)
     Spacer(Modifier.height(12.dp));Text("Откуда перенести?",fontSize=24.sp,fontWeight=FontWeight.SemiBold)
     Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(24.dp)){
      TransferService("Spotify",true,Modifier.weight(1f)){service="Spotify"}
      TransferService("Яндекс Музыка",false,Modifier.weight(1f)){service="Яндекс Музыка"}
     }
     Text("Вставьте список песен или выберите TXT-файл. Мы найдём совпадения в каталоге SocialNet, а вы проверите их перед добавлением.",color=MaterialTheme.colorScheme.onSurfaceVariant)

     TextButton(onClick={service="Другой сервис"}){Text("Из другого сервиса")}
    }else{
     Text("Перенос из $service",style=MaterialTheme.typography.headlineMedium,fontWeight=FontWeight.Bold)
     OutlinedButton(enabled=!busy,onClick={library=true},modifier=Modifier.fillMaxWidth()){Text(stringResource(R.string.transfer_formats))}
     TextButton(onClick={help=true}){Text("Как подготовить список и скачать музыку?")}
     Text(if(service=="VK")"Проверьте список и найдите совпадения в SocialNet. В плейлист попадут только выбранные вами записи из каталога." else "Добавьте названия песен: по одной строке в формате «Исполнитель — Название». Прямое подключение аккаунта и импорт по ссылке пока недоступны.",color=MaterialTheme.colorScheme.onSurfaceVariant)
     SocialTextField(text,{text=it;matches=emptyList()},modifier=Modifier.fillMaxWidth(),enabled=!busy,label={Text("Список треков")},placeholder={Text("Исполнитель — Название песни")},minLines=4,maxLines=8)
     OutlinedButton(onClick={picker.launch(arrayOf("text/plain"))},enabled=!busy){Icon(Icons.Default.Description,null);Spacer(Modifier.width(8.dp));Text("Выбрать TXT-файл")}
     if(busy){LinearProgressIndicator(Modifier.fillMaxWidth());Text(progress);TextButton(onClick={job?.cancel()}){Text("Остановить")}}
     else Button(onClick={search()},enabled=text.isNotBlank(),modifier=Modifier.fillMaxWidth()){Text("Найти совпадения")}
     if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
     if(matches.isNotEmpty())Text("Проверьте результат · выбрано ${chosen.size}",fontWeight=FontWeight.Bold)
     matches.forEachIndexed{index,r->
      Surface(shape=RoundedCornerShape(16.dp),color=MaterialTheme.colorScheme.surfaceContainer,modifier=Modifier.fillMaxWidth()){
       Column(Modifier.padding(16.dp)){
        Text(r.entry.title,fontWeight=FontWeight.SemiBold);Text(r.entry.artist,color=MaterialTheme.colorScheme.onSurfaceVariant)
        if(r.choices.isEmpty())Text(stringResource(R.string.transfer_missing),color=MaterialTheme.colorScheme.onSurfaceVariant)
        if(r.choices.size>1)Text("Несколько версий — выберите одну")
        r.choices.forEach{candidate->val id=candidate.optString("id")
         Row(verticalAlignment=Alignment.CenterVertically){Checkbox(checked=r.selected==id,enabled=!busy,onCheckedChange={checked->matches=matches.mapIndexed{i,m->if(i==index)m.copy(selected=if(checked)id else null)else m}});Text(r.entry.title+" · "+candidate.getInt("seconds")+" "+stringResource(R.string.transfer_seconds))}
        }
        if(r.nextOffset>0)TextButton(enabled=!busy,onClick={search(index)}){Text(stringResource(R.string.transfer_more_versions))}
       }
      }
     }
     if(matches.isNotEmpty()){
      Text("Добавляются только выбранные записи каталога SocialNet. Аудиофайлы из другого сервиса не скачиваются.",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
      Button(onClick={playlist=true},enabled=!busy&&chosen.isNotEmpty(),modifier=Modifier.fillMaxWidth()){Text("В плейлист · ${chosen.size}")}
     }
    }
   }
  }}
 }
 if(help)AlertDialog(onDismissRequest={help=false},title={Text("Перенос списка и скачивание")},text={Column(Modifier.verticalScroll(rememberScrollState())){Text("1. Подготовьте TXT в UTF-8: одна строка «Исполнитель — Название». До 200 строк и 64 КБ.\n\n2. Выберите файл, найдите совпадения и проверьте версии песен.\n\n3. Добавьте выбранное в плейлист. Откройте его на вкладке «Плейлисты» и нажмите «Скачать весь плейлист» для прослушивания в SocialNet без сети.\n\nДля выгрузок Spotify JSON, CSV и M3U откройте «Плейлисты и избранное». В этом поле принимается список названий в TXT. Офлайн-загрузки исходного приложения не являются файлами для импорта.")}},confirmButton={TextButton(onClick={help=false}){Text("Понятно")}})
 if(playlist)PlayerPlaylistDialog(api,chosen,transferOwner=owner){playlist=false}
 }
}
