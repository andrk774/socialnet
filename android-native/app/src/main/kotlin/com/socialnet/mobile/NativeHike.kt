package com.socialnet.mobile

import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import org.json.JSONObject

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun NativeHike(api:SocialnetApi,section:String,onBack:()->Unit) {
    val context=LocalContext.current
    val sync=MobileSync.get(context)
    val action=rememberAtlasAction()
    var id by remember(api,section){mutableLongStateOf(section.substringBefore('?').substringAfter('/').substringBefore('/').toLongOrNull()?:0L)}
    var editing by remember(api,section){mutableStateOf(section=="hikes/new")}
    var event by remember(api,id){mutableStateOf<JSONObject?>(null)}
    var me by remember(api,id){mutableLongStateOf(0L)}
    var admin by remember(api,id){mutableStateOf(false)}
    var panel by remember(api,id){mutableIntStateOf(if(section.endsWith("/print"))3 else 0)}
    var remove by remember{mutableStateOf(false)}
    var revision by remember{mutableIntStateOf(0)}
    val close:()->Unit={if(editing&&id>0)editing=false else onBack()}
    BackHandler(onBack=close)
    val path="/events/"+id
    suspend fun reload() {
        if(id<=0L)return
        val current=api.request(path,allowOffline=false)
        me=sync.withTrails(api){it.owner}
        admin=current.optLong("creator_id")==me && me>0
        val slug=current.optJSONObject("community")?.optString("slug")
        if(!admin&&!slug.isNullOrBlank()) {
            try {
                val c=api.request("/communities/by-slug/"+android.net.Uri.encode(slug),allowOffline=false)
                admin=c.optString("my_role") in listOf("owner","admin")
            }catch(e:CancellationException){throw e}
            catch(_:Exception){admin=false}
        }
        event=current
    }
    LaunchedEffect(api,id,revision){if(id>0L)action.execute{reload()}}
    val data=event
    Scaffold(topBar={
        TopAppBar(title={Text(when {
            id==0L -> "Новый поход"
            editing -> "Изменить событие"
            data?.optString("kind")=="hike" -> "Поход"
            else -> "Событие"
        })},navigationIcon={IconButton(close){Icon(Icons.AutoMirrored.Outlined.ArrowBack,"Назад")}},
            actions={
                if(!editing && admin && data!=null) TextButton({editing=true},enabled=!action.busy){Text("Изменить")}
                if(!editing) TextButton({revision++},enabled=!action.busy){Text("Обновить")}
            })
    }) { insets ->
        Column(Modifier.padding(insets).consumeWindowInsets(insets).padding(horizontal=16.dp).fillMaxSize()) {
            action.Feedback()
            when {
                editing -> HikeEditor(api,data){saved->id=saved;editing=false;revision++}
                data!=null -> {
                    Text(data.optString("title"),style=MaterialTheme.typography.titleLarge,maxLines=2)
                    AtlasChips(listOf("О событии","Участники","Подвоз","QR и файлы"),panel){panel=it}
                    when(panel) {
                        0 -> Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom=24.dp),
                            verticalArrangement=Arrangement.spacedBy(10.dp)) {
                            Text(localTravelTime(data.optString("starts_at"))+
                                if(data.isNull("ends_at"))"" else " — "+localTravelTime(data.optString("ends_at")),
                                style=MaterialTheme.typography.titleMedium)
                            val place=data.optString("place")
                            val meeting=data.optString("meeting_point")
                            if(place.isNotBlank())Text(place)
                            if(meeting.isNotBlank())Text("Сбор · "+meeting)
                            if(!data.isNull("difficulty"))Text("Сложность · "+data.optInt("difficulty")+" из 5")
                            data.optJSONObject("community")?.let { c ->
                                TextButton({openSection(context,"c/"+c.optString("slug"))}){Text(c.optString("name"))}
                            }
                            data.objectItems("notices").forEach { notice ->
                                Card(colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.errorContainer)) {
                                    Column(Modifier.padding(14.dp)) {
                                        Text(notice.optString("title"),style=MaterialTheme.typography.titleMedium)
                                        Text(notice.optString("body"))
                                    }
                                }
                            }
                            Text("Идут "+data.optInt("going_count")+(if(data.isNull("capacity"))"" else " из "+data.optInt("capacity"))+
                                " · ждут "+data.optInt("waitlist_count"))
                            HikeParticipation(api,data,section.endsWith("?from=qr"),me==data.optLong("creator_id")){reload()}
                            val chat=data.optLong("chat_id")
                            if(chat>0 && me>0)FilledTonalButton({
                                if(sync.api===api)context.startActivity(Intent(context,MainActivity::class.java)
                                    .setAction(MainActivity.OPEN_CONVERSATION).putExtra("owner",me).putExtra("conversation",chat)
                                    .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP))
                            }){Text("Чат похода")}
                            if(!data.isNull("control_at"))HikeContacts(api,data,admin){reload()}
                            HikeReminder(api,path)
                            if(data.optString("description").isNotBlank())Text(data.optString("description"))
                            if(data.optString("gear").isNotBlank()) {
                                Text("Снаряжение",style=MaterialTheme.typography.titleMedium)
                                Text(data.optString("gear"))
                            }
                            videoKey(data.optString("route_id"))?.let { routeID ->
                                HikeTrail(api,routeID)
                            }
                            if(data.optBoolean("can_review")) HikeReview(api,data){reload()}
                            if(admin) TextButton({remove=true},enabled=!action.busy){Text("Удалить событие",color=MaterialTheme.colorScheme.error)}
                        }
                        1 -> HikeMembers(api,data,admin){reload()}
                        2 -> TravelBoard(api,"rides",id)
                        3 -> HikeMaterials(api,data,admin)
                    }
                }
                action.failed -> TextButton({revision++}){Text("Повторить загрузку")}
            }
        }
    }
    if(remove)AlertDialog(onDismissRequest={remove=false},title={Text("Удалить событие?")},
        text={Text("Карточка события станет недоступна всем участникам.")},
        confirmButton={TextButton({remove=false;action.run{api.update(path,JSONObject(),"DELETE");onBack()}}){Text("Удалить")}},
        dismissButton={TextButton({remove=false}){Text("Отмена")}})
}

@Composable
private fun HikeParticipation(api:SocialnetApi,data:JSONObject,qr:Boolean,organizer:Boolean,update:suspend ()->Unit) {
    val path="/events/"+data.getLong("id")+"/rsvp"
    val status=if(data.isNull("my_status"))"" else data.optString("my_status")
    val action=rememberAtlasAction()
    var note by remember{mutableStateOf("")}
    var cancel by remember{mutableStateOf(false)}
    val full=!data.isNull("capacity") && data.optInt("going_count")>=data.optInt("capacity")
    val approval=data.optBoolean("approval")
    fun respond(value:String) {
        action.run {
            val body=JSONObject().put("status",value).put("note",note.trim())
            if(qr)body.put("source","qr")
            api.request(path,body)
            update()
        }
    }
    if(status.isNotBlank())Text(when(status){
        "pending"->"Заявка ждёт одобрения"
        "waitlist"->"Место в очереди · "+data.optInt("my_waitlist_position")
        "going"->"Вы участвуете"
        else->"Вы отметили интерес"
    },color=MaterialTheme.colorScheme.primary)
    if(!organizer && (status.isBlank()||status=="maybe")) {
        if(approval)OutlinedTextField(note,{note=it.take(500)},Modifier.fillMaxWidth(),label={Text("Опыт и снаряжение для организатора")})
        Row(Modifier.horizontalScroll(rememberScrollState())) {
            Button({respond("going")},enabled=!action.busy){Text(when{approval->"Подать заявку";full->"Встать в очередь";else->"Я иду"})}
            if(status.isBlank())TextButton({respond("maybe")},enabled=!action.busy){Text("Возможно, пойду")}
        }
    }
    if(!organizer&&status.isNotBlank()) TextButton({cancel=true},enabled=!action.busy){Text(if(status=="going")"Отказаться от участия" else "Отозвать отклик")}
    if(cancel) AlertDialog(onDismissRequest={cancel=false},title={Text("Отменить участие?")},
        text={Text("Свободное место сможет занять другой участник.")},
        confirmButton={TextButton({cancel=false;action.run{api.update(path,JSONObject(),"DELETE");update()}}){Text("Подтвердить")}},
        dismissButton={TextButton({cancel=false}){Text("Назад")}})
    action.Feedback()
}

@Composable
private fun HikeReminder(api:SocialnetApi,path:String) {
    val action=rememberAtlasAction()
    var minutes by remember{mutableIntStateOf(-1)}
    val values=listOf(0,15,30,60,180,1440,10080)
    LaunchedEffect(api,path){action.execute{minutes=api.request(path+"/reminder",allowOffline=false).getInt("minutes")}}
    Text(if(minutes<1)"Напомнить о событии" else "Напоминание за "+minutes+" мин",style=MaterialTheme.typography.titleMedium)
    AtlasChips(listOf("Выкл.","15 мин","30 мин","Час","3 часа","Сутки","Неделя"),values.indexOf(minutes)){i->
        action.run{minutes=api.update(path+"/reminder",JSONObject().put("minutes",values[i])).getInt("minutes")}
    }
    action.Feedback()
}

@Composable
private fun HikeReview(api:SocialnetApi,data:JSONObject,update:suspend ()->Unit) {
    val previous=data.optJSONObject("my_review")
    val action=rememberAtlasAction()
    val path="/events/"+data.getLong("id")+"/review"
    var stars by remember(previous){mutableIntStateOf(previous?.optInt("rating")?:0)}
    var note by remember(previous){mutableStateOf(previous?.optString("text").orEmpty())}
    Text("Как прошёл поход?",style=MaterialTheme.typography.titleMedium)
    AtlasChips((1..5).map{"★ "+it},stars-1){stars=it+1}
    OutlinedTextField(note,{note=it.take(2000)},Modifier.fillMaxWidth(),label={Text("Отзыв об организаторе")})
    Row {
        Button({action.run{api.request(path,JSONObject().put("rating",stars).put("text",note.trim()));update()}},
            enabled=!action.busy&&stars>0){Text("Сохранить отзыв")}
        if(previous!=null)TextButton({action.run{api.update(path,JSONObject(),"DELETE");update()}},enabled=!action.busy){Text("Удалить")}
    }
    action.Feedback()
}

@Composable
private fun HikeTrail(api:SocialnetApi,routeID:String) {
    val context=LocalContext.current
    val action=rememberAtlasAction()
    var route by remember(routeID){mutableStateOf<JSONObject?>(null)}
    LaunchedEffect(api,routeID){action.execute{route=api.request("/routes/"+routeID,allowOffline=false)}}
    action.Feedback()
    route?.let { r ->
        val lines=remember(r){r.atlasLines()}
        val center=remember(r){fitAtlas(lines.flatten())}
        AtlasMap(api,center,lines=lines){openSection(context,"routes/"+routeID)}
        AtlasProfile(r)
    }
    TextButton({openSection(context,"routes/"+routeID)}){Text("Маршрут и погода →")}
}
