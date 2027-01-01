package com.socialnet.mobile

import java.net.URLEncoder
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.*

internal data class AtlasPoint(val lat:Double, val lon:Double) {
    init { require(lat in -90.0..90.0 && lon in -180.0..180.0) }
    val x get() = (lon+180.0)/360.0
    val y get() = (1.0-asinh(tan(Math.toRadians(lat.coerceIn(-85.05112878,85.05112878))))/PI)/2.0
    val label get() = "%.5f, %.5f".format(java.util.Locale.ROOT, lat, lon)

    companion object {
        fun fromWorld(x:Double,y:Double) = AtlasPoint(
            Math.toDegrees(atan(sinh(PI * (1 - 2 * y.coerceIn(0.0,1.0))))), (x-floor(x))*360-180)
        fun parse(lat:String?,lon:String?):AtlasPoint? {
            val a=lat?.trim()?.replace(',','.')?.toDoubleOrNull() ?: return null
            val b=lon?.trim()?.replace(',','.')?.toDoubleOrNull() ?: return null
            return if(a in -90.0..90.0 && b in -180.0..180.0) AtlasPoint(a,b) else null
        }
    }
}

internal fun wrapAtlas(x:Double):Double = x - floor(x+0.5)
internal data class AtlasViewport(val center:AtlasPoint, val zoom:Int) {
    init { require(zoom in 0..20) }
    val width get() = 1 shl zoom

    fun visible(widthTiles:Double,heightTiles:Double):List<AtlasTile> {
        val x = center.x*width
        val y = center.y*width
        val w = widthTiles.coerceIn(.0,6.0)/2
        val h = heightTiles.coerceIn(.0,4.0)/2
        return buildList {
            for(i in floor(x-w).toInt()..floor(x+w).toInt())
                for(j in max(0,floor(y-h).toInt())..min(width-1,floor(y+h).toInt()))
                    add(AtlasTile(zoom, Math.floorMod(i,width),j))
        }.distinct()
    }
}
internal data class AtlasTile(val zoom:Int,val x:Int,val y:Int) {
    init { require(zoom in 0..20 && x in 0 until (1 shl zoom) && y in 0 until (1 shl zoom)) }
    val path get()="/tiles/"+zoom+"/"+x+"/"+y+".png"
}

internal fun fitAtlas(points:List<AtlasPoint>):AtlasViewport {
    if(points.isEmpty()) return AtlasViewport(AtlasPoint(55.7558,37.6173),10)
    val origin=points.first().x
    val left=points.minOf{wrapAtlas(it.x-origin)}
    val right=points.maxOf{wrapAtlas(it.x-origin)}
    val top=points.minOf{it.y}
    val bottom=points.maxOf{it.y}
    val span=max(right-left,bottom-top).coerceAtLeast(0.000001)
    return AtlasViewport(AtlasPoint.fromWorld(origin+(left+right)/2,(bottom+top)/2),floor(log2(.82/span)).toInt().coerceIn(1,16))
}

internal data class AtlasQuery(
    val point:AtlasPoint, val radius:Int, val kind:String, val sort:String, val text:String,
    val from:String, val until:String
) {
    fun path(offset:Int=0, zone:ZoneId=ZoneId.systemDefault()):String {
        require(radius in 100..100000 && offset in 0..9990 && text.length<=100)
        require(kind in listOf("all","photos","posts") && sort in listOf("newest","distance"))
        val start=from.takeIf{it.isNotBlank()}?.let {LocalDate.parse(it)}
        val end=until.takeIf{it.isNotBlank()}?.let {LocalDate.parse(it)}
        require(start==null || end==null || start<=end)
        val params=linkedMapOf("lat" to point.lat.toString(),"lon" to point.lon.toString(),"radius" to radius.toString(),
            "kind" to kind,"sort" to sort,"q" to text.trim(),"offset" to offset.toString())
        start?.let { params["from"]=it.atStartOfDay(zone).toInstant().toString() }
        end?.let { params["until"]=it.plusDays(1).atStartOfDay(zone).toInstant().toString() }
        return "/search/geo?"+params.entries.joinToString("&"){it.key+"="+URLEncoder.encode(it.value,"UTF-8")}
    }
}

// Only these two server-side templates may route outside SocialNet. Restrict
// the key to URL-encoded data, with no extra query keys, paths or fragments.
internal enum class AtlasProvider(val label:String,val prefix:String) {
    OSM("OpenStreetMap",""),
    TWO_GIS("2ГИС","https://tile0.maps.2gis.com/v2/tiles/online_sd/{z}/{x}/{y}.png?key="),
    YANDEX("Яндекс Карты","https://tiles.api-maps.yandex.ru/v1/tiles/?lang=ru_RU&l=map&maptype=map&projection=web_mercator&x={x}&y={y}&z={z}&apikey=");

    fun accepts(template:String):Boolean {
        if(this==OSM || !template.startsWith(prefix))return false
        val key=template.substring(prefix.length)
        return key.length in 1..6144 && key.all{it in 'a'..'z'||it in 'A'..'Z'||it in '0'..'9'||it in "._-~%+"}
    }

    fun externalURL(template:String,tile:AtlasTile):String {
        require(accepts(template))
        return template.replace("{z}",tile.zoom.toString()).replace("{x}",tile.x.toString()).replace("{y}",tile.y.toString())
    }
}

internal fun AtlasViewport.nearestPin(point:AtlasPoint,pins:List<AtlasPoint>,toleranceInTiles:Double):Int? {
    var best=toleranceInTiles/width
    var index:Int?=null
    pins.forEachIndexed { i,p->
        val distance=hypot(wrapAtlas(p.x-point.x),p.y-point.y)
        if(distance<best){index=i;best=distance}
    }
    return index
}
