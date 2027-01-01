package com.socialnet.mobile

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.*
import kotlinx.coroutines.*
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.*

internal fun JSONObject.atlasPoint()=AtlasPoint.parse(optString("lat"),optString("lon"))
private fun JSONArray.linePoints()=(0 until length()).mapNotNull { i ->
    val pair=optJSONArray(i) ?: return@mapNotNull null
    AtlasPoint.parse(pair.optString(0),pair.optString(1))
}

internal fun JSONObject.atlasLines():List<List<AtlasPoint>> {
    val detail=optJSONArray("detail") ?: return listOfNotNull(optJSONArray("preview")?.linePoints())
    return (0 until detail.length()).mapNotNull { detail.optJSONArray(it)?.linePoints() }
}

internal data class AtlasLayer(val view:AtlasViewport, val tiles:Map<AtlasTile,ByteArray>, val credit:String) {
    fun snapshot()=JSONObject().put("lat",view.center.lat).put("lon",view.center.lon)
        .put("zoom",view.zoom).put("credit",credit)
        .put("tiles",JSONObject().apply {
            var total=0
            for ((tile,bytes) in tiles) {
                total+=bytes.size
                if(total>4*1024*1024) break
                put(tile.path,Base64.encodeToString(bytes,Base64.NO_WRAP))
            }
        })
}

private fun decodeAtlas(bytes:ByteArray): ImageBitmap? {
    val bounds=BitmapFactory.Options().apply{inJustDecodeBounds=true}
    BitmapFactory.decodeByteArray(bytes,0,bytes.size,bounds)
    if(bounds.outWidth !in 1..512 || bounds.outHeight !in 1..512) return null
    if(bounds.outMimeType !in setOf("image/jpeg","image/png","image/webp"))return null
    val options=BitmapFactory.Options().apply{if(max(bounds.outWidth,bounds.outHeight)>256)inSampleSize=2}
    return BitmapFactory.decodeByteArray(bytes,0,bytes.size,options)?.asImageBitmap()
}

// Only fetch the visible viewport. Third-party layers require an explicit
// choice every time this screen is opened. No bearer token is sent for tiles.
@Composable
internal fun AtlasMap(
    api:SocialnetApi, initial:AtlasViewport,
    lines:List<List<AtlasPoint>> = emptyList(), pins:List<AtlasPoint> = emptyList(),
    focus:AtlasPoint?=null, radius:Int=0, offline:JSONObject?=null,
    visibleLayer:(AtlasLayer)->Unit={}, onPin:((Int)->Unit)?=null, pick:(AtlasPoint)->Unit
) {
    var view by remember(initial){mutableStateOf(initial)}
    val onPick by rememberUpdatedState(pick)
    val selectPin by rememberUpdatedState(onPin)
    val markers by rememberUpdatedState(pins)
    val onLayer by rememberUpdatedState(visibleLayer)
    var size by remember{mutableStateOf(IntSize.Zero)}
    var config by remember(api,offline){mutableStateOf<JSONObject?>(null)}
    var configFailed by remember(api,offline){mutableStateOf(false)}
    val tileSize=with(LocalDensity.current){214.dp.roundToPx()}
    val visible=view.visible(size.width.toDouble()/tileSize,size.height.toDouble()/tileSize)
    val maxZoom=if(offline!=null) 19 else (config?.optInt("max_zoom",18)?:18).coerceIn(1,19)
    var provider by remember(api,offline){mutableStateOf(AtlasProvider.OSM)}
    var pending by remember(api,offline){mutableStateOf<AtlasProvider?>(null)}
    val external=provider!=AtlasProvider.OSM
    val templates=remember(config) { mapOf(
        AtlasProvider.TWO_GIS to config?.optString("twogis_tiles").orEmpty(),
        AtlasProvider.YANDEX to config?.optString("yandex_tiles").orEmpty()
    ).filter{it.key.accepts(it.value)} }
    val enabled=if(external) provider in templates else config?.optBoolean("osm_enabled")==true
    val credit=if(external)"© "+provider.label else offline?.optString("credit") ?: config?.optString("attribution")?.replace(Regex("<[^>]*>"),"")
        ?.ifBlank { null } ?: "© OpenStreetMap contributors"
    val bitmaps=remember(api,offline,provider){mutableStateMapOf<AtlasTile,ImageBitmap>()}
    val raw=remember(api,offline,provider){mutableStateMapOf<AtlasTile,ByteArray>()}
    val color=MaterialTheme.colorScheme.primary
    val accent=MaterialTheme.colorScheme.tertiary
    val grid=MaterialTheme.colorScheme.outline.copy(alpha=.18f)


    LaunchedEffect(api,offline) {
        if(offline==null) {
            try { config=api.request("/client-config",allowOffline=false).getJSONObject("map") }
            catch(e:CancellationException){throw e}
            catch(_:Exception){configFailed=true}
        }
    }
    LaunchedEffect(maxZoom) { if(view.zoom>maxZoom) view=view.copy(zoom=maxZoom) }
    LaunchedEffect(visible,enabled,offline,provider,size.width>0) {
        bitmaps.keys.toList().filterNot{it in visible}.forEach {bitmaps.remove(it);raw.remove(it)}
        if(size.width==0 || (!enabled && offline==null)) return@LaunchedEffect
        if(offline==null) delay(180)
        for(tile in visible) {
            if(tile in bitmaps) continue
            try {
                val (bytes,image)=withContext(Dispatchers.IO) {
                    val data=if(offline!=null) {
                        Base64.decode(offline.getJSONObject("tiles").getString(tile.path),Base64.NO_WRAP)
                    } else {
                        val url=if(external)provider.externalURL(templates.getValue(provider),tile)
                                else BuildConfig.SERVER_URL.trimEnd('/')+tile.path
                        val req=Request.Builder().url(url).build()
                        val client=api.networkClient().newBuilder().followRedirects(false).followSslRedirects(false)
                            .cookieJar(okhttp3.CookieJar.NO_COOKIES).build()
                        client.newCall(req).execute().use { resp ->
                            check(resp.isSuccessful)
                            val source=checkNotNull(resp.body).source()
                            check(!source.request(1_048_577L))
                            source.readByteArray()
                        }
                    }
                    data to checkNotNull(decodeAtlas(data))
                }
                if(!external && raw.values.sumOf{it.size}+bytes.size<=4*1024*1024)raw[tile]=bytes
                bitmaps[tile]=image
            } catch(e:CancellationException){throw e}
            catch(_:Exception){ /* Geometry and waypoints still work on an empty basemap. */ }
        }
    }
    SideEffect { onLayer(AtlasLayer(view,raw.toMap(),credit)) }

    pending?.let{option->
        AlertDialog(onDismissRequest={pending=null},title={Text("Показать карту «"+option.label+"»?")},
            text={Text("Сервис получит IP-адрес и область просмотра карты. Слой доступен только онлайн. Для офлайн-копии используйте OpenStreetMap.")},
            confirmButton={TextButton({provider=option;pending=null}){Text("Подключить")}},
            dismissButton={TextButton({pending=null}){Text("Отмена")}})
    }
    Column {
        if(templates.isNotEmpty() && offline==null) {
            val options=listOf(AtlasProvider.OSM)+templates.keys
            val labels=options.map { if(it==AtlasProvider.OSM && config?.optBoolean("osm_enabled")!=true)"Схема" else it.label }
            AtlasChips(labels,options.indexOf(provider)){index->
                val next=options[index]
                if(next==AtlasProvider.OSM)provider=next else if(provider!=next)pending=next
            }
        }
        Box(Modifier.fillMaxWidth().height(262.dp).clip(RoundedCornerShape(20.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant).onSizeChanged{size=it}) {
            Canvas(Modifier.fillMaxSize().pointerInput(tileSize,maxZoom,initial) {
                var pinch=1f
                detectTransformGestures { _,pan,factor,_ ->
                    val world=view.width.toDouble()*tileSize
                    pinch*=factor
                    val dz=when { pinch>1.5f->1; pinch<.68f->-1; else->0 }
                    if(dz!=0) pinch=1f
                    view=AtlasViewport(AtlasPoint.fromWorld(view.center.x-pan.x/world,view.center.y-pan.y/world),
                        (view.zoom+dz).coerceIn(1,maxZoom))
                }
            }.pointerInput(tileSize,initial) {
                detectTapGestures { p ->
                    val world=view.width.toDouble()*tileSize
                    val point=AtlasPoint.fromWorld(view.center.x+(p.x-size.width/2)/world,view.center.y+(p.y-size.height/2)/world)
                    val index=view.nearestPin(point,markers,18.0/214.0)
                    val select=selectPin
                    if(index!=null && select!=null)select(index) else onPick(point)
                }
            }) {
                val world=view.width.toDouble()*tileSize
                fun projected(p:AtlasPoint)=center+Offset((wrapAtlas(p.x-view.center.x)*world).toFloat(),((p.y-view.center.y)*world).toFloat())
                for(t in visible) {
                    val x=(center.x+wrapAtlas((t.x+.5)/view.width-view.center.x)*world-tileSize/2).roundToInt()
                    val y=(center.y+(t.y-view.center.y*view.width)*tileSize).roundToInt()
                    val bitmap=bitmaps[t]
                    if(bitmap!=null) drawImage(bitmap,dstOffset=IntOffset(x,y),dstSize=IntSize(tileSize,tileSize))
                    else drawRect(grid,Offset(x.toFloat(),y.toFloat()),androidx.compose.ui.geometry.Size(tileSize.toFloat(),tileSize.toFloat()),style=Stroke(1f))
                }
                lines.forEach { points ->
                    val path=Path()
                    points.forEachIndexed { index,p ->
                        val xy=projected(p)
                        if(index==0) path.moveTo(xy.x,xy.y) else path.lineTo(xy.x,xy.y)
                    }
                    drawPath(path,Color.White,style=Stroke(6.dp.toPx()))
                    drawPath(path,color,style=Stroke(3.dp.toPx()))
                }
                for (pin in pins) {
                    drawCircle(Color.White,7.dp.toPx(),projected(pin))
                    drawCircle(accent,5.dp.toPx(),projected(pin))
                }
                focus?.let { p ->
                    if(radius>0) {
                        val r=(radius*world/(40_075_017*cos(Math.toRadians(p.lat)).coerceAtLeast(.08))).toFloat()
                        drawCircle(color.copy(alpha=.12f),r,projected(p))
                        drawCircle(color,r,projected(p),style=Stroke(1.dp.toPx()))
                    }
                    drawCircle(Color.White,10.dp.toPx(),projected(p))
                    drawCircle(color,7.dp.toPx(),projected(p))
                }
            }
            Column(Modifier.align(Alignment.TopEnd).padding(8.dp)) {
                listOf(1,-1).forEach { delta ->
                    FilledTonalIconButton({view=view.copy(zoom=view.zoom+delta)},enabled=view.zoom+delta in 1..maxZoom) {
                        Text(if(delta==1)"+" else "−",style=MaterialTheme.typography.titleLarge)
                    }
                }
                TextButton({view=initial.copy(zoom=initial.zoom.coerceAtMost(maxZoom))}){Text("Сброс")}
            }
            if(bitmaps.isNotEmpty()) Text(credit,Modifier.align(Alignment.BottomStart).background(Color.White.copy(alpha=.88f))
                .padding(4.dp),color=Color.Black,style=MaterialTheme.typography.labelSmall)
        }
        if((config!=null && !enabled) || configFailed || (offline!=null && bitmaps.isEmpty()))
            Text("Схема без фоновой карты", style=MaterialTheme.typography.labelMedium)
    }
}
