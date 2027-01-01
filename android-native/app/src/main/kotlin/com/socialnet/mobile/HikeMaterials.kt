package com.socialnet.mobile

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter
import kotlinx.coroutines.*
import okhttp3.Request
import org.json.JSONObject

private enum class EventFile(val path:String,val mime:String,val prefix:String) {
    CALENDAR("calendar.ics","text/calendar","event"),
    QR("qr.svg","image/svg+xml","event-qr"),
    MEMBERS("participants.csv","text/csv","participants")
}

// Read fresh, authenticated exports. In particular the participant list must
// not be written to the normal offline media cache.
private suspend fun SocialnetApi.eventFile(id:Long,file:EventFile):ByteArray=withContext(Dispatchers.IO) {
    require(id>0)
    val path="/api/v1/events/"+id+"/"+file.path
    for(attempt in 0..1) {
        val request=Request.Builder().url(BuildConfig.SERVER_URL.trimEnd('/')+path)
        for((key,value) in mediaHeaders(path,attempt>0))request.header(key,value)
        networkClient().newCall(request.build()).execute().use {response->
            if(response.isSuccessful) {
                val source=checkNotNull(response.body).source()
                check(!source.request(4*1024*1024+1L)){"Файл больше 4 МБ"}
                return@withContext source.readByteArray()
            }
            if(response.code==402)throw ApiFailure(402,"Экспорт списка доступен с подпиской «Плюс»")
            if(response.code!=401)throw ApiFailure(response.code,"Файл недоступен")
        }
    }
    throw ApiFailure(401,"Войдите в аккаунт повторно")
}

internal fun hikeQrBitmap(id:Long):Bitmap {
    require(id>0)
    val size=512
    val matrix=QRCodeWriter().encode(BuildConfig.SERVER_URL.trimEnd('/')+"/qr/e/"+id,BarcodeFormat.QR_CODE,size,size)
    val pixels=IntArray(size*size){i->if(matrix[i%size,i/size])Color.BLACK else Color.WHITE}
    return Bitmap.createBitmap(pixels,size,size,Bitmap.Config.ARGB_8888)
}

@Composable
internal fun HikeMaterials(api:SocialnetApi,event:JSONObject,admin:Boolean) {
    val id=event.getLong("id")
    val context=LocalContext.current
    val action=rememberAtlasAction()
    var choice by rememberSaveable(id){mutableStateOf("")}
    var stats by remember{mutableStateOf<JSONObject?>(null)}
    var qr by remember{mutableStateOf<Bitmap?>(null)}
    LaunchedEffect(api,id,admin) {
        action.execute {
            qr=withContext(Dispatchers.Default){hikeQrBitmap(id)}
            if(admin) stats=api.request("/events/"+id+"/qr-stats",allowOffline=false)
        }
    }
    val save=rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val uri=result.data?.data
        val file=EventFile.values().firstOrNull{it.name==choice}
        choice=""
        if(result.resultCode==Activity.RESULT_OK&&uri!=null&&uri.scheme=="content"&&file!=null) {
            action.run {
                val bytes=api.eventFile(id,file)
                withContext(Dispatchers.IO){checkNotNull(context.contentResolver.openOutputStream(uri,"wt")).use{it.write(bytes)}}
                action.message="Файл сохранён"
            }
        }
    }
    fun request(file:EventFile) {
        val name=file.prefix+"-"+id+"."+file.path.substringAfterLast('.')
        val intent=Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType(file.mime).putExtra(Intent.EXTRA_TITLE,name)
        choice=file.name
        save.launch(intent)
    }
    Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom=16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
        action.Feedback()
        FilledTonalButton({action.run {
            val route=videoKey(event.optString("route_id"))?.let{api.request("/routes/"+it,allowOffline=false)}
            printAtlas(context,route?:JSONObject(),event)
        }},enabled=!action.busy){Text("Печать памятки")}
        Row(Modifier.horizontalScroll(rememberScrollState())) {
            TextButton({request(EventFile.CALENDAR)},enabled=!action.busy){Text("Календарь ICS")}
            if(admin)TextButton({request(EventFile.MEMBERS)},enabled=!action.busy){Text("Участники CSV · Плюс")}
        }
        if(admin)Text("Список содержит личные данные. Сохраняйте его в защищённой папке.",style=MaterialTheme.typography.bodySmall)
        qr?.let{Image(it.asImageBitmap(),"QR-код события",Modifier.fillMaxWidth().height(228.dp))}
        Row(Modifier.horizontalScroll(rememberScrollState())) {
            TextButton({request(EventFile.QR)},enabled=!action.busy){Text("Скачать SVG")}
            TextButton({
                val intent=Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,
                    BuildConfig.SERVER_URL.trimEnd('/')+"/events/"+id)
                context.startActivity(Intent.createChooser(intent,"Поделиться событием"))
            }){Text("Поделиться")}
        }
        stats?.let { s ->
            Text("Переходы по QR-коду",style=MaterialTheme.typography.titleMedium)
            Text("Всего "+s.optInt("scans")+" · за неделю "+s.optInt("scans_week")+" · записались "+s.optInt("joins"))
            s.objectItems("days").forEach { day ->
                Text(day.optString("day")+" · переходов "+day.optInt("scans")+" · записей "+day.optInt("joins"))
            }
        }
    }
}
