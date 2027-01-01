package com.socialnet.mobile

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import org.json.JSONObject

private fun JSONObject.profileText(key:String)=if(isNull(key))"" else optString(key)
@OptIn(ExperimentalMaterial3Api::class)
@Composable fun NativeProfile(api:SocialnetApi,username:String,onBack:()->Unit){
 androidx.activity.compose.BackHandler(onBack=onBack)
 val context=LocalContext.current;val scope=rememberCoroutineScope();val music=remember{MusicSession.get(context)}
 var writeTo by remember(api,username) { mutableStateOf<ChatContact?>(null) }
 writeTo?.let { person -> ProfileConversation(api,person) { writeTo=null } }
 var edit by remember{mutableStateOf(false)}
 var imageEdit by remember{mutableStateOf("")};var story by remember{mutableStateOf(false)}

 if(story)StoryComposer(api,onClose={story=false},onSaved={story=false})
 var user by remember(username){mutableStateOf<JSONObject?>(null)};var cover by remember(username){mutableStateOf("")}
 var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var revision by remember{mutableIntStateOf(0)};var tab by androidx.compose.runtime.saveable.rememberSaveable(username){mutableStateOf("Записи")};var details by remember{mutableStateOf(false)};var full by remember{mutableStateOf(false)}
 if(imageEdit.isNotBlank())ProfileImageEditor(api,imageEdit,onClose={imageEdit=""},onSaved={imageEdit="";revision++})
 LaunchedEffect(username,revision){busy=true;error="";try{user=api.request("/users/by-username/"+java.net.URLEncoder.encode(username,"UTF-8"));cover="";try{cover=api.request("/users/${user!!.getLong("id")}/cover").profileText("url")}catch(e:CancellationException){throw e}catch(_:Exception){}}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty()}finally{busy=false}}
 if(full)MusicFull(api,music){full=false}
 Scaffold(topBar={TopAppBar(navigationIcon={IconButton(onClick=onBack){Icon(Icons.AutoMirrored.Outlined.ArrowBack,"Назад")}},title={Text("Профиль")},actions={IconButton(onClick={revision++},enabled=!busy){Icon(Icons.Outlined.Refresh,"Обновить")}})},bottomBar={MusicMini(api,music){full=true}}){padding->Column(Modifier.padding(padding).fillMaxSize()){
 if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
 if(error.isNotBlank() && user==null) MangoStatus("Профиль недоступен",error){revision++} else if(error.isNotBlank())Text(error,Modifier.padding(16.dp),color=MaterialTheme.colorScheme.error)
 val u=user
 if(u!=null){val id=u.getLong("id");val rel=u.optJSONObject("relationship")?:JSONObject();val status=rel.optString("status");val name="${u.profileText("first_name")} ${u.profileText("last_name")}".trim().ifBlank{username}
 val header:@Composable ()->Unit={Column(Modifier.fillMaxWidth()){
 Box(Modifier.fillMaxWidth().height(224.dp)){
 Box(Modifier.fillMaxWidth().height(180.dp).background(Brush.linearGradient(listOf(
     MaterialTheme.colorScheme.primaryContainer, MaterialTheme.colorScheme.primary.copy(alpha=.36f),
     MaterialTheme.colorScheme.secondaryContainer)))){if(cover.isNotBlank())RemoteArtwork(api,cover,Modifier.fillMaxSize())}
 Box(Modifier.align(Alignment.BottomCenter).size(112.dp).background(MaterialTheme.colorScheme.surface,CircleShape).padding(4.dp).clip(CircleShape),contentAlignment=Alignment.Center){if(u.profileText("avatar_url").isNotBlank())RemoteArtwork(api,u.profileText("avatar_url"),Modifier.fillMaxSize())else Icon(Icons.Outlined.Person,null,Modifier.size(64.dp),tint=MaterialTheme.colorScheme.primary)}
 }
 Column(Modifier.fillMaxWidth().padding(horizontal=20.dp,vertical=12.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(8.dp)){
 Text(name,style=MaterialTheme.typography.headlineSmall,textAlign=androidx.compose.ui.text.style.TextAlign.Center)
 AccountBadges(api,id)
 ProfileMusicStatus(api,id,music,status=="self"){full=true}
 Text("@$username"+if(u.optJSONObject("presence")?.optBoolean("online")==true)" · в сети"else "",color=MaterialTheme.colorScheme.onSurfaceVariant)
 if(u.profileText("status_text").isNotBlank())Text(u.profileText("status_text"),textAlign=androidx.compose.ui.text.style.TextAlign.Center)
 if(u.profileText("about").isNotBlank())Text(u.profileText("about"),style=MaterialTheme.typography.bodyMedium,textAlign=androidx.compose.ui.text.style.TextAlign.Center,maxLines=2,overflow=TextOverflow.Ellipsis)
 if(u.profileText("city").isNotBlank())Text(u.profileText("city"),color=MaterialTheme.colorScheme.onSurfaceVariant)
 TextButton(onClick={details=true}){Icon(Icons.Outlined.Info,null,Modifier.size(18.dp));Spacer(Modifier.width(6.dp));Text("Информация о профиле")}
 if(status=="self"){
 var appearanceMenu by remember{mutableStateOf(false)}
 Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp)){
  FilledTonalButton(onClick={edit=true},modifier=Modifier.weight(1f)){Icon(Icons.Outlined.Edit,null,Modifier.size(18.dp));Spacer(Modifier.width(8.dp));Text("Редактировать профиль")}
  Box{OutlinedIconButton(onClick={appearanceMenu=true}){Icon(Icons.Outlined.MoreHoriz,"Действия с профилем")};SocialDropdownMenu(expanded=appearanceMenu,onDismissRequest={appearanceMenu=false}){
   SocialDropdownMenuItem(text={Text("Изменить фото")},leadingIcon={Icon(Icons.Outlined.Person,null)},onClick={appearanceMenu=false;imageEdit="avatar"})
   SocialDropdownMenuItem(text={Text("Изменить обложку")},leadingIcon={Icon(Icons.Outlined.Image,null)},onClick={appearanceMenu=false;imageEdit="cover"})
   SocialDropdownMenuItem(text={Text("Добавить историю")},leadingIcon={Icon(Icons.Outlined.AddCircleOutline,null)},onClick={appearanceMenu=false;story=true})
  }}
 }
 }
 if(status!="self")Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
 Button(modifier=Modifier.weight(1f),enabled=!busy,onClick={busy=true;scope.launch{try{if(status in listOf("none","request_received"))api.request("/users/$id/friend",JSONObject())else api.update("/users/$id/friend",JSONObject(),"DELETE");revision++}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty()}finally{busy=false}}}){Text(when(status){"friends"->"Удалить из друзей";"request_sent"->"Отменить заявку";"request_received"->"Принять заявку";else->"Добавить в друзья"})}
 if(rel.optBoolean("can_write"))FilledTonalIconButton(onClick={writeTo=u.toContact()}){Icon(Icons.Outlined.ChatBubbleOutline,"Написать")}
 }
 }
 if(status!="self") CoinActionButton(api,CoinAction.Person(id,u.optString("username",username)),enabled=!busy)
 TextButton(onClick={openSection(context,"digital?author=$id")}){Text(if(status=="self")"Мои материалы и подписки" else "Материалы автора")}
 val tabs=if(status=="self")listOf("Записи","Фото","Музыка","Друзья","Видео")else listOf("Записи","Музыка","Друзья","Видео")
 SocialTabs(tabs,tabs.indexOf(tab).coerceAtLeast(0)){tab=tabs[it]}
 HorizontalDivider()
 }}
 if(edit)ProfileEditDialog(api,u,onClose={edit=false},onSaved={edit=false;revision++})
 if(details)AlertDialog(onDismissRequest={details=false},icon={Icon(Icons.Outlined.Person,null)},title={Text("О профиле")},text={Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(16.dp)){
  Column(verticalArrangement=Arrangement.spacedBy(4.dp)){Text(name,style=MaterialTheme.typography.titleLarge,color=MaterialTheme.colorScheme.onSurface);Text("@$username",color=MaterialTheme.colorScheme.primary)}
  if(u.profileText("city").isNotBlank())Surface(shape=RoundedCornerShape(16.dp),color=MaterialTheme.colorScheme.surfaceContainerHigh,modifier=Modifier.fillMaxWidth()){Row(Modifier.padding(16.dp),horizontalArrangement=Arrangement.spacedBy(12.dp),verticalAlignment=Alignment.CenterVertically){Icon(Icons.Outlined.LocationOn,null);Column{Text("Город",style=MaterialTheme.typography.labelSmall);Text(u.profileText("city"),style=MaterialTheme.typography.bodyLarge)}}}
  Column(verticalArrangement=Arrangement.spacedBy(6.dp)){Text("О себе",style=MaterialTheme.typography.labelLarge);Text(u.profileText("about").ifBlank{"Пока не заполнено"},style=MaterialTheme.typography.bodyMedium)}
  VisibleProfileFields(api,id)
 }},confirmButton={TextButton(onClick={details=false}){Text("Готово")}})
 if(tab=="Записи"){key(id){NativeFeed(api,authorId=id,ownWall=status=="self",header=header)}}else if(tab=="Фото"&&status=="self"){key(id){ProfilePhotoCollection(api,header)}}else{key(id,tab){ProfileCollection(api,id,when(tab){"Музыка"->1;"Друзья"->2;else->3},header,music)}}
 }else if(!busy&&error.isBlank())Text("Профиль недоступен",Modifier.padding(16.dp))
 }}
}
@Composable private fun ProfileCollection(api:SocialnetApi,id:Long,tab:Int,header:@Composable ()->Unit,music:MusicSession){
 var video by remember{mutableStateOf<JSONObject?>(null)};video?.let{VideoDetail(api,it){video=null}}
 val context=LocalContext.current;val scope=rememberCoroutineScope();var rows by remember{mutableStateOf(emptyList<JSONObject>())};var cursor by remember{mutableStateOf<String?>(null)};var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")}
 suspend fun load(reset:Boolean){busy=true;error="";try{val path="/users/$id/"+when(tab){1->"music";3->"videos";else->"friends"};val page=api.request(path+"?limit=30"+if(!reset&&cursor!=null)(if(tab==2)"&after="else "&before=")+cursor else "");rows=((if(reset)emptyList()else rows)+page.objectItems()).distinctBy{it.optString("id")};cursor=if(page.isNull("next_cursor"))null else page.optString("next_cursor").ifBlank{null}}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty()}finally{busy=false}}
 LaunchedEffect(id,tab){load(true)}
 LazyColumn(Modifier.fillMaxSize()){
 item{header()};if(busy)item{LinearProgressIndicator(Modifier.fillMaxWidth())}
 if(error.isNotBlank())item{Column(Modifier.padding(16.dp)){Text(error,color=MaterialTheme.colorScheme.error);TextButton(onClick={scope.launch{load(rows.isEmpty())}},enabled=!busy){Text("Повторить")}}}
 if(rows.isEmpty()&&!busy&&error.isBlank())item{Text(when(tab){1->"Музыки пока нет";3->"Видео пока нет";else->"Список друзей пуст"},Modifier.padding(24.dp))}
 itemsIndexed(rows,key={_,x->x.optString("id")}){i,x->val active=music.current?.optString("id")==x.optString("id");ListItem(headlineContent={Text(if(tab!=2)x.profileText("title")else "${x.profileText("first_name")} ${x.profileText("last_name")}",maxLines=1,overflow=TextOverflow.Ellipsis)},supportingContent={Text(if(tab==3)x.profileText("status")else if(tab==1)x.profileText("artist")else "@${x.profileText("username")}")},leadingContent={if(tab==3)Icon(Icons.Outlined.PlayCircleOutline,null)else if(tab==1)Icon(if(active&&music.playing)Icons.Outlined.PauseCircleOutline else Icons.Outlined.PlayCircleOutline,null,tint=MaterialTheme.colorScheme.primary)else if(x.profileText("avatar_url").isNotBlank())RemoteArtwork(api,x.profileText("avatar_url"),Modifier.size(48.dp).clip(CircleShape))else Icon(Icons.Outlined.AccountCircle,null,Modifier.size(48.dp))},modifier=Modifier.clickable(enabled=tab!=3||x.profileText("status")=="ready"){if(tab==3){video=x}else if(tab==1){if(active)music.toggle()else music.start(rows,i)}else openSection(context,"u/${x.profileText("username")}")})}
 if(cursor!=null)item{TextButton(onClick={scope.launch{load(false)}},enabled=!busy){Text("Показать ещё")}}
 }
}

@Composable private fun ProfileEditDialog(api:SocialnetApi,user:JSONObject,onClose:()->Unit,onSaved:()->Unit){
 val context=LocalContext.current
 var privacy by remember { mutableStateOf(false) }
 val fields=listOf(Triple("first_name","Имя",64),Triple("last_name","Фамилия",64),Triple("status_text","Статус",140),Triple("city","Город",64),Triple("about","О себе",1000))
 var values by remember{mutableStateOf(fields.associate{it.first to user.profileText(it.first)})};var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};val scope=rememberCoroutineScope()
 AlertDialog(onDismissRequest={if(!busy)onClose()},title={Text("Редактировать профиль")},text={Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(8.dp)){
 fields.forEach{(key,label,limit)->SocialTextField(values[key].orEmpty(),{if(it.length<=limit)values=values+(key to it)},label={Text(label)},enabled=!busy,singleLine=key!="about",modifier=Modifier.fillMaxWidth())}
 TextButton(enabled=!busy,onClick={privacy=true}){Text("Приватность профиля")}
 TextButton(enabled=!busy,onClick={openSection(context,"edit")}){Text("Расширенная анкета")}
 if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
 }},confirmButton={TextButton(enabled=!busy&&values["first_name"].orEmpty().isNotBlank(),onClick={busy=true;scope.launch{try{val body=JSONObject();values.forEach{(key,value)->body.put(key,value.trim())};api.update("/users/me",body,"PATCH");onSaved()}catch(e:CancellationException){throw e}catch(e:Exception){error=if(e is ApiFailure&&e.status==428)"Подтвердите актуальные условия в аккаунте."else e.message.orEmpty()}finally{busy=false}}}){Text(if(busy)"Сохранение…"else "Сохранить")}},dismissButton={TextButton(enabled=!busy,onClick=onClose){Text("Отмена")}})
 if(privacy) androidx.compose.ui.window.Dialog(onDismissRequest={privacy=false}) {
  Surface(shape=MaterialTheme.shapes.extraLarge) {
   Column(Modifier.fillMaxWidth().heightIn(max=600.dp)) {
    Box(Modifier.weight(1f)) {
     NativeSettings(api,onBack={privacy=false},onLogout={privacy=false},privacyOnly=true)
    }
    TextButton(onClick={privacy=false},modifier=Modifier.align(androidx.compose.ui.Alignment.End).padding(8.dp)){Text("Готово")}
   }
  }
 }
}

@Composable
private fun ProfileMusicStatus(api: SocialnetApi, owner: Long, music: MusicSession, self: Boolean, open: () -> Unit) {
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val scope = rememberCoroutineScope()
    var track by remember(api,owner) { mutableStateOf<JSONObject?>(null) }
    var busy by remember(api,owner) { mutableStateOf(false) }
    var error by remember(api,owner) { mutableStateOf("") }
    LaunchedEffect(api,owner,lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            try {
                while (true) {
                    track = try {
                        api.request("/music/listen/$owner?status=1", allowOffline=false).optJSONObject("status")
                    } catch (e: CancellationException) { throw e } catch (_: Exception) { null }
                    delay(10_000)
                }
            } finally { track = null }
        }
    }
    track?.let { now ->
        val title = listOf(now.optString("artist"),now.optString("title")).filter { it.isNotBlank() }.joinToString(" — ")
        Surface(onClick = {
            val id = now.getString("id")
            if (music.current?.optString("id") == id) open()
            else scope.launch {
                busy = true
                try {
                    val resolved = api.request("/tracks/$id",allowOffline=false)
                    if (track?.optString("id") == id) {
                        music.start(listOf(resolved),0,source="Музыка профиля")
                        open()
                    }
                } catch (e: CancellationException) { throw e } catch (e: Exception) {
                    error = mobileOperationError(e)
                } finally { busy = false }
            }
        }, enabled = !busy, shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.secondaryContainer) {
            Row(Modifier.padding(horizontal=14.dp,vertical=10.dp),verticalAlignment=Alignment.CenterVertically) {
                Icon(Icons.Outlined.PlayCircleOutline,"Слушать")
                Column(Modifier.padding(start=10.dp)) {
                    Text("Сейчас играет", style = MaterialTheme.typography.labelSmall)
                    Text(title,maxLines=1,overflow=TextOverflow.Ellipsis)
                }
            }
        }
        if (error.isNotEmpty()) Text(error,style=MaterialTheme.typography.bodySmall)
    }
    if (self) ListenControls(api,music,profile=true)
}

@Composable
internal fun ProfileConversation(api: SocialnetApi, person: ChatContact, close: () -> Unit) {
    val context = LocalContext.current
    var owner by remember(person) { mutableLongStateOf(0L) }
    var failure by remember(person) { mutableStateOf("") }
    fun openConversation(id: Long) {
        if (id<=0L || owner<=0L || MobileSync.get(context).api !== api) return
        context.startActivity(android.content.Intent(context, MainActivity::class.java)
            .setAction(MainActivity.OPEN_CONVERSATION)
            .putExtra("owner",owner).putExtra("conversation",id)
            .addFlags(android.content.Intent.FLAG_ACTIVITY_CLEAR_TOP or android.content.Intent.FLAG_ACTIVITY_SINGLE_TOP))
        close()
    }
    LaunchedEffect(api, person.id) {
        try {
            val sync = MobileSync.get(context)
            val cache = sync.cached()
            val current = cache.getJSONObject("user").getLong("id")
            check(current>0 && sync.api===api && api.hasSession())
            val conversation = cache.optJSONObject("chats")?.objectItems()?.firstOrNull {
                it.optJSONObject("peer")?.optLong("id")==person.id
            }
            owner=current
            if (conversation!=null) openConversation(conversation.getLong("id"))
        } catch(e:kotlinx.coroutines.CancellationException) { throw e }
        catch(_:Exception) { failure="Не удалось открыть чат. Проверьте вход в аккаунт." }
    }
    if(failure.isNotBlank()) AlertDialog(onDismissRequest=close,text={Text(failure)},
        confirmButton={TextButton(close){Text("Закрыть")}})
    else if(owner>0) DirectMessageDialog(api,person,close=close,open=::openConversation)
}
