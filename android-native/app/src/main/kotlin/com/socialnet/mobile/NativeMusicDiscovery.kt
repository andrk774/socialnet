package com.socialnet.mobile
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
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
@OptIn(ExperimentalMaterial3Api::class)
@Composable internal fun NativeMusicDiscovery(
 api:SocialnetApi, mine:List<JSONObject>, session:MusicSession,
 onTracks:()->Unit, onPlaylists:()->Unit, onDownloads:()->Unit, onFull:()->Unit
){
 val context=LocalContext.current
 var catalog by remember{mutableStateOf(emptyList<JSONObject>())};var user by remember{mutableStateOf("")};var error by remember{mutableStateOf("")};var busy by remember{mutableStateOf(true)};var revision by remember{mutableIntStateOf(0)}
 var selected by remember{mutableStateOf<Pair<String,List<JSONObject>>?>(null)};var genresOpen by remember{mutableStateOf(false)}
 var tags by remember{mutableStateOf<Map<String,String>>(emptyMap())}
 val prefs=context.getSharedPreferences("music-discovery",0)
 var mode by remember { mutableStateOf(MixMode.BLEND) }
 var recent by remember { mutableStateOf(emptyList<JSONObject>()) }
 var hidden by remember { mutableStateOf(emptySet<String>()) }
 var subscriptions by remember { mutableStateOf(emptySet<String>()) }
 var accountGenres by remember { mutableStateOf(emptyMap<String,String>()) }
 LaunchedEffect(revision,musicPreferenceRevision.intValue) {
  busy=true
  error=""
  try {
   user=api.request("/users/me").getLong("id").toString()
   mode=MixMode.entries.firstOrNull { it.name==prefs.getString("mix-mode-$user",null) } ?: MixMode.BLEND
   val saved=JSONObject(prefs.getString("genres-$user","{}")?:"{}")
   tags=saved.keys().asSequence().associateWith{saved.getString(it)}
   val preferences=api.request("/music/preferences")
   subscriptions=preferences.optJSONArray("subscriptions")?.let { names ->
    (0 until names.length()).mapTo(mutableSetOf()) { names.optString(it) }
   }.orEmpty()
   accountGenres=preferences.optJSONObject("genres")?.let { genres ->
    genres.keys().asSequence().associateWith { genres.optString(it) }
   }.orEmpty()
   recent=preferences.objectItems("recent").distinctBy { it.optString("id") }
   hidden=preferences.optJSONArray("hidden")?.let { ids ->
    (0 until ids.length()).mapTo(mutableSetOf()) { ids.optString(it) }
   }.orEmpty()
   catalog=api.request("/music/catalog").objectItems()
  }catch(e:CancellationException){throw e}
  catch(e:Exception){error=mobileOperationError(e)}
  finally{busy=false}
 }
 val seed=user+":"+java.time.LocalDate.now()
 val suggestions=remember(mine,catalog,recent,subscriptions,accountGenres,tags,hidden,seed) {
  musicSuggestions(catalog,mine,recent,subscriptions,accountGenres+tags,hidden,seed,
   id={it.optString("id")},artist={it.optString("artist")},inLibrary={it.optBoolean("in_my_music")})
 }
 val ranked=suggestions.forYou
 val mix=remember(mine,suggestions,hidden,mode){
  mixPool(mine,suggestions.discoveries,hidden,mode){it.optString("id")}
 }
 val moods = listOf(
  "Для отдыха" to "chill|acoustic|акустик|relax|lounge|джаз|jazz|lo[ -]?fi|спокой|колыбель",
  "Для тренировки" to "workout|energy|метал|рок|rock|metal|hardstyle|спорт|драйв",
  "Для танцев" to "dance|remix|ремикс|танц|дискотек|house|disco|клубн|электроника",
  "Для концентрации" to "instrumental|инструментал|классик|piano|пианино|сонат|ambient|эмбиент"
 ).map { (title,pattern) ->
  val test=Regex(pattern,RegexOption.IGNORE_CASE)
  title to ranked.filter{t->
   val id=t.optString("id")
   test.containsMatchIn(t.optString("title")+" "+(tags[id]?:accountGenres[id].orEmpty()))
  }.take(30)
 }
 val choices=(moods+listOf(
  stringResource(R.string.library_for_you) to ranked.take(30),
  stringResource(R.string.library_discoveries) to suggestions.discoveries.take(30),
  stringResource(R.string.library_daily) to ranked.take(80).sortedBy{discoveryScore(it.optString("id"),seed)}.take(30)
 )).filter{it.second.isNotEmpty()}
 val recentTitle=stringResource(R.string.library_recent)
 Column(verticalArrangement=Arrangement.spacedBy(16.dp)){
  MusicMixHeader(mode,!busy&&error.isBlank()&&mix.isNotEmpty(),!busy,user.isNotBlank(),onMode={
   mode=it
   prefs.edit().putString("mix-mode-$user",it.name).apply()
  },onPlay={session.start(mix.shuffled(),0,source=context.getString(when(mode){MixMode.BLEND->R.string.player_personal_mix;MixMode.SAVED->R.string.player_saved_mix;MixMode.DISCOVER->R.string.library_discoveries}));onFull()})
  if (session.radioActive || mix.size > 1) {
   OutlinedButton(
    enabled=session.radioActive || (!busy && error.isBlank()),
    modifier=Modifier.fillMaxWidth(),
    onClick={ if(session.radioActive) session.stopRadio() else { session.startRadio(mix); onFull() } }
   ) { Text(if(session.radioActive) "Не добавлять новые треки" else "Непрерывный микс") }
  }
  MusicShortcuts(api,mine,recent,session.downloads,onTracks,{selected=recentTitle to recent},onPlaylists,onDownloads)
 }
 Column(verticalArrangement=Arrangement.spacedBy(12.dp),modifier=Modifier.padding(horizontal=16.dp,vertical=12.dp)){
 MusicInsights(api,user,session,onFull)
 if (user.isNotEmpty()) MusicConcerts(api,user)
 if(choices.isNotEmpty()){
  Text(stringResource(R.string.library_picks),style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold)
  Text(stringResource(R.string.music_insights_about_picks),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
 }
 if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
 if(error.isNotBlank()){Text(error,color=MaterialTheme.colorScheme.error);TextButton(onClick={revision++}){Text(stringResource(R.string.library_retry))}}
 Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(12.dp)){choices.forEach{choice->Column(Modifier.width(160.dp).clickable(enabled=choice.second.isNotEmpty()){selected=choice},verticalArrangement=Arrangement.spacedBy(6.dp)){
 Box(Modifier.size(160.dp).clip(RoundedCornerShape(20.dp))){Cover(api,choice.second.firstOrNull(),Modifier.fillMaxSize(),emitColor=false);Box(Modifier.matchParentSize().background(Brush.verticalGradient(listOf(Color.Transparent,Color.Black.copy(alpha=.65f)))));Text(choice.first,Modifier.align(Alignment.BottomStart).padding(12.dp),style=MaterialTheme.typography.titleLarge,color=Color.White,fontWeight=FontWeight.Bold)}
 Text(stringResource(R.string.library_count,choice.second.size),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
 }}}
 Text("Жанры",style=MaterialTheme.typography.titleMedium)
 val genres=listOf("Поп","Рок","Инди","Хип-хоп","Электроника","Джаз","Метал","Фолк","Другое")
 Row(Modifier.horizontalScroll(rememberScrollState())){genres.forEach{genre->val tracks=(catalog+mine).distinctBy{it.optString("id")}.filter{it.optString("id") !in hidden && tags[it.optString("id")]==genre};TextButton(enabled=tracks.isNotEmpty(),onClick={selected=genre to tracks}){Text("$genre · ${tracks.size}")}}}
 TextButton(onClick={genresOpen=!genresOpen}){Text(if(genresOpen)"Скрыть настройку жанров"else "Настроить жанры")}
 if(genresOpen){Text("Жанры сохраняются на этом устройстве для вашего аккаунта.",style=MaterialTheme.typography.bodySmall);mine.forEach{track->var menu by remember{mutableStateOf(false)};Row{Text(track.optString("title"),Modifier.weight(1f));Box{TextButton(onClick={menu=true}){Text(tags[track.optString("id")]?:"Не указан")};SocialDropdownMenu(menu,{menu=false}){(listOf("Не указан")+genres).forEach{genre->SocialDropdownMenuItem(text={Text(genre)},onClick={val id=track.optString("id");tags=if(genre=="Не указан")tags-id else tags+(id to genre);prefs.edit().putString("genres-$user",JSONObject(tags).toString()).apply();menu=false})}}}}}}
 }
 selected?.let { (title, songs) ->
  ModalBottomSheet(onDismissRequest={selected=null}) {
   Row(Modifier.fillMaxWidth().padding(horizontal=16.dp),verticalAlignment=Alignment.CenterVertically) {
    Text(title,Modifier.weight(1f),style=MaterialTheme.typography.titleLarge)
    TextButton(onClick={selected=null;session.start(songs,0,source=title);onFull()}){Text(stringResource(R.string.library_play_all))}
   }
   LazyColumn(Modifier.fillMaxWidth(),contentPadding=PaddingValues(bottom=20.dp)) {
    itemsIndexed(songs,key={_,t->t.getString("id")}) { index,t ->
     ListItem(
      headlineContent={Text(t.optString("title"))},
      supportingContent={Text(t.optString("artist"))},
      leadingContent={Cover(api,t,Modifier.size(48.dp).clip(RoundedCornerShape(10.dp)),emitColor=false)},
      modifier=Modifier.clickable{selected=null;session.start(songs,index,source=title);onFull()}
     )
    }
   }
  }
 }
}

@Composable private fun MusicConcerts(api: SocialnetApi, owner: String) {
 var open by remember(owner) { mutableStateOf(false) }
 var items by remember(owner) { mutableStateOf<List<JSONObject>?>(null) }
 var error by remember(owner) { mutableStateOf("") }
 OutlinedButton(onClick = { open = !open }) { Text(if(open) "Скрыть афишу" else "Моя афиша концертов") }
 if(!open)return
 LaunchedEffect(owner) {
  error = ""
  items = null
  try {
   items = api.request("/music/concerts", allowOffline=false).objectItems().filter {
    it.optString("date") >= java.time.LocalDate.now().toString()
   }
  } catch(e: CancellationException) { throw e }
  catch(e: Exception) { error = mobileOperationError(e) }
 }
 Text("Анонсы по вашей библиотеке и подпискам от авторов загрузок", style=MaterialTheme.typography.bodySmall)
 if(error.isNotBlank()) Text(error, color=MaterialTheme.colorScheme.error)
 else if(items==null) LinearProgressIndicator(Modifier.fillMaxWidth())
 else if(items.isNullOrEmpty()) Text("Ближайших концертов пока нет.")
 else items.orEmpty().forEach {
  Text(it.optString("artist")+" · "+it.optString("date")+"\n"+it.optString("place")+" · "+it.optString("venue"))
 }
}
