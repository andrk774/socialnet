package com.socialnet.mobile

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import org.json.JSONObject

@Composable
internal fun HikeMembers(api:SocialnetApi,event:JSONObject,admin:Boolean,update:suspend ()->Unit) {
    val context=LocalContext.current
    val path="/events/"+event.getLong("id")
    var tab by remember{mutableIntStateOf(0)}
    val statuses=listOf("going","maybe","waitlist","pending")
    val labels=listOf("Идут","Возможно","Очередь","Заявки").mapIndexed{i,label->
        label+" · "+event.optInt(statuses[i]+"_count")
    }
    AtlasChips(if(admin)labels else labels.take(3),tab){tab=it}
    key(tab) {
        val action=rememberAtlasAction()
        var rows by remember{mutableStateOf(emptyList<JSONObject>())}
        var next by remember{mutableStateOf<String?>(null)}
        var remove by remember{mutableLongStateOf(0L)}
        suspend fun load(more:Boolean=false) {
            val url=if(tab==3) path+"/applications" else path+"/attendees?limit=60&status="+statuses[tab]+
                if(more)"&after="+next else ""
            val page=api.request(url,allowOffline=false)
            rows=(if(more)rows else emptyList())+page.objectItems()
            next=page.pageCursor()
        }
        fun decide(id:Long,approve:Boolean) {
            action.run {
                api.request(path+"/applications/"+id,JSONObject().put("approve",approve))
                load();update()
            }
        }
        LaunchedEffect(path){action.execute{load()}}
        action.Feedback()
        LazyColumn(verticalArrangement=Arrangement.spacedBy(8.dp)) {
            if(rows.isEmpty()&&!action.busy&&!action.failed)item{Text("В этом списке пока никого нет.")}
            items(rows) { row ->
                val user=row.optJSONObject("user")?:row
                val id=user.optLong("id")
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(12.dp)) {
                        TextButton({openSection(context,"u/"+user.getString("username"))}){
                            Text(user.optString("first_name")+" "+user.optString("last_name")+" · @"+user.optString("username"))
                        }
                        if(tab==3 && admin) {
                            Text(row.optString("note"))
                            Row {
                                TextButton({decide(id,true)},enabled=!action.busy){Text("Принять")}
                                TextButton({decide(id,false)},enabled=!action.busy){Text("Отклонить")}
                            }
                        } else if(admin&&id>0&&id!=event.optLong("creator_id")) {
                            TextButton({remove=id},enabled=!action.busy){Text("Исключить")}
                        }
                    }
                }
            }
            if(next!=null)item{TextButton({action.run{load(true)}},enabled=!action.busy){Text("Показать ещё")}}
            item{TextButton({action.run{load();update()}},enabled=!action.busy){Text("Обновить список")}}
        }
        if(remove>0) AlertDialog(onDismissRequest={remove=0},title={Text("Исключить участника?")},
            confirmButton={TextButton({
                val id=remove
                remove=0
                action.run {api.update(path+"/attendees/"+id,JSONObject(),"DELETE");load();update()}
            }){Text("Исключить")}},dismissButton={TextButton({remove=0}){Text("Отмена")}})
    }
}

@Composable
internal fun HikeContacts(api:SocialnetApi,event:JSONObject,admin:Boolean,update:suspend ()->Unit) {
    val action=rememberAtlasAction()
    val path="/events/"+event.getLong("id")
    val going=event.optString("my_status")=="going"
    val returned=!event.isNull("returned_at")
    val alerted=event.optBoolean("alert_sent")
    var expanded by remember{mutableStateOf(false)}
    var confirm by remember{mutableStateOf(false)}
    var people by remember{mutableStateOf(emptyList<JSONObject>())}
    var name by remember{mutableStateOf("")}
    var mail by remember{mutableStateOf("")}
    var consent by remember{mutableStateOf(false)}
    suspend fun load() {people=api.request(path+"/contacts",allowOffline=false).objectItems()}
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(14.dp),verticalArrangement=Arrangement.spacedBy(6.dp)) {
            Text("Контрольный срок",style=MaterialTheme.typography.titleMedium)
            Text(localTravelTime(event.optString("control_at")))
            when {
                returned -> Text("Группа вернулась "+localTravelTime(event.optString("returned_at")))
                alerted -> Text("Срок прошёл. Доверенным контактам отправлены письма.",color=MaterialTheme.colorScheme.error)
                else -> Text("Если группа не отметит возвращение, SocialNet отправит письмо доверенным контактам.")
            }
            action.Feedback()
            if(!returned&&(going||admin))Button({confirm=true},enabled=!action.busy){Text("Мы вернулись")}
            if(going&&!returned&&!alerted) {
                TextButton({if(expanded)expanded=false else action.run{load();expanded=true}},enabled=!action.busy){
                    Text(if(expanded)"Скрыть контакты" else "Мои доверенные контакты")
                }
                if(expanded) {
                    people.forEach { contact ->
                        Text(contact.optString("name")+" · "+contact.optString("email"))
                        TextButton({action.run{api.update(path+"/contacts/"+contact.getLong("id"),JSONObject(),"DELETE");load()}},enabled=!action.busy){
                            Text("Удалить контакт")
                        }
                    }
                    if(people.size<3) {
                        OutlinedTextField(name,{name=it.take(80);consent=false},label={Text("Имя")},singleLine=true)
                        OutlinedTextField(mail,{mail=it.take(254);consent=false},label={Text("Электронная почта")},singleLine=true)
                        Row {
                            Checkbox(consent,{consent=it})
                            Text("Человек согласился получать письма об этом походе",Modifier.padding(top=10.dp))
                        }
                        Button({
                            val body=JSONObject().put("name",name.trim()).put("email",mail.trim()).put("consent",consent)
                            action.run {
                                api.request(path+"/contacts",body)
                                name="";mail="";consent=false;load()
                            }
                        },enabled=consent&&name.isNotBlank()&&mail.contains('@')&&!action.busy){Text("Добавить контакт")}
                    }
                }
            }
        }
    }
    if(confirm)AlertDialog(onDismissRequest={confirm=false},title={Text("Вся группа вернулась?")},
        text={Text("Подтверждайте только после возвращения всех участников. Это остановит предупреждения для всей группы.")},
        confirmButton={TextButton({confirm=false;action.run{api.request(path+"/returned",JSONObject());update()}}){Text("Да, все вернулись")}},
        dismissButton={TextButton({confirm=false}){Text("Отмена")}})
}
