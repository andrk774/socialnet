package com.socialnet.mobile
import android.content.Intent
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

@OptIn(ExperimentalMaterial3Api::class)
@Composable fun ArtistScreen(api:SocialnetApi,s:MusicSession,name:String,onClose:()->Unit){
 val context=LocalContext.current;val scope=rememberCoroutineScope()
 var tracks by remember(name){mutableStateOf((s.queue+s.downloads+s.cachedTracks).distinctBy{it.optString("id")}.filter{hasMusicArtist(it.optString("artist"),name)})}
 var selected by remember{mutableStateOf<JSONObject?>(null)};var playlist by remember{mutableStateOf<JSONObject?>(null)};var error by remember{mutableStateOf("")};var busy by remember{mutableStateOf(true)}
 fun share(text:String){context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,text),"Поделиться"))}
 LaunchedEffect(name){try{val me=api.request("/users/me").getLong("id");var cursor:String?=null;do{val page=api.request("/users/$me/music?limit=50"+(cursor?.let{"&before=$it"}?:""));tracks=(tracks+page.objectItems().filter{hasMusicArtist(it.optString("artist"),name)}).distinctBy{it.optString("id")};val next=page.optString("next_cursor").takeUnless{it.isBlank()||it=="null"};if(next==cursor)break;cursor=next}while(cursor!=null)}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty()}finally{busy=false}}
 MaterialTheme(colorScheme=MaterialTheme.colorScheme){
 Dialog(onDismissRequest=onClose,properties=DialogProperties(usePlatformDefaultWidth=false)){
 Scaffold(modifier=Modifier.fillMaxSize().systemBarsPadding(),bottomBar={MusicMini(api,s,onOpen=onClose)}){padding->
 LazyColumn(Modifier.fillMaxSize().padding(padding)){
 item{Box(Modifier.fillMaxWidth().height(380.dp).background(Color(0xFF171D25))){
 tracks.firstOrNull{it.optString("cover_url").isNotBlank()}?.let{Cover(api,it,Modifier.fillMaxSize())}
 IconButton(onClick=onClose,modifier=Modifier.align(Alignment.TopEnd)){Icon(Icons.Default.Close,"Закрыть исполнителя",tint=Color.White)}
 Column(Modifier.align(Alignment.BottomStart).fillMaxWidth().background(Color.Black.copy(alpha=.55f)).padding(16.dp)){
 Row(verticalAlignment=Alignment.CenterVertically){Text(name,Modifier.weight(1f),style=MaterialTheme.typography.headlineLarge,color=Color.White);FilledIconButton(onClick={s.start(tracks,0,source=name)},enabled=tracks.isNotEmpty()){Icon(Icons.Default.PlayArrow,"Слушать исполнителя")}}
 Row(Modifier.horizontalScroll(rememberScrollState())){TextButton(onClick={s.start(tracks.shuffled(),0,source=name)},enabled=tracks.isNotEmpty()){Text("Перемешать",color=Color.White)};TextButton(onClick={share(name)}){Text("Поделиться",color=Color.White)}}
 }}}
 item{Surface(shape=RoundedCornerShape(topStart=24.dp,topEnd=24.dp),color=MaterialTheme.colorScheme.surface){Column(Modifier.fillMaxWidth().padding(16.dp)){Text("Треки исполнителя",style=MaterialTheme.typography.headlineSmall);Text("В вашей медиатеке · ${tracks.size}",color=MaterialTheme.colorScheme.onSurfaceVariant);if(busy)LinearProgressIndicator(Modifier.fillMaxWidth());if(error.isNotBlank())Text(error)}}}
 items(tracks,key={it.getString("id")}){t->ListItem(headlineContent={Text(t.optString("title"))},supportingContent={Text(t.optString("artist"))},leadingContent={Cover(api,t,Modifier.size(52.dp))},trailingContent={IconButton(onClick={selected=t}){Icon(Icons.Default.MoreVert,"Действия с треком")}},modifier=Modifier.clickable{s.start(tracks,tracks.indexOf(t),source=name)})}
 }
 }
 selected?.let{t->ModalBottomSheet(onDismissRequest={selected=null}){Column(Modifier.padding(16.dp)){
 ListItem(headlineContent={Text(t.optString("title"))},supportingContent={Text(name)},leadingContent={Cover(api,t,Modifier.size(52.dp))})
 TextButton(onClick={scope.launch{try{api.request("/tracks/${t.getString("id")}/my-music",JSONObject());selected=null}catch(e:Exception){error=e.message.orEmpty()}}}){Text("Добавить в мои треки")}
 TextButton(onClick={playlist=t;selected=null}){Text("Добавить в плейлист")}
 TextButton(onClick={s.download(t);selected=null}){Text("Скачать")}
 TextButton(onClick={s.enqueue(t);selected=null}){Text("Добавить в очередь")}
 TextButton(onClick={share(name+" — "+t.optString("title"))}){Text("Поделиться")}
 }}}
 playlist?.let{PlayerPlaylistDialog(api,listOf(it)){playlist=null}}
 }
 }
}
