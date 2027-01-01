package com.socialnet.mobile

import android.app.DatePickerDialog
import android.app.TimePickerDialog
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import java.time.*
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

internal fun localTravelTime(raw: String): String = runCatching {
    OffsetDateTime.parse(raw).atZoneSameInstant(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("dd.MM.yyyy · HH:mm"))
}.getOrDefault(raw)

internal fun travelCapacity(section: String) = when (section) {
    "rides" -> 1..8
    "companions" -> 1..20
    "hikes" -> 1..500
    else -> error("Неизвестная категория")
}

internal data class TripInput(
    val section: String, val first: String, val second: String,
    val details: String, val time: LocalDateTime, val seats: Int
) {
    fun valid(now: LocalDateTime): Boolean = first.isNotBlank() && second.isNotBlank() &&
        seats in travelCapacity(section) && when(section) {
            "companions" -> !time.toLocalDate().isBefore(now.toLocalDate())
            "rides" -> time.isAfter(now) && !time.isAfter(now.plusDays(60))
            else -> time.isAfter(now)
        }

    fun body(): JSONObject {
        val instant = time.atZone(ZoneId.systemDefault()).toInstant().toString()
        return when (section) {
            "rides" -> JSONObject().put("from", first.trim()).put("to", second.trim())
                .put("departs_at", instant).put("seats", seats).put("note", details)
            "companions" -> JSONObject().put("region", first.trim()).put("title", second.trim())
                .put("date_from", time.toLocalDate().toString()).put("seats", seats).put("body", details)
            "hikes" -> JSONObject().put("kind", "hike").put("place", first.trim()).put("title", second.trim())
                .put("starts_at", instant).put("capacity", seats).put("description", details)
            else -> error("Неизвестная категория")
        }
    }
}

@Composable
private fun TravelEditor(section: String, busy: Boolean, error: String, close: () -> Unit, submit: (TripInput) -> Unit) {
    val context = LocalContext.current
    var draft by remember { mutableStateOf(TripInput(section,"","","",LocalDateTime.now().plusDays(1).withSecond(0).withNano(0),1)) }
    var count by remember { mutableStateOf("1") }
    val time = draft.time
    val rides = section == "rides"
    val range = travelCapacity(section)
    val dateOnly = section == "companions"
    AlertDialog(onDismissRequest = { if(!busy) close() }, title = {
        Text(when(section) { "rides" -> "Предложить подвоз"; "hikes" -> "Организовать поход"; else -> "Найти попутчиков" })
    }, text = {
        Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            SocialTextField(draft.first, { draft=draft.copy(first=it.take(80)) },label={Text(if(rides)"Откуда" else "Регион или место")})
            SocialTextField(draft.second, { draft=draft.copy(second=it.take(120)) },label={Text(if(rides)"Куда" else "Название")})
            Text("Мест от " + range.first + " до " + range.last)
            SocialTextField(count, {
                count=it.filter(Char::isDigit).take(3)
                draft=draft.copy(seats=count.toIntOrNull() ?: 0)
            }, label={Text("Количество мест")})
            OutlinedButton(onClick={
                DatePickerDialog(context, { _,year,month,day ->
                    draft=draft.copy(time=LocalDate.of(year,month+1,day).atTime(time.toLocalTime()))
                },time.year,time.monthValue-1,time.dayOfMonth).apply {
                    datePicker.minDate=System.currentTimeMillis()
                    if(rides) datePicker.maxDate=System.currentTimeMillis()+60L*86400000
                    show()
                }
            }) { Text(time.format(DateTimeFormatter.ofPattern("dd.MM.yyyy"))) }
            if(!dateOnly) OutlinedButton(onClick={
                TimePickerDialog(context, { _,hour,minute -> draft=draft.copy(time=time.withHour(hour).withMinute(minute)) },
                    time.hour,time.minute,true).show()
            }) { Text(time.format(DateTimeFormatter.ofPattern("HH:mm")) + " · местное время") }
            SocialTextField(draft.details,{draft=draft.copy(details=it.take(500))},label={Text("Подробности")})
            Text("Публикация будет видна другим пользователям. Не указывайте домашний адрес.",style=MaterialTheme.typography.bodySmall)
            if(error.isNotEmpty()) Text(error,color=MaterialTheme.colorScheme.error)
        }
    },confirmButton={Button({submit(draft)},enabled=!busy && draft.valid(LocalDateTime.now())){Text("Опубликовать")}},
        dismissButton={TextButton(close,enabled=!busy){Text("Отмена")}})
}

private data class TripAction(val title:String, val path:String, val method:String="POST",
    val data:JSONObject=JSONObject(), val message:String?=null)

@Composable
internal fun TravelBoard(api: SocialnetApi, section: String, eventID:Long?=null) {
    val context=LocalContext.current
    var maxDifficulty by remember{mutableIntStateOf(0)}
    var freeSeats by remember{mutableIntStateOf(0)}
    var expandedFilters by remember{mutableStateOf(false)}
    var selectedDate by remember{mutableStateOf<LocalDate?>(null)}
    var month by remember{mutableStateOf(YearMonth.now())}
    var listing by remember{mutableIntStateOf(0)}
    val scope=rememberCoroutineScope()
    var rows by remember { mutableStateOf(emptyList<JSONObject>()) }
    var own by remember { mutableLongStateOf(0L) }
    var revision by remember { mutableIntStateOf(0) }
    var query by remember { mutableStateOf("") }
    var mine by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var editor by remember { mutableStateOf(false) }
    var action by remember { mutableStateOf<TripAction?>(null) }
    var note by remember { mutableStateOf("") }
    var requests by remember { mutableStateOf(emptyList<JSONObject>()) }
    var expanded by remember { mutableLongStateOf(0) }
    var notice by remember { mutableStateOf("") }
    fun runTask(work:suspend ()->Unit) {
        if(busy) return
        busy=true
        error=""
        scope.launch {
            try { work() }
            catch(e:CancellationException){throw e}
            catch(e:Exception){error=mobileOperationError(e)}
            finally {busy=false}
        }
    }
    val rides=section=="rides"
    val hikes=section=="hikes"
    val path=if (hikes) "/events" else "/" + section
    LaunchedEffect(section,revision,mine,eventID,maxDifficulty,listing) {
        busy=true
        error=""
        rows=emptyList()
        expanded=0
        try {
            own=api.request("/users/me").getLong("id")
            val source=when {
                rides && eventID!=null -> "/rides?event_id="+eventID
                hikes && listing==1 -> "/events"
                hikes && listing==2 -> "/events/due"
                hikes && maxDifficulty>0 -> "/hikes?max_difficulty="+maxDifficulty
                mine -> "/companions/mine"
                else -> "/"+section
            }
            rows=api.request(source,allowOffline=false).objectItems()
        } catch(e:CancellationException){throw e}
        catch(e:Exception){error=mobileOperationError(e)}
        finally {busy=false}
    }
    fun ask(value:TripAction) { error="";note="";action=value }
    fun send(value:TripAction) = runTask {
        val body=JSONObject(value.data.toString())
        value.message?.let { body.put(it,note.trim()) }
        api.update(value.path,body,value.method)
        action=null
        editor=false
        notice=if(value.message=="text") "Отклик отправлен в личные сообщения" else "Изменения сохранены"
        revision++
    }
    if(editor) TravelEditor(section,busy,error,{editor=false;error=""}) { send(TripAction("Создать",path,data=it.body().also { body->if(rides && eventID!=null)body.put("event_id",eventID) })) }
    action?.let { task ->
        AlertDialog(onDismissRequest={if(!busy)action=null},title={Text(task.title)},text={
            Column {
                if(task.message!=null) SocialTextField(note,{note=it.take(500)},label={Text(if(task.message=="text") "Сообщение автору" else "Комментарий")})
                if(error.isNotEmpty()) Text(error,color=MaterialTheme.colorScheme.error)
            }
        },confirmButton={Button({send(task)},enabled=!busy && (task.message!="text" || note.isNotBlank())){Text("Подтвердить")}},
            dismissButton={TextButton({action=null;error=""},enabled=!busy){Text("Отмена")}})
    }
    fun startDay(row:JSONObject)=runCatching { OffsetDateTime.parse(row.getString("starts_at")).atZoneSameInstant(ZoneId.systemDefault()).toLocalDate() }.getOrNull()
    val filtered=rows.filter { row ->
        listOf("title","place","description","region","body","from","to","note","meeting_point","gear").any{row.optString(it).contains(query.trim(),true)} &&
            (!hikes || (selectedDate==null || startDay(row)==selectedDate) &&
                (freeSeats==0 || row.isNull("capacity") || row.optInt("capacity")-row.optInt("going_count")>=freeSeats))
    }
    LazyColumn(Modifier.fillMaxSize(),verticalArrangement=Arrangement.spacedBy(10.dp),contentPadding=PaddingValues(bottom=24.dp)) {
        item {
            SocialSearch(query,{query=it.take(80)},"Поиск по месту и описанию",Modifier.fillMaxWidth())
            Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                FilledTonalButton({error="";if(hikes)openSection(context,"hikes/new")else editor=true},enabled=!busy){ Text(if(hikes)"Создать поход" else if(rides)"Предложить подвоз" else "Разместить объявление") }
                if(section=="companions") FilterChip(mine,{mine=!mine},label={Text("Мои")},enabled=!busy)
                TextButton({revision++},enabled=!busy){Text("Обновить")}
            }
            if(hikes) {
                AtlasChips(listOf("Походы","Все события","Скоро"),listing){listing=it}
                Row(Modifier.horizontalScroll(rememberScrollState())) {
                    TextButton({expandedFilters=!expandedFilters}){Text(if(expandedFilters)"Скрыть фильтры" else "Календарь и фильтры")}
                    TextButton({openSection(context,"trails")}){Text("Маршруты и команды")}
                }
                if(expandedFilters) {
                    CalendarMonth(month,selectedDate,rows.mapNotNull{startDay(it)}.groupingBy{it}.eachCount(),{month=it},{selectedDate=it})
                    if(listing==0) {
                        Text("Максимальная сложность")
                        AtlasChips(listOf("Любая","1","2","3","4","5"),maxDifficulty){maxDifficulty=it}
                    }
                    Text("Минимум свободных мест")
                    val options=listOf(0,1,2,3,4,5,6,8,10)
                    AtlasChips(options.map{if(it==0)"Любое" else it.toString()},options.indexOf(freeSeats)){freeSeats=options[it]}
                    TextButton({freeSeats=0;selectedDate=null;maxDifficulty=0;query=""}){Text("Сбросить подбор")}
                }
            }
            if(busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            if(error.isNotEmpty()) Text(error,color=MaterialTheme.colorScheme.error)
            if(notice.isNotEmpty()) Text(notice,color=MaterialTheme.colorScheme.primary)
            if(!busy && error.isEmpty() && filtered.isEmpty()) Text("Пока ничего нет. Попробуйте изменить поиск.")
        }
        items(filtered,key={it.getLong("id")}) { row ->
            val id=row.getLong("id")
            val record=path + "/" + id
            val owned=if(hikes) row.optLong("creator_id")==own else row.optJSONObject(if(rides)"driver" else "author")?.optLong("id")==own
            val status=if(row.isNull("my_status")) "" else row.optString("my_status")
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(6.dp)) {
                    Text(if(rides) row.optString("from")+" → "+row.optString("to") else row.optString("title"), style=MaterialTheme.typography.titleMedium)
                    Text(when {
                        rides -> localTravelTime(row.optString("departs_at"))+" · свободно мест "+(row.optInt("seats")-row.optInt("taken"))
                        hikes -> row.optString("place")+" · "+localTravelTime(row.optString("starts_at"))+" · идут "+row.optInt("going_count")
                        else -> row.optString("region")+" · "+row.optString("date_from")+" · мест "+row.optInt("seats")
                    },style=MaterialTheme.typography.bodyMedium)
                    if(hikes) TextButton({openSection(context,"events/"+id)}){Text("Подробности и участники →")}
                    val detail=row.optString(if(rides) "note" else if(hikes) "description" else "body")
                    if(detail.isNotBlank()) Text(detail)
                    if(status.isNotBlank()) Text(when(status) {
                        "going","accepted"->"Вы участвуете"; "pending"->"Заявка отправлена"
                        "waitlist"->"Вы в списке ожидания"; "maybe"->"Возможно, пойду";else->status
                    },color=MaterialTheme.colorScheme.primary)
                    when {
                        owned && rides -> {
                            TextButton(enabled=!busy,onClick={
                                if(expanded==id) expanded=0 else runTask {
                                    requests=api.request(record+"/requests",allowOffline=false).objectItems()
                                    expanded=id
                                }
                            }) { Text(if(expanded==id)"Скрыть заявки" else "Заявки на поездку") }
                            if(expanded==id) {
                                if(requests.isEmpty()) Text("Заявок пока нет")
                                requests.forEach { req ->
                                    val person=req.getJSONObject("user")
                                    val target=record+"/requests/"+person.getLong("id")
                                    Text(person.optString("first_name")+" "+person.optString("last_name")+" · "+req.optString("note"))
                                    Row {
                                        if(req.optString("status")=="pending") TextButton({ask(TripAction("Принять заявку?",target,data=JSONObject().put("accept",true)))}){Text("Принять")}
                                        TextButton({ask(TripAction("Отклонить заявку?",target,data=JSONObject().put("accept",false)))}){Text("Отклонить")}
                                    }
                                }
                            }
                            TextButton({ask(TripAction("Отменить поездку и уведомить участников?",record,"DELETE"))}){Text("Отменить поездку")}
                        }
                        rides && status.isEmpty() -> FilledTonalButton({ask(TripAction("Запросить место?",record+"/request",message="note"))},
                            enabled=!busy && row.optInt("taken")<row.optInt("seats")){Text("Попроситься")}
                        rides -> TextButton({ask(TripAction("Отказаться от поездки?",record+"/request","DELETE"))}){Text("Отказаться")}
                        owned && hikes -> Text(if(row.optString("kind")=="hike")"Ваш поход" else "Ваше событие",color=MaterialTheme.colorScheme.primary)
                        hikes && status.isBlank() -> {
                            FilledTonalButton({ask(TripAction("Участвовать в походе?",record+"/rsvp",data=JSONObject().put("status","going"),message="note"))}){Text("Я иду")}
                            TextButton({ask(TripAction("Отметить интерес?",record+"/rsvp",data=JSONObject().put("status","maybe")))}){Text("Возможно, пойду")}
                        }
                        hikes -> TextButton({ask(TripAction("Отменить участие?",record+"/rsvp","DELETE"))}){Text("Отменить участие")}
                        owned -> {
                            val title=if(row.optBoolean("closed"))"Открыть объявление" else "Закрыть объявление"
                            TextButton({ask(TripAction(title+"?",record,"PATCH",JSONObject().put("closed",!row.optBoolean("closed"))))}){Text(title)}
                        }
                        !row.optBoolean("closed") -> FilledTonalButton({ask(TripAction("Откликнуться",record+"/reply",message="text"))}){Text("Написать автору")}
                    }
                }
            }
        }
    }
}
