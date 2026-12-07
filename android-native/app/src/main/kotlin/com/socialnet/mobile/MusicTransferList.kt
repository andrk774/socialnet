package com.socialnet.mobile

import java.util.Locale

internal data class MusicTransferEntry(val artist:String,val title:String)
internal fun transferKey(value:String)=value.trim().lowercase(Locale.ROOT).replace(Regex("\\s+")," ")
// Search API accepts 2–64 Unicode code points, while a transfer row allows 200.
// Prefer artist + title to avoid unrelated versions crowding the first 50 hits.
internal fun transferQuery(entry:MusicTransferEntry):String {
 val combined=transferKey(entry.artist)+" "+transferKey(entry.title)
 if(combined.codePointCount(0,combined.length)<=64)return combined
 val title=transferKey(entry.title)
 val value=if(title.codePointCount(0,title.length)>=2)title else transferKey(entry.artist)
 return value.substring(0,value.offsetByCodePoints(0,minOf(64,value.codePointCount(0,value.length))))
}
internal fun parseTransferList(text:String):List<MusicTransferEntry>{
 require(text.length<=64000){"Список слишком большой. Разделите его на части."}
 val lines=text.lineSequence().map{it.trim().removePrefix("\uFEFF")}.filter{it.isNotBlank()}.toList()
 require(lines.isNotEmpty()){ "Добавьте список треков." }
 require(lines.size<=200){"Можно перенести до 200 строк за один раз."}
 return lines.mapIndexed { index,line ->
  val parts=line.split(Regex("\\s+[—–-]\\s+"),limit=2)
  require(parts.size==2&&parts.all{it.isNotBlank()&&it.length<=200}&&!line.contains("://")){"Строка ${index+1}: используйте формат «Исполнитель — Название»."}
  MusicTransferEntry(parts[0].trim(),parts[1].trim())
 }.distinctBy{transferKey(it.artist)+"\u0000"+transferKey(it.title)}
}
