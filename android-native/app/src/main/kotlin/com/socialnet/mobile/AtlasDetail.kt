package com.socialnet.mobile

import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import kotlinx.coroutines.*
import okhttp3.Request
import org.json.JSONObject

private suspend fun SocialnetApi.exportTrail(id:String):ByteArray=withContext(Dispatchers.IO) {
    val path="/api/v1/routes/"+requireNotNull(videoKey(id))+"/gpx"
    // GPX contains exact locations. A fresh authorized download is required
    // and must not fall back to a stale response from the media cache.
    for(attempt in 0..1) {
        val request=Request.Builder().url(BuildConfig.SERVER_URL.trimEnd('/')+path)
        for((key,value) in mediaHeaders(path,attempt>0))request.header(key,value)
        networkClient().newCall(request.build()).execute().use {response->
            if(response.isSuccessful) {
                val body=checkNotNull(response.body)
                check(body.contentType()?.subtype=="gpx+xml"){"Получен неверный формат GPX"}
                return@withContext body.byteStream().use{it.readTrailFile()}.also{validateTrail(it)}
            }
            if(response.code!=401)throw ApiFailure(response.code,"GPX недоступен")
        }
    }
    throw ApiFailure(401,"Войдите в аккаунт повторно")
}

private val kinds=linkedMapOf("spring" to "Родник","camp" to "Стоянка","ford" to "Брод",
    "danger" to "Опасность","view" to "Вид","other" to "Другое")

private fun Int.elapsed()=(this/3600).toString()+" ч "+(this%3600/60)+" мин"

@Composable
internal fun AtlasDetail(api:SocialnetApi,id:String,offline:Boolean,team:Boolean,print:Boolean,close:()->Unit) {
    val context=LocalContext.current
    val sync=MobileSync.get(context)
    val action=rememberAtlasAction()
    val path="/routes/"+id
    var route by remember{mutableStateOf<JSONObject?>(null)}
    var owner by remember{mutableLongStateOf(0L)}
    var selected by remember{mutableStateOf<AtlasPoint?>(null)}
    var weather by remember{mutableStateOf<JSONObject?>(null)}
    var dialog by remember{mutableStateOf("")}
    var deleteMark by remember{mutableLongStateOf(0L)}
    var panel by remember{mutableIntStateOf(if(team)2 else 0)}
    var layer by remember{mutableStateOf<AtlasLayer?>(null)}
    suspend fun reload() {
        owner=sync.withTrails(api){it.owner}
        route=if(offline)sync.withTrails(api){it.read(id)} else api.request(path,allowOffline=false)
    }
    LaunchedEffect(api,id){action.execute{reload()}}
    val export=rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/gpx+xml")) { uri ->
        if(uri!=null && uri.scheme=="content")action.run {
            val bytes=api.exportTrail(id)
            withContext(Dispatchers.IO){checkNotNull(context.contentResolver.openOutputStream(uri,"wt")).use{it.write(bytes)}}
            action.message="GPX сохранён"
        }
    }
    action.Feedback()
    val data=route
    if(data==null) {
        if(!action.busy)TextButton({action.run{reload()}}){Text("Повторить")}
        return
    }
    val lines=remember(data){data.atlasLines()}
    val waypoints=remember(data){data.objectItems("waypoints")}
    val marks=remember(data){data.objectItems("marks")}
    val pins=remember(data){(waypoints+marks).mapNotNull{it.atlasPoint()}}
    val saved=data.optJSONObject("atlas")
    val initial=remember(data){
        saved?.atlasPoint()?.let{AtlasViewport(it,saved.optInt("zoom",12))} ?: fitAtlas(lines.flatten())
    }
    val mine=!offline && data.optLong("owner_id")==owner && owner>0
    val public=data.optBoolean("public")
    when(dialog) {
        "edit" -> AtlasEditTrail(data,{dialog=""}) {body ->
            dialog=""
            action.run {api.update(path,body,"PATCH");reload();action.message="Изменения сохранены"}
        }
        "mark" -> selected?.let{p -> AtlasMark(api,p,{dialog=""}){body->
            dialog=""
            action.run {api.request(path+"/marks",body);reload();selected=null;action.message="Точка добавлена"}
        }}
        "delete","remove" -> {
            val entire=dialog=="delete"
            AlertDialog(onDismissRequest={dialog=""},title={Text(if(entire)"Удалить маршрут?" else "Удалить точку?")},
                text={Text(if(entire)"Маршрут больше не будет доступен другим участникам." else "Точка исчезнет с карты для всех.")},
                confirmButton={TextButton({
                    dialog=""
                    action.run {
                        api.update(if(entire)path else path+"/marks/"+deleteMark,JSONObject(),"DELETE")
                        if(entire){sync.withTrails(api){it.delete(id)};close()}else reload()
                    }
                }){Text("Удалить")}},dismissButton={TextButton({dialog=""}){Text("Отмена")}})
        }
    }
    if(!offline) {
        Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(6.dp)) {
            FilterChip(panel==0,{panel=0},{Text("Трек")})
            if(public) FilterChip(panel==1,{panel=1},{Text("Отзывы")})
            if(mine || team) FilterChip(panel==2,{panel=2},{Text("Команда")})
        }
    }
    if(panel==1 && public){ AtlasReviews(api,path,owner,mine);return }
    if(panel==2 && !offline){ AtlasTeam(api,path);return }
    Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom=24.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
        Text(data.optString("title"),style=MaterialTheme.typography.headlineSmall)
        Text(data.atlasStats(),style=MaterialTheme.typography.titleMedium)
        if(data.optInt("duration_sec")>0)Text("В пути "+data.optInt("duration_sec").elapsed()+" · в движении "+data.optInt("moving_sec").elapsed())
        if(data.optString("public_note").isNotBlank())Text(data.optString("public_note"))
        if(offline) Text("Сохранено "+feedDate(data.optString("saved_at"))+". Доступен снимок видимой области. Предупреждения могут устареть.")
        data.objectItems("notices").forEach { notice ->
            Card(colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.errorContainer)) {
                Column(Modifier.padding(12.dp)) {
                    Text(notice.optString("title"),style=MaterialTheme.typography.titleMedium)
                    Text(notice.optString("body"))
                }
            }
        }
        if(print)Button({printAtlas(context,data)}){Text("Печатать схему")}
        AtlasMap(api,initial,lines,pins,selected,offline=saved,visibleLayer={layer=it},
            onPin={selected=pins[it];weather=null}){selected=it;weather=null}
        selected?.let { point ->
            (waypoints+marks).firstOrNull{it.atlasPoint()==point}?.let{mark->
                Text(mark.optString("name").ifBlank{mark.optString("title")},style=MaterialTheme.typography.titleMedium)
            }
        }
        Text(selected?.label ?: "Нажмите на карту, чтобы выбрать точку",style=MaterialTheme.typography.bodySmall)
        if(!offline) {
            Row(Modifier.horizontalScroll(rememberScrollState())) {
                FilledTonalButton({dialog="mark"},enabled=selected!=null && !action.busy){Text("Добавить точку")}
                TextButton({selected?.let{openSection(context,it.atlasUrl())}},enabled=selected!=null){Text("Публикации рядом")}
                TextButton({
                    val p=selected?:initial.center
                    action.run{weather=api.request("/weather?lat="+p.lat+"&lon="+p.lon,allowOffline=false)}
                },enabled=!action.busy){Text("Погода")}
            }
            weather?.let { forecast ->
                Text("Прогноз · "+forecast.optString("source"))
                Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                    forecast.objectItems("days").forEach { day ->
                        ElevatedCard {Column(Modifier.padding(12.dp)) {
                            Text(day.optString("date"))
                            Text(day.optString("t_min","–")+"…"+day.optString("t_max","–")+" °C")
                            Text("Осадки "+day.optString("precip_prob","–")+" %")
                            Text("Ветер "+day.optString("wind_max","–")+" м/с")
                        }}
                    }
                }
            }
            Row(Modifier.horizontalScroll(rememberScrollState())) {
                TextButton({
                    val snapshot=layer ?: AtlasLayer(initial,emptyMap(),"")
                    action.run{
                        sync.withTrails(api){it.save(data,snapshot)}
                        action.message=if(snapshot.tiles.isEmpty())"Схема сохранена без фоновой карты" else "Трек и видимая область сохранены в «Офлайн»"
                    }
                },enabled=!action.busy){Text("Сохранить вид карты")}
                TextButton({export.launch("SocialNet-"+id+".gpx")},enabled=!action.busy){Text("Скачать GPX")}
                TextButton({printAtlas(context,data)}){Text("Печать")}
                if(public) TextButton({
                    val send=Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,
                        BuildConfig.SERVER_URL.trimEnd('/')+"/trails/"+id)
                    context.startActivity(Intent.createChooser(send,"Поделиться маршрутом"))
                }){Text("Поделиться")}
            }
            if(mine) {
                Text(if(public)"Маршрут опубликован в каталоге" else "Маршрута нет в открытом каталоге",style=MaterialTheme.typography.labelLarge)
                Row(Modifier.horizontalScroll(rememberScrollState())){
                    TextButton({dialog="edit"},enabled=!action.busy){Text("Название и видимость")}
                    TextButton({dialog="delete"},enabled=!action.busy){Text("Удалить маршрут")}
                }
            }
        }
        AtlasProfile(data)
        if(waypoints.isNotEmpty())Text("Путевые точки",style=MaterialTheme.typography.titleMedium)
        waypoints.forEach { wp ->
            wp.atlasPoint()?.let{p->TextButton({selected=p}){Text(wp.optString("name")+" · "+p.label)}}
        }
        if(marks.isNotEmpty()) Text("Отметки участников",style=MaterialTheme.typography.titleMedium)
        marks.forEach { m ->
            val markID=m.optLong("id")
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(12.dp)) {
                    Text(kinds[m.optString("kind")].orEmpty()+" · "+m.optString("title"),style=MaterialTheme.typography.titleMedium)
                    if(m.optString("note").isNotBlank()) Text(m.optString("note"))
                    if(!m.isNull("thumb_url"))RemoteArtwork(api,m.getString("thumb_url"),Modifier.fillMaxWidth().height(148.dp),fit=true)
                    Text("Проверено "+m.optString("verified_on")+" · "+m.optInt("checks")+" подтверждений")
                    Row(Modifier.horizontalScroll(rememberScrollState())) {
                        TextButton({selected=m.atlasPoint()}){Text("Выбрать")}
                        val today=m.optBoolean("my_check") && m.optString("verified_on")==LocalDate.now().toString()
                        TextButton({action.run{api.request(path+"/marks/"+markID+"/check",JSONObject());reload()}},
                            enabled=!action.busy && !today){Text(if(today)"Подтверждено" else "На месте")}
                        if(mine || m.optJSONObject("author")?.optLong("id")==owner)
                            TextButton({deleteMark=markID;dialog="remove"},enabled=!action.busy){Text("Удалить")}
                    }
                }
            }
        }
    }
}

@Composable
private fun AtlasEditTrail(route:JSONObject,close:()->Unit,save:(JSONObject)->Unit) {
    var title by remember{mutableStateOf(route.optString("title"))}
    var note by remember{mutableStateOf(route.optString("public_note"))}
    var public by remember{mutableStateOf(route.optBoolean("public"))}
    val publishing=public&&!route.optBoolean("public")
    AlertDialog(onDismissRequest=close,title={Text("Маршрут")},text={
        Column(Modifier.verticalScroll(rememberScrollState())) {
            OutlinedTextField(title,{title=it.take(120)},label={Text("Название")})
            OutlinedTextField(note,{note=it.take(2000)},label={Text("Описание")})
            Row {
                Checkbox(public,{public=it})
                Text("Показать в открытом каталоге",Modifier.padding(top=12.dp))
            }
            Text(if(public)"Любой сможет посмотреть координаты, описание и скачать GPX. С каждого конца скрыто "+route.optInt("hidden_ends_m")+" м."
                else "Сохранится доступ через записи и команду.",style=MaterialTheme.typography.bodySmall)
        }
    },confirmButton={TextButton({
        val body=JSONObject().put("title",title.trim()).put("public_note",note.trim())
        if(public!=route.optBoolean("public"))body.put("public",public)
        save(body)
    },enabled=title.isNotBlank()){Text(if(publishing)"Опубликовать" else "Сохранить")}},
        dismissButton={TextButton(close){Text("Отмена")}})
}

@Composable
private fun AtlasMark(api:SocialnetApi,p:AtlasPoint,close:()->Unit,save:(JSONObject)->Unit) {
    var type by remember{mutableIntStateOf(0)}
    var title by remember{mutableStateOf("")}
    var note by remember{mutableStateOf("")}
    var photo by remember{mutableStateOf<String?>(null)}
    AlertDialog(onDismissRequest=close,title={Text("Новая точка")},text={
        Column(Modifier.verticalScroll(rememberScrollState())) {
            Text(p.label+" · до 2 км от трека")
            AtlasChips(kinds.values.toList(),type){type=it}
            OutlinedTextField(title,{title=it.take(80)},label={Text("Название")})
            OutlinedTextField(note,{note=it.take(1000)},label={Text("Описание")})
            AtlasChoosePhoto(api,photo){photo=it}
            Text("Точка и выбранное фото будут видны всем, кто видит маршрут.",style=MaterialTheme.typography.bodySmall)
        }
    },confirmButton={TextButton({
        save(JSONObject().put("title",title.trim()).put("note",note.trim()).put("kind",kinds.keys.elementAt(type))
            .put("lat",p.lat).put("lon",p.lon).put("photo_id",photo))
    },enabled=title.isNotBlank()){Text("Добавить")}},dismissButton={TextButton(close){Text("Отмена")}})
}
