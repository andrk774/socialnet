package com.socialnet.mobile

import android.util.Xml
import org.xmlpull.v1.XmlPullParser

// Check user-selected files locally, before transmitting any bytes. Mirrors
// the GPX limits on the server, which also validates and strips timestamps.
internal fun validateTrail(bytes:ByteArray) {
    require(bytes.size in 1..15*1024*1024){"Выберите GPX размером до 15 МБ."}
    val doctype="<!DOCTYPE".toByteArray()
    val entity="<!ENTITY".toByteArray()
    fun startsAt(index:Int,tag:ByteArray)=index+tag.size<=bytes.size && tag.indices.all{bytes[index+it]==tag[it]}
    for(i in bytes.indices) {
        require(bytes[i].toInt()!=0){"Сохраните GPX в UTF-8."}
        if(bytes[i].toInt()==60) require(!startsAt(i,doctype)&&!startsAt(i,entity)){"В GPX недопустимы объявления DTD."}
    }
    val stack=ArrayList<String>(32)
    var points=0
    var waypoints=0
    var segments=0
    var seenRoot=false
    try {
        val reader=Xml.newPullParser()
        reader.setFeature(XmlPullParser.FEATURE_PROCESS_DOCDECL,false)
        reader.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES,true)
        reader.setInput(bytes.inputStream(),"UTF-8")
        while(true) {
            when(reader.nextToken()) {
                XmlPullParser.END_DOCUMENT -> break
                XmlPullParser.DOCDECL -> error("Недопустимое объявление документа")
                XmlPullParser.START_TAG -> {
                    val tag=reader.name
                    val parent=stack.lastOrNull()
                    if(parent==null) {
                        check(tag=="gpx"&&!seenRoot)
                        seenRoot=true
                    }
                    check(stack.size<32)
                    stack.add(tag)
                    if(tag=="trkseg")check(++segments<=200)
                    val waypoint=tag=="wpt" && parent=="gpx"
                    val trackPoint=(tag=="trkpt" && parent=="trkseg") || (tag=="rtept" && parent=="rte")
                    if(waypoint || trackPoint) {
                        if(waypoint) check(++waypoints<=500) else check(++points<=200000)
                        val lat=requireNotNull(reader.getAttributeValue(null,"lat")).trim().toDouble()
                        val lon=requireNotNull(reader.getAttributeValue(null,"lon")).trim().toDouble()
                        check(lat in -90.0..90.0 && lon in -180.0..180.0)
                    }
                }
                XmlPullParser.END_TAG -> check(stack.removeAt(stack.lastIndex)==reader.name)
            }
        }
        check(seenRoot&&stack.isEmpty())
    }catch(_:Exception) {
        // Never surface parser messages containing coordinates or file contents.
        throw IllegalArgumentException("Проверьте формат GPX, координаты и ограничения числа точек.")
    }
    require(points>=2){"В GPX должны быть как минимум две точки маршрута."}
}
