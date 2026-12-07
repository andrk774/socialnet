package com.socialnet.mobile
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import kotlinx.coroutines.CancellationException
import org.json.JSONObject

internal fun discoveryScore(id:String,seed:String):Long{var n=2166136261L;for(c in seed+id)n=((n xor c.code.toLong())*16777619L) and 0xffffffffL;return n}
@Composable internal fun NativeMusicDiscovery(api:SocialnetApi,mine:List<JSONObject>,session:MusicSession,onFull:()->Unit){
 val context=LocalContext.current
 var catalog by remember{mutableStateOf(emptyList<JSONObject>())};var user by remember{mutableStateOf("")};var error by remember{mutableStateOf("")};var busy by remember{mutableStateOf(true)};var revision by remember{mutableIntStateOf(0)}
 var selected by remember{mutableStateOf<Pair<String,List<JSONObject>>?>(null)};var genresOpen by remember{mutableStateOf(false)}
 var tags by remember{mutableStateOf<Map<String,String>>(emptyMap())}
 val prefs=context.getSharedPreferences("music-discovery",0)
 LaunchedEffect(revision){busy=true;error="";try{user=api.request("/users/me").getLong("id").toString();catalog=api.request("/music/catalog").objectItems();val saved=JSONObject(prefs.getString("genres-$user","{}")?:"{}");tags=saved.keys().asSequence().associateWith{saved.getString(it)}}catch(e:CancellationException){throw e}catch(e:Exception){error=mobileOperationError(e)}finally{busy=false}}
 val seed=user+":"+java.time.LocalDate.now();val affinity=mine.groupingBy{it.optString("artist").trim().lowercase()}.eachCount();val mineIds=mine.map{it.optString("id")}.toSet()
 val ranked=catalog.distinctBy{it.optString("id")}.sortedWith(compareByDescending<JSONObject>{affinity[it.optString("artist").trim().lowercase()]?:0}.thenBy{discoveryScore(it.optString("id"),seed)})
 val choices=listOf("Для вас" to ranked.take(30),"Открытия" to ranked.filter{it.optString("id") !in mineIds}.take(30),"Плейлист дня" to ranked.take(80).sortedBy{discoveryScore(it.optString("id"),seed)}.take(30))
 Column(verticalArrangement=Arrangement.spacedBy(12.dp),modifier=Modifier.padding(horizontal=16.dp,vertical=12.dp)){
 Text("Подборки для вас",style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold)
 if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
 if(error.isNotBlank()){Text(error,color=MaterialTheme.colorScheme.error);TextButton(onClick={revision++}){Text("Повторить")}}
 Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(12.dp)){choices.forEach{choice->Column(Modifier.width(160.dp).clickable(enabled=choice.second.isNotEmpty()){selected=choice},verticalArrangement=Arrangement.spacedBy(6.dp)){
 Box(Modifier.size(160.dp).clip(RoundedCornerShape(20.dp))){Cover(api,choice.second.firstOrNull(),Modifier.fillMaxSize(),emitColor=false);Box(Modifier.matchParentSize().background(Brush.verticalGradient(listOf(Color.Transparent,Color.Black.copy(alpha=.65f)))));Text(choice.first,Modifier.align(Alignment.BottomStart).padding(12.dp),style=MaterialTheme.typography.titleLarge,color=Color.White,fontWeight=FontWeight.Bold)}
 Text("${choice.second.size} треков",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
 }}}
 Text("Жанры",style=MaterialTheme.typography.titleMedium)
 val genres=listOf("Поп","Рок","Инди","Хип-хоп","Электроника","Джаз","Метал","Фолк","Другое")
 Row(Modifier.horizontalScroll(rememberScrollState())){genres.forEach{genre->val tracks=(catalog+mine).distinctBy{it.optString("id")}.filter{tags[it.optString("id")]==genre};TextButton(enabled=tracks.isNotEmpty(),onClick={selected=genre to tracks}){Text("$genre · ${tracks.size}")}}}
 TextButton(onClick={genresOpen=!genresOpen}){Text(if(genresOpen)"Скрыть настройку жанров"else "Настроить жанры")}
 if(genresOpen){Text("Жанры сохраняются на этом устройстве для вашего аккаунта.",style=MaterialTheme.typography.bodySmall);mine.forEach{track->var menu by remember{mutableStateOf(false)};Row{Text(track.optString("title"),Modifier.weight(1f));Box{TextButton(onClick={menu=true}){Text(tags[track.optString("id")]?:"Не указан")};SocialDropdownMenu(menu,{menu=false}){(listOf("Не указан")+genres).forEach{genre->SocialDropdownMenuItem(text={Text(genre)},onClick={val id=track.optString("id");tags=if(genre=="Не указан")tags-id else tags+(id to genre);prefs.edit().putString("genres-$user",JSONObject(tags).toString()).apply();menu=false})}}}}}}
 }
 selected?.let{choice->Card{Column(Modifier.padding(12.dp)){Row{Text(choice.first,Modifier.weight(1f));TextButton(onClick={selected=null}){Text("Закрыть")}};Button(enabled=choice.second.isNotEmpty(),onClick={session.start(choice.second,0);onFull()}){Text("Слушать всё")};choice.second.forEachIndexed{i,t->TextButton(onClick={session.start(choice.second,i);onFull()}){Text(t.optString("artist")+" — "+t.optString("title"))}}}}
 }
}
