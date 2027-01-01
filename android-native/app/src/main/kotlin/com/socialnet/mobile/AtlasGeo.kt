package com.socialnet.mobile

import android.Manifest
import android.app.DatePickerDialog
import android.content.pm.PackageManager
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.time.LocalDate
import kotlinx.coroutines.*
import org.json.JSONObject
import kotlin.math.*

@Composable
internal fun AtlasChips(labels:List<String>, selected:Int, choose:(Int)->Unit) {
    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement=Arrangement.spacedBy(8.dp)) {
        labels.forEachIndexed { i,label -> FilterChip(i==selected,{choose(i)},{Text(label)}) }
    }
}

@Composable
private fun PlacePicker(api:SocialnetApi, point:AtlasPoint?, radius:Int, pins:List<AtlasPoint>, onPin:((Int)->Unit)?=null, set:(AtlasPoint?)->Unit) {
    val context=LocalContext.current
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    val scope=rememberCoroutineScope()
    var lat by remember {mutableStateOf(point?.lat?.toString().orEmpty())}
    var lon by remember {mutableStateOf(point?.lon?.toString().orEmpty())}
    var anchor by remember {mutableStateOf(point)}
    var busy by remember {mutableStateOf(false)}
    var error by remember {mutableStateOf("")}
    fun select(p:AtlasPoint, center:Boolean) {
        lat=p.lat.toString()
        lon=p.lon.toString()
        if(center) anchor=p
        set(p)
    }
    fun locate() {
        busy=true
        scope.launch {
            try {
                val fix=approximateFix(context)
                if(lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) {
                    if(fix==null) error="Не удалось определить место. Выберите точку на карте."
                    else { select(AtlasPoint(fix.first,fix.second),true); error="" }
                }
            } catch(e:CancellationException){throw e}
            catch(_:Exception){error="Геолокация недоступна"}
            finally{busy=false}
        }
    }
    val request=rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        if(it) locate() else error="Доступ не предоставлен. Можно выбрать точку вручную."
    }
    val initial=anchor?.let {
        val meters=if(radius>0) radius else 800
        AtlasViewport(it,floor(log2(17_000_000*cos(Math.toRadians(it.lat)).coerceAtLeast(.08)/meters)).toInt().coerceIn(1,17))
    } ?: fitAtlas(emptyList())
    AtlasMap(api,initial,pins=pins,focus=point,radius=radius,onPin=onPin){select(it,false)}
    Text("Коснитесь карты или введите координаты.",style=MaterialTheme.typography.bodySmall)
    Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
        OutlinedTextField(lat,{lat=it.take(20);set(AtlasPoint.parse(lat,lon))},Modifier.weight(1f),label={Text("Широта")},singleLine=true)
        OutlinedTextField(lon,{lon=it.take(20);set(AtlasPoint.parse(lat,lon))},Modifier.weight(1f),label={Text("Долгота")},singleLine=true)
    }
    Row(Modifier.horizontalScroll(rememberScrollState())) {
        TextButton({
            val permission=Manifest.permission.ACCESS_COARSE_LOCATION
            if(context.checkSelfPermission(permission)==PackageManager.PERMISSION_GRANTED) locate() else request.launch(permission)
        },enabled=!busy){Text(if(busy)"Определяем…" else "Моё примерное место")}
        TextButton({anchor=point},enabled=point!=null){Text("К точке")}
    }
    if(error.isNotEmpty()) Text(error,color=MaterialTheme.colorScheme.error)
}

@Composable
private fun AtlasDate(label:String, value:String, set:(String)->Unit) {
    val context=LocalContext.current
    TextButton({
        val day=if(value.isBlank()) LocalDate.now() else LocalDate.parse(value)
        DatePickerDialog(context,{_,year,month,d->set(LocalDate.of(year,month+1,d).toString())},
            day.year,day.monthValue-1,day.dayOfMonth).show()
    }) {Text(label+" "+value.ifBlank{"…"})}
}

@Composable
internal fun AtlasGeo(api:SocialnetApi, section:String) {
    val context=LocalContext.current
    var point by remember(section) {mutableStateOf(Uri.parse(section).let {
        AtlasPoint.parse(it.getQueryParameter("lat"),it.getQueryParameter("lon"))
    })}
    var radius by remember {mutableIntStateOf(2)}
    val radii=listOf(100,500,1000,5000,10000,50000,100000)
    var kind by remember {mutableIntStateOf(0)}
    var sort by remember {mutableIntStateOf(0)}
    var text by remember {mutableStateOf("")}
    var from by remember {mutableStateOf("")}
    var until by remember {mutableStateOf("")}
    var items by remember{mutableStateOf(emptyList<JSONObject>())}
    var selected by remember{mutableStateOf<JSONObject?>(null)}
    var next by remember{mutableIntStateOf(-1)}
    var busy by remember{mutableStateOf(false)}
    var error by remember{mutableStateOf("")}
    var applied by remember {mutableStateOf<AtlasQuery?>(null)}
    val draft=point?.let { AtlasQuery(it,radii[radius],listOf("all","photos","posts")[kind],
        if(sort==0)"newest" else "distance",text,from,until) }
    val scope=rememberCoroutineScope()
    fun search(query:AtlasQuery, offset:Int) {
        if(busy) return
        error=""
        val url=runCatching{query.path(offset)}.getOrNull()
        if(url==null){error="Проверьте диапазон дат";return}
        busy=true
        scope.launch {
            try {
                val page=api.request(url,allowOffline=false)
                items=(if(offset==0) emptyList() else items)+page.objectItems()
                applied=query
                next=page.optInt("next_offset",-1)
            } catch(e:CancellationException){throw e}
            catch(e:Exception){error=mobileOperationError(e)}
            finally{busy=false}
        }
    }
    val listState=rememberLazyListState()
    val pins=remember(items,draft,applied) {
        if(draft!=applied) emptyList() else items.mapIndexedNotNull { i,hit ->
            hit.optJSONObject("location")?.atlasPoint()?.let{i to it}
        }
    }
    LazyColumn(state=listState,verticalArrangement=Arrangement.spacedBy(8.dp),contentPadding=PaddingValues(bottom=20.dp)) {
        item {
            PlacePicker(api,point,radii[radius],pins.map{it.second},onPin={i->
                val row=pins[i].first+1
                scope.launch{listState.animateScrollToItem(row)}
            }){point=it}
            AtlasChips(listOf("100 м","500 м","1 км","5 км","10 км","50 км","100 км"),radius){radius=it}
            OutlinedTextField(text,{text=it.take(100)},Modifier.fillMaxWidth(),label={Text("Место или текст")},singleLine=true)
            AtlasChips(listOf("Всё","Фотографии","Записи"),kind){kind=it}
            AtlasChips(listOf("Сначала новые","Сначала ближайшие"),sort){sort=it}
            Row(Modifier.horizontalScroll(rememberScrollState())) {
                AtlasDate("С",from){from=it}
                AtlasDate("По",until){until=it}
                TextButton({from="";until=""}){Text("Любая дата")}
            }
            Text("Поиск передаст выбранную точку SocialNet. Место не публикуется.",style=MaterialTheme.typography.bodySmall)
            Button({draft?.let{search(it,0)}},Modifier.fillMaxWidth(),enabled=draft!=null&&!busy){Text("Искать на карте")}
            if(error.isNotEmpty()) Text(error,color=MaterialTheme.colorScheme.error)
            if(busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            if(applied!=null && applied==draft && !busy && items.isEmpty()) Text("Ничего не найдено. Попробуйте увеличить радиус.")
        }
        if(applied!=null && applied==draft) {
            items(items) { hit ->
                val loc=hit.optJSONObject("location")
                val photo=hit.optJSONObject("photo")
                val author=hit.optJSONObject("author")
                ElevatedCard(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp)) {
                        Text("@"+author?.optString("username")+"  ·  "+feedDate(hit.optString("created_at")),
                            style=MaterialTheme.typography.labelMedium)
                        Text(loc?.optString("name").orEmpty().ifBlank{"На карте"}+" · "+hit.optDouble("distance_m",0.0).roundToInt()+" м",
                            style=MaterialTheme.typography.titleMedium)
                        if(hit.optString("text").isNotBlank()) Text(hit.optString("text"))
                        if(photo!=null) RemoteArtwork(api,photo.optString("thumb_url").ifBlank{photo.optString("url")},
                            Modifier.fillMaxWidth().height(164.dp).clickable{selected=photo},fit=true)
                        val post=hit.optLong("post_id")
                        Row {
                            if(post>0) TextButton({openSection(context,"p/"+post)}){Text("К записи")}
                            loc?.atlasPoint()?.let { p ->
                                TextButton({openSection(context,p.atlasUrl())}){Text("На карте")}
                            }
                        }
                    }
                }
            }
            if(next>0) item { TextButton({applied?.let{search(it,next)}},enabled=!busy){Text("Ещё результаты")} }
        }
    }
    selected?.let { PhotoViewer(api,listOf(it),0){selected=null} }
}

internal fun AtlasPoint.atlasUrl()="search/geo?lat="+lat+"&lon="+lon

@Composable
internal fun AtlasEditLocation(api:SocialnetApi, item:JSONObject, photo:Boolean, close:()->Unit, saved:(JSONObject)->Unit) {
    val current=item.optJSONObject("location")
    var point by remember(item){mutableStateOf(current?.atlasPoint())}
    var name by remember(item){mutableStateOf(current?.optString("name").orEmpty())}
    var error by remember{mutableStateOf("")}
    var busy by remember{mutableStateOf(false)}
    val scope=rememberCoroutineScope()
    fun save(p:AtlasPoint?) {
        if(busy) return
        busy=true
        scope.launch {
            try {
                val loc=p?.let{JSONObject().put("lat",it.lat).put("lon",it.lon).put("name",name.trim())}
                val base=if(photo) "/photos/"+requireNotNull(videoKey(item.getString("id")))
                         else "/posts/"+item.getLong("id").also{require(it>0)}
                api.update(base+"/location",JSONObject().put("location",loc?:JSONObject.NULL))
                saved(JSONObject(item.toString()).put("location",loc))
                close()
            } catch(e:CancellationException){throw e}
            catch(e:Exception){error=mobileOperationError(e)}
            finally{busy=false}
        }
    }
    AlertDialog(onDismissRequest={if(!busy)close()},title={Text("Место на карте")},text={
        Column(Modifier.verticalScroll(rememberScrollState())) {
            Text("Координаты увидят все, кому доступна "+if(photo)"фотография." else "запись.")
            PlacePicker(api,point,0,emptyList()){point=it}
            OutlinedTextField(name,{name=it.take(160)},label={Text("Название места")},singleLine=true)
            if(current!=null) TextButton({save(null)},enabled=!busy){Text("Убрать геометку")}
            if(error.isNotEmpty()) Text(error,color=MaterialTheme.colorScheme.error)
        }
    },confirmButton={TextButton({save(point)},enabled=point!=null&&!busy){Text("Сохранить")}},
        dismissButton={TextButton(close,enabled=!busy){Text("Отмена")}})
}
