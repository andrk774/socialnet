package com.socialnet.mobile

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

@OptIn(ExperimentalMaterial3Api::class)
@Composable fun NativePhotos(api:SocialnetApi,onBack:()->Unit){
 androidx.activity.compose.BackHandler(onBack=onBack)
 var uploading by remember{mutableStateOf(false)}
 var tab by remember{mutableIntStateOf(0)};var albums by remember{mutableStateOf(emptyList<JSONObject>())};var album by remember{mutableStateOf<Long?>(null)}
 var choosing by remember{mutableStateOf(false)};var checked by remember{mutableStateOf(setOf<String>())};var dialog by remember{mutableStateOf("")};var title by remember{mutableStateOf("")}
 var rows by remember{mutableStateOf(emptyList<JSONObject>())};var cursor by remember{mutableStateOf<String?>(null)};var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var selected by remember{mutableStateOf<JSONObject?>(null)};val scope=rememberCoroutineScope()
 suspend fun load(reset:Boolean){busy=true;error="";try{val page=api.request("/photos"+if(!reset&&cursor!=null)"?after=$cursor"else "");rows=((if(reset)emptyList()else rows)+page.objectItems()).distinctBy{it.getString("id")};cursor=if(page.isNull("next_cursor"))null else page.optString("next_cursor").ifBlank{null}}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty()}finally{busy=false}}
 suspend fun loadAlbums(){albums=api.request("/photo-albums").objectItems()}
 fun organize(action:JSONObject){if(busy||checked.isEmpty())return;busy=true;scope.launch{try{action.put("ids",org.json.JSONArray(checked.toList()));api.update("/photos",action,"PATCH");checked=emptySet();choosing=false;loadAlbums();load(true)}catch(e:CancellationException){throw e}catch(e:Exception){error=mobileOperationError(e)}finally{busy=false}}}
 LaunchedEffect(Unit){load(true);try{loadAlbums()}catch(e:CancellationException){throw e}catch(e:Exception){error=mobileOperationError(e)}}
 Scaffold(topBar={TopAppBar(title={Text("Мои фотографии",fontWeight=FontWeight.Bold)},navigationIcon={IconButton(onClick=onBack){Icon(Icons.Outlined.ArrowBack,"Назад")}},actions={IconButton(onClick={uploading=true}){Icon(Icons.Outlined.Add,"Загрузить фото")};IconButton(onClick={scope.launch{load(true);try{loadAlbums()}catch(e:CancellationException){throw e}catch(e:Exception){error=mobileOperationError(e)}}},enabled=!busy){Icon(Icons.Outlined.Refresh,"Обновить")}})}){padding->Column(Modifier.padding(padding)){
 if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
 MediaTabs(listOf("Фото","Альбомы","Архив"),tab){tab=it;album=null;checked=emptySet();choosing=false}
 Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState())){
 TextButton(onClick={dialog="create"},enabled=!busy){Icon(Icons.Outlined.CreateNewFolder,null);Spacer(Modifier.width(8.dp));Text("Создать альбом")}
 if(tab!=1||album!=null)TextButton(onClick={choosing=!choosing;checked=emptySet()}){Text(if(choosing)"Отменить выбор"else "Выбрать несколько")}
 }
 if(checked.isNotEmpty())Row(Modifier.horizontalScroll(rememberScrollState())){Text("Выбрано: ${checked.size}");TextButton(onClick={organize(JSONObject().put("archived",tab!=2))},enabled=!busy){Text(if(tab==2)"Восстановить"else "В архив")};TextButton(onClick={dialog="move"},enabled=!busy){Text("Переместить в альбом")}}
 if(album!=null)TextButton(onClick={album=null}){Text("← Все альбомы · "+albums.find{it.optLong("id")==album}?.optString("title").orEmpty())}
 if(error.isNotBlank()){Text(error,Modifier.padding(16.dp),color=MaterialTheme.colorScheme.error);TextButton(enabled=!busy,onClick={scope.launch{load(rows.isEmpty())}}){Text("Повторить")}}
 val albumList=tab==1&&album==null
 val visiblePhotos=rows.filter{it.optBoolean("archived")== (tab==2)&&(album==null||it.optLong("album_id")==album)}
 LazyVerticalGrid(columns=GridCells.Adaptive(if(albumList)160.dp else 112.dp),modifier=Modifier.weight(1f),contentPadding=PaddingValues(if(albumList)16.dp else 2.dp),horizontalArrangement=Arrangement.spacedBy(if(albumList)12.dp else 2.dp),verticalArrangement=Arrangement.spacedBy(if(albumList)12.dp else 2.dp)){
 if(!busy&&error.isBlank()&&if(albumList)albums.isEmpty()else visiblePhotos.isEmpty())item(span={GridItemSpan(maxLineSpan)}){MediaEmpty(Icons.Outlined.PhotoLibrary,if(albumList)"Ваши альбомы"else if(tab==2)"Архив пуст"else "Пока нет фотографий",if(albumList)"Соберите фотографии по событиям и поездкам."else if(tab==2)"Архивные фотографии будут доступны только вам."else "Добавьте фото — оно появится в вашей галерее.",if(albumList)"Создать альбом"else if(tab==2)null else "Загрузить фото"){if(albumList)dialog="create"else uploading=true}}
 if(albumList)items(albums,key={"album-${it.getLong("id")}"}){a->
  Box(Modifier.fillMaxWidth().aspectRatio(1.15f).clip(RoundedCornerShape(18.dp)).background(MaterialTheme.colorScheme.primaryContainer).clickable{album=a.getLong("id")}){
   val cover=a.optString("cover_url").takeUnless{it.isBlank()||it=="null"}
   if(cover!=null)RemoteArtwork(api,cover,Modifier.fillMaxSize())else Icon(Icons.Outlined.PhotoAlbum,null,Modifier.align(Alignment.Center).size(44.dp),tint=MaterialTheme.colorScheme.primary)
   Column(Modifier.align(Alignment.BottomStart).fillMaxWidth().background(Brush.verticalGradient(listOf(Color.Transparent,Color.Black.copy(alpha=.8f)))).padding(12.dp)){
    Text("${a.optInt("count")} фото",color=Color.White.copy(alpha=.85f),style=MaterialTheme.typography.labelMedium)
    Text(a.optString("title"),color=Color.White,fontWeight=FontWeight.SemiBold,maxLines=2,overflow=TextOverflow.Ellipsis)
   }
  }
 }
 items(if(tab==1&&album==null)emptyList()else rows.filter{it.optBoolean("archived")== (tab==2)&&(album==null||it.optLong("album_id")==album)},key={it.getString("id")}){p->val id=p.getString("id");Box(Modifier.aspectRatio(1f).clickable{if(choosing)checked=if(id in checked)checked-id else if(checked.size<200)checked+id else checked else selected=p}){RemoteArtwork(api,p.optString("thumb_url").ifBlank{p.optString("url")},Modifier.fillMaxSize());if(choosing)Checkbox(checked=id in checked,onCheckedChange=null,modifier=Modifier.align(Alignment.TopEnd))}}
 if(cursor!=null&&!albumList)item(span={GridItemSpan(maxLineSpan)}){TextButton(enabled=!busy,onClick={scope.launch{load(false)}}){Text("Показать ещё")}}
 }
 }}
 if(dialog.isNotBlank())AlertDialog(onDismissRequest={dialog=""},title={Text(if(dialog=="create")"Новый альбом"else "Переместить фотографии")},text={Column(Modifier.heightIn(max=400.dp).verticalScroll(rememberScrollState())){if(dialog=="create")SocialTextField(title,{title=it.take(100)},label={Text("Название")})else{TextButton(onClick={dialog="";organize(JSONObject().put("album_id",0))}){Text("Без альбома")};albums.forEach{a->TextButton(onClick={dialog="";organize(JSONObject().put("album_id",a.getLong("id")))}){Text(a.optString("title"))}}}}},confirmButton={if(dialog=="create")TextButton(enabled=title.isNotBlank()&&!busy,onClick={busy=true;scope.launch{try{val a=api.request("/photo-albums",JSONObject().put("title",title.trim()));title="";dialog="";loadAlbums();album=a.getLong("id");tab=1}catch(e:CancellationException){throw e}catch(e:Exception){error=mobileOperationError(e)}finally{busy=false}}}){Text("Создать")}},dismissButton={TextButton(onClick={dialog=""}){Text("Закрыть")}})
 if(uploading)MediaUploadDialog(api,"photo",onClose={uploading=false},onDone={uploading=false;scope.launch{load(true)}})
 selected?.let{photo->val visible=rows.filter{it.optBoolean("archived")== (tab==2)&&(album==null||it.optLong("album_id")==album)};PhotoViewer(api,visible,visible.indexOf(photo).coerceAtLeast(0),editLocation={updated->
  rows=rows.map{if(it.optString("id")==updated.optString("id"))updated else it}
  if(photo.optString("id")==updated.optString("id"))selected=updated
 }){selected=null}}
}
