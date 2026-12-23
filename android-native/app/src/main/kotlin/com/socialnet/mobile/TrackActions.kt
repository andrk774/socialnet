package com.socialnet.mobile

import android.widget.Toast
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

internal val musicPreferenceRevision=mutableIntStateOf(0)
private fun releasePath(t: JSONObject)="/tracks/${android.net.Uri.encode(t.getString("id"))}/release"

@Composable private fun TrackAction(label:String, icon:ImageVector, enabled:Boolean=true, click:()->Unit){
    Row(Modifier.fillMaxWidth().clickable(enabled=enabled,onClick=click).heightIn(min=48.dp).padding(vertical=7.dp),
        verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(14.dp)){
        val ink=Color.White.copy(alpha=if(enabled)1f else .52f)
        Icon(icon,null,Modifier.size(26.dp),tint=ink)
        Text(label,color=ink,fontSize=17.sp,lineHeight=22.sp,fontWeight=FontWeight.Medium)
    }
}

@Composable private fun SectionRule(){
    HorizontalDivider(Modifier.padding(vertical=9.dp),color=Color.White.copy(alpha=.17f),thickness=.5.dp)
}

internal data class TrackFeedback(val label:String,val hidden:Boolean,val enabled:Boolean,val toggle:()->Unit)

@Composable internal fun rememberTrackFeedback(api:SocialnetApi,s:MusicSession,id:String):TrackFeedback {
    val scope=rememberCoroutineScope()
    val context=LocalContext.current
    var hidden by remember(id){mutableStateOf<Boolean?>(null)}
    var busy by remember(id){mutableStateOf(false)}
    var retry by remember(id){mutableIntStateOf(0)}
    var failed by remember(id){mutableStateOf(false)}
    LaunchedEffect(id,retry){
        if(id.isBlank())return@LaunchedEffect
        failed=false
        try {
            val ids=api.request("/music/preferences",allowOffline=false).optJSONArray("hidden")
            hidden=ids!=null && (0 until ids.length()).any{ids.optString(it)==id}
        }catch(e:CancellationException){throw e}catch(_:Exception){failed=true}
    }
    val label=when { failed->"Повторить загрузку предпочтений"; hidden==true->"Вернуть в рекомендации"; else->"Не нравится" }
    return TrackFeedback(label,hidden==true,!busy&&(hidden!=null||failed)){
        if(failed)retry++
        else if(!busy && hidden!=null && s.current?.optString("id")==id){
            val value=hidden!=true
            busy=true
            scope.launch {
                try {
                    api.update("/music/preferences/$id",JSONObject().put("hidden",value))
                    musicPreferenceRevision.intValue++
                    if(s.current?.optString("id")==id){
                        hidden=value
                        Toast.makeText(context,if(value)"Трек скрыт из рекомендаций" else "Трек возвращён в рекомендации",Toast.LENGTH_SHORT).show()
                    }
                }catch(e:CancellationException){throw e}
                catch(e:Exception){Toast.makeText(context,mobileOperationError(e),Toast.LENGTH_SHORT).show()}
                finally{busy=false}
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable internal fun TrackActions(
    api:SocialnetApi,s:MusicSession,t:JSONObject,feedback:TrackFeedback,artistCount:Int,openArtist:()->Unit,
    mix:()->Unit,playlist:()->Unit,navigate:(String)->Unit
){
    val context=LocalContext.current
    val id=t.getString("id")
    var release by remember(id){mutableStateOf<JSONObject?>(null)}
    var confirm by remember(id){mutableStateOf(false)}
    LaunchedEffect(id){
        try { release=api.request(releasePath(t),allowOffline=false) }
        catch(e:CancellationException){throw e}catch(_:Exception){release=null}
    }
    val album=release?.optString("album").orEmpty()
    val downloaded=s.downloaded(t)
    val downloadState=s.downloadState(t)
    val dismiss={navigate("")}
    ModalBottomSheet(onDismissRequest=dismiss,sheetState=rememberModalBottomSheetState(skipPartiallyExpanded=true),
        containerColor=Color.Black,contentColor=Color.White,scrimColor=Color.Black.copy(alpha=.56f),
        dragHandle={BottomSheetDefaults.DragHandle(width=44.dp,height=4.dp,color=Color(0xFF464646))}){
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(start=16.dp,end=16.dp,bottom=12.dp)){
            Row(Modifier.fillMaxWidth().padding(bottom=18.dp),verticalAlignment=Alignment.CenterVertically){
                Cover(api,t,Modifier.size(48.dp).clip(RoundedCornerShape(7.dp)),emitColor=false)
                Column(Modifier.weight(1f).padding(start=12.dp)){
                    Row(verticalAlignment=Alignment.CenterVertically){
                        Text(t.optString("title"),Modifier.weight(1f,fill=false),fontWeight=FontWeight.Bold,fontSize=18.sp,
                            maxLines=1,overflow=TextOverflow.Ellipsis,color=Color.White)
                        if(release?.optBoolean("explicit")==true) Text(" E ",Modifier.padding(start=6.dp)
                            .border(1.dp,Color.Gray,RoundedCornerShape(4.dp)),color=Color.LightGray,fontSize=12.sp,lineHeight=14.sp)
                    }
                    Text(t.optString("artist"),color=Color(0xFFAAAAAA),maxLines=1,overflow=TextOverflow.Ellipsis)
                    if(release?.optBoolean("adult")==true) Text("18+",color=Color(0xFFAAAAAA),fontSize=14.sp)
                }
            }
            Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
                .background(Brush.horizontalGradient(listOf(Color(0xFFEAEAEA),Color.White,Color(0xFFEAEAEA))))
                .clickable(onClick=mix).heightIn(min=54.dp),verticalAlignment=Alignment.CenterVertically,
                horizontalArrangement=Arrangement.Center){
                Icon(Icons.Default.PlayArrow,null,tint=Color(0xFF292929),modifier=Modifier.size(28.dp))
                Text("Микс по треку",fontSize=18.sp,fontWeight=FontWeight.SemiBold,color=Color(0xFF292929))
            }
            Spacer(Modifier.height(12.dp))
            TrackAction("Добавить в плейлист",Icons.Default.PlaylistAdd,click=playlist)
            TrackAction(if(downloaded)"Удалить скачанную копию" else downloadState.ifBlank{"Скачать"},Icons.Outlined.FileDownload,
                enabled=downloaded||downloadState.isBlank()||downloadState=="Повторить"){
                if(downloaded)s.removeDownload(t) else s.download(t)
                dismiss()
            }
            TrackAction(feedback.label,if(feedback.hidden)Icons.Outlined.Undo else Icons.Outlined.ThumbDown,
                enabled=feedback.enabled,click=feedback.toggle)
            TrackAction("Поделиться",Icons.Outlined.Share){shareMusic(context,t)}
            SectionRule()
            TrackAction(if(artistCount>1)"Выбрать исполнителя" else "Перейти к исполнителю",Icons.Outlined.Mic,artistCount>0,openArtist)
            TrackAction("Смотреть обложку",Icons.Outlined.OpenInFull){navigate("cover")}
            TrackAction("Перейти к альбому",Icons.Outlined.Album,album.isNotBlank()){navigate("album")}
            SectionRule()
            TrackAction("Эквалайзер",Icons.Outlined.Tune){navigate("equalizer")}
            TrackAction("Настройки воспроизведения",Icons.Outlined.Settings){navigate("settings")}
            SectionRule()
            TrackAction(if(s.saved)"Удалить из моих треков" else "Добавить в мои треки",
                if(s.saved)Icons.Outlined.Delete else Icons.Outlined.Add,enabled=!s.saving){
                if(s.saved)confirm=true else {s.toggleSaved();dismiss()}
            }
            if(confirm) AlertDialog(onDismissRequest={confirm=false},title={Text("Убрать трек из вашей музыки?")},
                text={Text(t.optString("title"))},
                confirmButton={TextButton(onClick={if(s.current===t&&s.saved&&!s.saving)s.toggleSaved();confirm=false;dismiss()}){Text("Убрать")}},
                dismissButton={TextButton(onClick={confirm=false}){Text("Отмена")}})
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable internal fun AlbumSheet(api:SocialnetApi,s:MusicSession,t:JSONObject,close:()->Unit){
    var album by remember{mutableStateOf<JSONObject?>(null)}
    var error by remember{mutableStateOf("")}
    var attempt by remember{mutableIntStateOf(0)}
    LaunchedEffect(t,attempt) {
        error="";album=null
        try{album=api.request(releasePath(t)+"?tracks=1",allowOffline=false)}
        catch(e:CancellationException){throw e}catch(e:Exception){error=mobileOperationError(e)}
    }
    ModalBottomSheet(onDismissRequest=close,sheetState=rememberModalBottomSheetState(skipPartiallyExpanded=true)){
        val tracks=album?.objectItems().orEmpty()
        val title=album?.optString("album").orEmpty()
        Text(title.ifBlank{"Альбом"},Modifier.padding(horizontal=20.dp),style=MaterialTheme.typography.headlineSmall)
        when{
            error.isNotBlank()->TextButton(onClick={attempt++}){Text("$error · Повторить")}
            album==null->LinearProgressIndicator(Modifier.fillMaxWidth())
            tracks.isEmpty()->Text("Треки недоступны",Modifier.padding(20.dp))
            else->LazyColumn(Modifier.fillMaxWidth()){
                itemsIndexed(tracks,key={_,item->item.getString("id")}){i,item->
                    ListItem(headlineContent={Text(item.optString("title"))},supportingContent={Text(item.optString("artist"))},
                        leadingContent={Cover(api,item,Modifier.size(44.dp),emitColor=false)},
                        modifier=Modifier.clickable{ s.start(tracks,i,source=title);close() })
                }
            }
        }
    }
}

@Composable internal fun ReleaseEditor(api:SocialnetApi,t:JSONObject,close:()->Unit){
    val scope=rememberCoroutineScope()
    var album by remember{mutableStateOf("")}
    var position by remember{mutableStateOf("")}
    var explicit by remember{mutableStateOf(false)}
    var adult by remember{mutableStateOf(false)}
    var busy by remember{mutableStateOf(true)}
    var error by remember{mutableStateOf("")}
    LaunchedEffect(t){
        try{
            val data=api.request(releasePath(t),allowOffline=false)
            album=data.optString("album")
            position=data.optInt("position").takeIf{it>0}?.toString().orEmpty()
            explicit=data.optBoolean("explicit")
            adult=data.optBoolean("adult")
            busy=false
        }catch(e:CancellationException){throw e}catch(e:Exception){error=mobileOperationError(e)}
    }
    AlertDialog(onDismissRequest=close,title={Text("Альбом и маркировка")},text={
        Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(8.dp)){
            Text(t.optString("title"))
            OutlinedTextField(value=album,onValueChange={if(it.length<=120)album=it},singleLine=true,enabled=!busy,label={Text("Название альбома")})
            OutlinedTextField(value=position,onValueChange={if(it.length<=3&&it.all(Char::isDigit))position=it},singleLine=true,
                enabled=!busy&&album.isNotBlank(),label={Text("Номер трека")})
            Row(verticalAlignment=Alignment.CenterVertically){Checkbox(explicit,{explicit=it},enabled=!busy);Text("Ненормативная лексика · E")}
            Row(verticalAlignment=Alignment.CenterVertically){Checkbox(adult,{adult=it},enabled=!busy);Text("Ограничение 18+")}
            if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
        }
    },confirmButton={TextButton(enabled=!busy,onClick={
        busy=true
        scope.launch {
            try{
                api.update(releasePath(t),JSONObject().put("album",album.trim()).put("position",position.toIntOrNull()?:0)
                    .put("explicit",explicit).put("adult",adult))
                close()
            }catch(e:CancellationException){throw e}catch(e:Exception){error=mobileOperationError(e)}
            finally{busy=false}
        }
    }){Text("Сохранить")}},dismissButton={TextButton(onClick=close){Text("Отмена")}})
}
