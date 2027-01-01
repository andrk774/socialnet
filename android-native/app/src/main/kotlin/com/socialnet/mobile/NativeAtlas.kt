package com.socialnet.mobile

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import java.io.ByteArrayOutputStream
import java.io.InputStream
import kotlinx.coroutines.*
import org.json.JSONObject

internal class AtlasAction(private val scope:CoroutineScope) {
    var busy by mutableStateOf(false)
        private set
    var message by mutableStateOf("")
    var failed by mutableStateOf(false)
        private set

    suspend fun execute(work:suspend ()->Unit) {
        if(busy) return
        busy=true
        message=""
        failed=false
        try { work() }
        catch(e:CancellationException){throw e}
        catch(e:Exception){failed=true;message=mobileOperationError(e)}
        finally{busy=false}
    }
    fun run(work:suspend ()->Unit) {
        if(!busy) scope.launch { execute(work) }
    }
    @Composable fun Feedback() {
        if(busy) LinearProgressIndicator(Modifier.fillMaxWidth())
        if(message.isNotBlank()) Text(message,color=if(failed) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
    }
}

@Composable
internal fun rememberAtlasAction():AtlasAction {
    val scope=rememberCoroutineScope()
    return remember(scope){AtlasAction(scope)}
}

internal fun JSONObject.atlasStats()="%.1f км · ↑ %d м · ↓ %d м".format(
    optInt("distance_m")/1000.0,optInt("gain_m"),optInt("loss_m"))

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun NativeAtlas(api: SocialnetApi, section:String, onBack:()->Unit) {
    val geo=section.substringBefore('?')=="search/geo"
    val deep=videoKey(section.substringAfter('/',"").substringBefore('/').lowercase())
    var selected by remember(api,section){mutableStateOf(deep)}
    var tab by remember(api,section){mutableIntStateOf(when(section){"routes"->1;"offline/routes"->3;else->0})}
    val close:()->Unit={if(selected!=null && deep==null)selected=null else onBack()}
    BackHandler(onBack=close)
    Scaffold(topBar={
        TopAppBar(title={Text(when{geo->"Карта публикаций";selected!=null->"Маршрут";else->"Маршруты"})},
            navigationIcon={IconButton(close){Icon(Icons.AutoMirrored.Outlined.ArrowBack,"Назад")}})
    }) { insets ->
        Column(Modifier.padding(insets).consumeWindowInsets(insets).fillMaxSize().padding(horizontal=16.dp)) {
            val id=selected
            when {
                geo -> AtlasGeo(api,section)
                id!=null -> key(api,id) { AtlasDetail(api,id,tab==3,tab==2 || section.endsWith("/team"),section.endsWith("/print"),close) }
                else -> {
                    AtlasChips(listOf("Каталог","Мои","Команды","Офлайн"),tab){tab=it}
                    key(api,tab) { AtlasCatalog(api,tab){ selected=it } }
                }
            }
        }
    }
}

internal fun InputStream.readTrailFile():ByteArray {
    val output=ByteArrayOutputStream()
    val buffer=ByteArray(8192)
    while(true) {
        val n=read(buffer)
        if(n<0)break
        check(output.size()+n<=15*1024*1024){"Файл больше 15 МБ"}
        output.write(buffer,0,n)
    }
    require(output.size()>0){"Пустой файл"}
    return output.toByteArray()
}

@Composable
private fun AtlasCatalog(api:SocialnetApi,tab:Int,open:(String)->Unit) {
    val context=LocalContext.current
    val sync=MobileSync.get(context)
    val action=rememberAtlasAction()
    var rows by remember{mutableStateOf(emptyList<JSONObject>())}
    var cursor by remember{mutableStateOf<String?>(null)}
    var text by remember{mutableStateOf("")}
    var query by remember{mutableStateOf("")}
    var pending by remember{mutableStateOf<Uri?>(null)}
    var trim by remember{mutableIntStateOf(1)}
    val picker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        pending=uri?.takeIf { it.scheme=="content" }
    }

    suspend fun load(more:Boolean) {
        if(tab==3) {rows=sync.withTrails(api){it.list()};return}
        val path=when(tab){
            0->"/routes/catalog?limit=24&q="+Uri.encode(query)
            1->"/routes?limit=24"
            else->"/route-teams"
        }
        val next=if(more)cursor?.toLongOrNull() else null
        val data=api.request(path+if(next==null)"" else "&before="+next,allowOffline=false)
        rows=((if(more)rows else emptyList())+data.objectItems()).filter{videoKey(it.optString("id"))!=null}.distinctBy{it.getString("id")}
        cursor=data.pageCursor()
    }
    LaunchedEffect(api,tab){action.execute{load(false)}}
    pending?.let { uri ->
        AlertDialog(onDismissRequest={pending=null},title={Text("Импортировать GPX?")},text={
            Column {
                Text("Файл с координатами отправится в SocialNet. Маршрут пока виден только вам. Сколько метров скрыть с каждого конца?")
                AtlasChips(listOf("0","200 м","500 м","1 км"),trim){trim=it}
                if(trim==0) Text("Начало и конец пути останутся в треке.",color=MaterialTheme.colorScheme.error)
            }
        },confirmButton={TextButton({
            pending=null
            action.run {
                val bytes=withContext(Dispatchers.IO){checkNotNull(context.contentResolver.openInputStream(uri)).use{it.readTrailFile()}}
                val result=api.uploadTrail(bytes,listOf(0,200,500,1000)[trim])
                open(requireNotNull(videoKey(result.getString("id"))))
            }
        }){Text("Передать")}},dismissButton={TextButton({pending=null}){Text("Отмена")}})
    }
    if(tab==0) Row(verticalAlignment=Alignment.CenterVertically) {
        OutlinedTextField(text,{text=it.take(100)},Modifier.weight(1f),singleLine=true,label={Text("Название, описание")})
        TextButton({action.run{query=text.trim();cursor=null;rows=emptyList();load(false)}},enabled=!action.busy){Text("Найти")}
    }
    if(tab==1) Row(Modifier.horizontalScroll(rememberScrollState())) {
        FilledTonalButton({openSection(context,"record")}){Text("Записать трек")}
        TextButton({picker.launch(arrayOf("*/*"))},enabled=!action.busy){Text("Импорт GPX")}
    }
    if(tab==3) Text("Снимки карты и треки хранятся в этом аккаунте до выхода. Предупреждения могут устареть.",
        style=MaterialTheme.typography.bodySmall)
    action.Feedback()
    LazyColumn(contentPadding=PaddingValues(vertical=12.dp),verticalArrangement=Arrangement.spacedBy(10.dp)) {
        if(!action.busy && rows.isEmpty() && !action.failed) item {
            Text(when(tab){0->"Открытых маршрутов не найдено";1->"Запишите трек или выберите GPX";2->"Пока нет команд";else->"Откройте маршрут и сохраните карту для просмотра без сети."})
        }
        items(rows,key={it.getString("id")}) { route ->
            val id=route.getString("id")
            ElevatedCard(onClick={if(!route.optBoolean("broken"))open(id)},modifier=Modifier.fillMaxWidth()) {
                Row(Modifier.padding(14.dp),verticalAlignment=Alignment.CenterVertically) {
                    Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)) {
                        Text(route.optString("title"),style=MaterialTheme.typography.titleMedium)
                        if(route.has("distance_m")) Text(route.atlasStats(),style=MaterialTheme.typography.bodyMedium)
                        if(tab==1)Text(if(route.optBoolean("public"))"В открытом каталоге" else "Вне каталога",style=MaterialTheme.typography.labelMedium)
                        if(tab==3 && route.has("saved_at")) Text("Сохранено "+feedDate(route.getString("saved_at")))
                        if(route.optString("public_note").isNotBlank())Text(route.optString("public_note"),maxLines=3)
                    }
                    if(route.has("preview")) AtlasSketch(route)
                    if(tab==3) TextButton({action.run {sync.withTrails(api){it.delete(id)};load(false)}},enabled=!action.busy){Text("Убрать")}
                }
            }
        }
        item {
            Row {
                if(cursor!=null) TextButton({action.run{load(true)}},enabled=!action.busy){Text("Загрузить ещё")}
                TextButton({action.run{load(false)}},enabled=!action.busy){Text("Обновить")}
            }
        }
    }
}

@Composable
private fun AtlasSketch(route:JSONObject) {
    val line=remember(route){route.atlasLines().flatten()}
    val fit=remember(line){fitAtlas(line)}
    val color=MaterialTheme.colorScheme.primary
    Canvas(Modifier.size(86.dp)) {
        fun xy(p:AtlasPoint)=center+Offset((wrapAtlas(p.x-fit.center.x)*fit.width*size.width).toFloat(),
            ((p.y-fit.center.y)*fit.width*size.height).toFloat())
        for(i in 1 until line.size)drawLine(color,xy(line[i-1]),xy(line[i]),2.dp.toPx())
        line.firstOrNull()?.let{drawCircle(color,4.dp.toPx(),xy(it))}
    }
}
