package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale

private val calendarTitle = DateTimeFormatter.ofPattern("LLLL yyyy",Locale.forLanguageTag("ru"))
private val dayLabel = DateTimeFormatter.ofPattern("d MMMM yyyy",Locale.forLanguageTag("ru"))

internal fun scheduledSummary(payload: JSONObject?): String {
    if (payload == null) return "Запись"
    return buildList {
        val text=payload.optString("text").trim()
        if(text.isNotBlank()) add(if(text.length>180)text.take(180)+"…" else text)
        payload.optJSONObject("poll")?.optString("question")?.takeIf(String::isNotBlank)?.let { add("Опрос · $it") }
        for ((key,label) in listOf("photo_ids" to "Фото","video_ids" to "Видео","track_ids" to "Треки","document_ids" to "Файлы")) {
            val count=payload.optJSONArray(key)?.length() ?: 0
            if(count>0) add("$label · $count")
        }
    }.joinToString("\n").ifBlank { "Запись" }
}

@Composable
internal fun PublicationCalendar(api: SocialnetApi, refresh: Int, community:Long?=null) {
    val page=collectionPage(api,"/scheduled-posts" + (community?.let { "?community_id=$it" } ?: ""),refresh)
    var composer by remember { mutableStateOf(false) }
    var selected by remember { mutableStateOf<LocalDate?>(null) }
    var month by remember { mutableStateOf(YearMonth.now()) }
    var cancelled by remember { mutableStateOf<JSONObject?>(null) }
    var moved by remember { mutableStateOf<JSONObject?>(null) }
    val counts=remember(page.rows) { page.rows.mapNotNull { publicationDate(it.optString("publish_at")) }.groupingBy { it }.eachCount() }
    val visible=page.rows.filter { selected==null || publicationDate(it.optString("publish_at"))==selected }
    CollectionProgress(page)
    LazyColumn(Modifier.fillMaxSize(),contentPadding=PaddingValues(horizontal=14.dp,vertical=10.dp),
        verticalArrangement=Arrangement.spacedBy(10.dp)) {
        item {
            Row(verticalAlignment=Alignment.CenterVertically) {
                Text("План публикаций",Modifier.weight(1f),style=MaterialTheme.typography.titleMedium)
                FilledTonalButton(onClick={composer=true},enabled=!page.busy) {
                    Icon(Icons.Outlined.Add,null)
                    Text("Создать пост")
                }
            }
        }
        item {
            CalendarMonth(month,selected,counts,{ month=it;selected=null }) { day ->
                selected=day
                if(day!=null) month=YearMonth.from(day)
            }
        }
        if (visible.isEmpty()&&!page.busy&&page.error.isBlank()) item {
            Text(if(selected==null)"Чтобы запланировать публикацию, в редакторе записи выберите дату и время."
                else "В этот день нет запланированных записей.",Modifier.padding(vertical=12.dp))
        }
        items(visible,key={it.getLong("id")}) { post ->
            val failed=post.optString("status")=="failed"
            ElevatedCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(6.dp)) {
                    Text(feedDate(post.optString("publish_at")),style=MaterialTheme.typography.titleMedium,
                        color=MaterialTheme.colorScheme.primary)
                    if(failed) Text("Не опубликовано. "+post.optString("error"),color=MaterialTheme.colorScheme.error)
                    Text(scheduledSummary(post.optJSONObject("payload")))
                    Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                        TextButton(enabled=!page.busy,onClick={moved=post}){Text(if(failed)"Повторить" else "Перенести")}
                        TextButton(enabled=!page.busy,onClick={cancelled=post}){Text("Отменить",color=MaterialTheme.colorScheme.error)}
                    }
                }
            }
        }
    }
    if(composer)PostComposer(api,onClose={composer=false}) { result ->
        composer=false
        val day=publicationDate(result.optString("publish_at"))
        if(day!=null){month=YearMonth.from(day);selected=day}
        page.notice=if(day==null)"Запись опубликована." else "Публикация запланирована."
        page.refresh()
    }
    cancelled?.let { post ->
        CollectionConfirm("Отменить публикацию?",scheduledSummary(post.optJSONObject("payload")),"Отменить публикацию",{cancelled=null}) {
            page.change {
                api.update("/scheduled-posts/${post.getLong("id")}",JSONObject(),"DELETE")
                page.fetch()
            }
        }
    }
    moved?.let { post ->
        MovePublication(post,{moved=null}) { time ->
            moved=null
            page.change {
                val updated=api.update("/scheduled-posts/${post.getLong("id")}",
                    JSONObject().put("publish_at",Instant.ofEpochMilli(time).toString()),"PATCH")
                publicationDate(updated.optString("publish_at"))?.let { month=YearMonth.from(it);selected=it }
                page.fetch()
            }
        }
    }
}

@Composable
internal fun CalendarMonth(month:YearMonth, selected:LocalDate?, counts:Map<LocalDate,Int>,
        changeMonth:(YearMonth)->Unit, select:(LocalDate?)->Unit) {
    val palette=MaterialTheme.colorScheme
    val today=LocalDate.now()
    Surface(Modifier.fillMaxWidth(),color=palette.surfaceContainerLow,shape=RoundedCornerShape(22.dp)) {
        Column(Modifier.padding(8.dp)) {
            Row(verticalAlignment=Alignment.CenterVertically) {
                IconButton(onClick={changeMonth(month.minusMonths(1))}){Icon(Icons.Outlined.ChevronLeft,"Предыдущий месяц")}
                Text(month.format(calendarTitle).replaceFirstChar { it.uppercase() },Modifier.weight(1f),
                    style=MaterialTheme.typography.titleMedium,textAlign=TextAlign.Center)
                IconButton(onClick={changeMonth(month.plusMonths(1))}){Icon(Icons.Outlined.ChevronRight,"Следующий месяц")}
            }
            Row { for(label in listOf("Пн","Вт","Ср","Чт","Пт","Сб","Вс"))
                Text(label,Modifier.weight(1f),textAlign=TextAlign.Center,style=MaterialTheme.typography.labelSmall,
                    color=palette.onSurfaceVariant) }
            for(week in publicationDays(month).chunked(7)) {
                Row(Modifier.fillMaxWidth()) {
                    for(day in week) {
                        val number=counts[day] ?: 0
                        val label=day.format(dayLabel)+", записей $number"
                        val current=day==selected
                        Surface(selected=current,onClick={select(if(current)null else day)},
                            modifier=Modifier.weight(1f).heightIn(min=46.dp).semantics { contentDescription=label },
                            shape=RoundedCornerShape(14.dp),
                            color=when {current->palette.primary;number>0->palette.secondaryContainer;else->palette.surfaceContainerLow},
                            contentColor=when {
                                current -> palette.onPrimary
                                number>0 -> palette.onSecondaryContainer
                                day==today -> palette.primary
                                day.month!=month.month -> palette.onSurfaceVariant.copy(alpha=.65f)
                                else -> palette.onSurface
                            }) {
                            Column(horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.Center) {
                                Text(day.dayOfMonth.toString(),fontWeight=if(day==today)FontWeight.Bold else FontWeight.Normal)
                                if(number>0)Text("· $number",style=MaterialTheme.typography.labelSmall)
                            }
                        }
                    }
                }
            }
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween) {
                TextButton(onClick={select(today)}){Text("Сегодня")}
                TextButton(onClick={select(null)}){Text("Все даты")}
            }
        }
    }
}

@Composable
private fun MovePublication(post:JSONObject, close:()->Unit, save:(Long)->Unit) {
    val context=LocalContext.current
    val initial=runCatching{Instant.parse(post.getString("publish_at")).toEpochMilli()}.getOrDefault(0L)
    val closes=post.optJSONObject("payload")?.optJSONObject("poll")?.optString("closes_at")
        ?.let{runCatching{Instant.parse(it).toEpochMilli()}.getOrNull()}
    var at by remember(post){mutableLongStateOf(initial)}
    var error by remember(post){mutableStateOf("")}
    AlertDialog(onDismissRequest=close,title={Text("Новое время публикации")},text={
        Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
            Text("Выберите дату и местное время")
            OutlinedButton(onClick={pickPostDate(context,at){at=it;error=""}}) {
                Icon(Icons.Outlined.Schedule,null)
                Text(postDateLabel(at),Modifier.padding(start=8.dp))
            }
            if(error.isNotEmpty())Text(error,color=MaterialTheme.colorScheme.error)
        }
    },confirmButton={TextButton(onClick={
        val issue=publicationIssue(at,System.currentTimeMillis(),closes)
        if(issue==null)save(at) else error=issue
    }){Text("Сохранить")}},dismissButton={TextButton(onClick=close){Text("Отмена")}})
}
