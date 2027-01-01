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
import org.json.JSONObject

internal data class HikeTimes(val start:LocalDateTime, val end:LocalDateTime?, val control:LocalDateTime?) {
    fun error(now:LocalDateTime, creating:Boolean, zone:ZoneId=ZoneId.systemDefault()):String? {
        if(listOfNotNull(start,end,control).any{zone.rules.getValidOffsets(it).isEmpty()}) return "Это время отсутствует в местном часовом поясе."
        val first=start.atZone(zone).toInstant()
        val last=end?.atZone(zone)?.toInstant()
        val deadline=control?.atZone(zone)?.toInstant()
        return when {
            creating && first<=now.atZone(zone).toInstant() -> "Выберите время начала в будущем."
            last!=null && last<=first -> "Окончание должно быть позже начала."
            deadline!=null && deadline<=(last?:first) -> "Укажите контрольный срок после окончания."
            deadline!=null && deadline>first.plus(Duration.ofDays(30)) -> "Контрольный срок не может быть позднее 30 дней от начала."
            else -> null
        }
    }
}

private fun JSONObject.localHikeTime(key:String):LocalDateTime? =
    if(isNull(key))null else OffsetDateTime.parse(getString(key)).atZoneSameInstant(ZoneId.systemDefault()).toLocalDateTime()

@Composable
private fun HikeTime(label:String,time:LocalDateTime?,fallback:LocalDateTime,optional:Boolean,update:(LocalDateTime?)->Unit) {
    val context=LocalContext.current
    val t=time?:fallback
    Text(label,style=MaterialTheme.typography.labelLarge)
    Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(8.dp)) {
        OutlinedButton({
            DatePickerDialog(context,{_,y,m,d->update(LocalDate.of(y,m+1,d).atTime(t.toLocalTime()))},
                t.year,t.monthValue-1,t.dayOfMonth).show()
        }){Text(time?.format(DateTimeFormatter.ofPattern("dd.MM.yyyy"))?:"Добавить дату")}
        if(time!=null) {
            OutlinedButton({ TimePickerDialog(context,{_,h,m->update(t.withHour(h).withMinute(m).withSecond(0).withNano(0))},
                t.hour,t.minute,true).show() }){Text(time.format(DateTimeFormatter.ofPattern("HH:mm")))}
            if(optional)TextButton({update(null)}){Text("Убрать")}
        }
    }
}

@Composable
private fun HikeRoutes(api:SocialnetApi,route:String?,set:(String?)->Unit) {
    val action=rememberAtlasAction()
    var options by remember{mutableStateOf(emptyList<JSONObject>())}
    var next by remember{mutableStateOf<String?>(null)}
    suspend fun load() {
        val data=api.request("/routes?limit=30"+(next?.let{"&before="+it.toLong()}?:""),allowOffline=false)
        next=data.pageCursor()
        options=(options+data.objectItems()).distinctBy{it.optString("id")}
    }
    LaunchedEffect(api){action.execute{load()}}
    Text("Маршрут",style=MaterialTheme.typography.labelLarge)
    if(route!=null)Text("Трек и координаты будут доступны всем, кто видит событие.",color=MaterialTheme.colorScheme.primary)
    LazyRow(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
        item { FilterChip(route==null,{set(null)},{Text("Без трека")}) }
        items(options) { option ->
            val id=option.getString("id")
            FilterChip(route==id,{set(id)},{Text(option.optString("title"))})
        }
        if(next!=null || action.failed)item{TextButton({action.run{load()}},enabled=!action.busy){Text("Загрузить")}}
    }
    action.Feedback()
}

@Composable
internal fun HikeEditor(api:SocialnetApi,initial:JSONObject?,done:(Long)->Unit) {
    val action=rememberAtlasAction()
    val hike=initial==null || initial.optString("kind")=="hike"
    var title by remember{mutableStateOf(initial?.optString("title").orEmpty())}
    var place by remember{mutableStateOf(initial?.optString("place").orEmpty())}
    var meeting by remember{mutableStateOf(initial?.optString("meeting_point").orEmpty())}
    var description by remember{mutableStateOf(initial?.optString("description").orEmpty())}
    var gear by remember{mutableStateOf(initial?.optString("gear").orEmpty())}
    var difficulty by remember{mutableIntStateOf(initial?.optInt("difficulty")?:0)}
    var capacity by remember{mutableStateOf(initial?.optInt("capacity")?.takeIf{it>0}?.toString().orEmpty())}
    var approval by remember{mutableStateOf(initial?.optBoolean("approval")==true)}
    var start by remember{mutableStateOf(initial?.localHikeTime("starts_at")?:LocalDateTime.now().plusDays(1).withSecond(0).withNano(0))}
    var end by remember{mutableStateOf(initial?.localHikeTime("ends_at"))}
    var control by remember{mutableStateOf(initial?.localHikeTime("control_at"))}
    val changeDeadline=hike && initial?.optBoolean("alert_sent")!=true && (initial==null || initial.isNull("returned_at"))
    var route by remember{mutableStateOf(initial?.optString("route_id")?.let{videoKey(it)})}
    val timeError=HikeTimes(start,end,if(changeDeadline)control else null).error(LocalDateTime.now(),initial==null)
    val validCount=capacity.isEmpty()||(capacity.toIntOrNull()?:0) in 1..500

    Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom=20.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
        OutlinedTextField(title,{title=it.take(200)},Modifier.fillMaxWidth(),label={Text("Название")},singleLine=true)
        OutlinedTextField(place,{place=it.take(200)},Modifier.fillMaxWidth(),label={Text("Место")})
        Text("Местное время · "+ZoneId.systemDefault().id,style=MaterialTheme.typography.bodySmall)
        HikeTime("Начало",start,start,false){if(it!=null)start=it}
        HikeTime("Окончание",end,start.plusHours(3),true){end=it}
        if(changeDeadline) {
            HikeTime("Контрольный срок возвращения",control,(end?:start.plusHours(3)).plusHours(1),true){control=it}
            if(control!=null)Text("Если группа не отметит возвращение, SocialNet напишет доверенным контактам участников.",style=MaterialTheme.typography.bodySmall)
        }
        if(timeError!=null)Text(timeError,color=MaterialTheme.colorScheme.error)
        OutlinedTextField(capacity,{capacity=it.filter(Char::isDigit).take(3)},Modifier.fillMaxWidth(),isError=!validCount,
            label={Text("Мест вместе с организатором")},placeholder={Text("Без ограничений")},singleLine=true)
        if(!validCount)Text("Укажите от 1 до 500 мест или оставьте поле пустым.")
        if(hike) {
            Text("Сложность",style=MaterialTheme.typography.labelLarge)
            AtlasChips(listOf("Не указана","1","2","3","4","5"),difficulty){difficulty=it}
        }
        OutlinedTextField(meeting,{meeting=it.take(300)},Modifier.fillMaxWidth(),label={Text("Место сбора")})
        HikeRoutes(api,route){route=it}
        if(hike)OutlinedTextField(gear,{gear=it.take(2000)},Modifier.fillMaxWidth(),label={Text("Снаряжение, по одному в строке")},minLines=3)
        OutlinedTextField(description,{description=it.take(5000)},Modifier.fillMaxWidth(),label={Text("Описание")},minLines=3)
        Row {
            Checkbox(approval,{approval=it})
            Text("Принимать участников после одобрения заявки",Modifier.padding(top=10.dp))
        }
        Text("Место и время увидят другие пользователи. Не указывайте домашний адрес.",style=MaterialTheme.typography.bodySmall)
        action.Feedback()
        Button({
            val zone=ZoneId.systemDefault()
            val body=JSONObject().put("title",title.trim()).put("place",place.trim()).put("description",description.trim())
                .put("meeting_point",meeting.trim()).put("approval",approval).put("capacity",capacity.toIntOrNull()?:JSONObject.NULL)
                .put("route_id",route?:JSONObject.NULL)
            // Preserve the original offset for untouched fields on a DST transition.
            fun time(key:String,t:LocalDateTime?) {
                if(initial==null || initial.localHikeTime(key)!=t)
                    body.put(key,t?.atZone(zone)?.toInstant()?.toString()?:JSONObject.NULL)
            }
            time("starts_at",start)
            time("ends_at",end)
            if(changeDeadline)time("control_at",control)
            if(hike)body.put("gear",gear.trim()).put("difficulty",difficulty.takeIf{it>0}?:JSONObject.NULL)
            action.run {
                val result=if(initial==null)api.request("/events",body.put("kind","hike"))
                           else api.update("/events/"+initial.getLong("id"),body,"PATCH")
                done(result.getLong("id"))
            }
        },Modifier.fillMaxWidth(),enabled=!action.busy && title.isNotBlank() && validCount && timeError==null) {
            Text(if(initial==null)"Опубликовать поход" else "Сохранить изменения")
        }
    }
}
