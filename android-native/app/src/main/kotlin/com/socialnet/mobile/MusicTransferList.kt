package com.socialnet.mobile

import java.util.Locale

internal data class MusicTransferEntry(val artist:String,val title:String)
internal fun transferKey(value:String)=value.trim().lowercase(Locale.ROOT).replace(Regex("\\s+")," ")
internal fun parseTransferList(text:String):List<MusicTransferEntry>{
 require(text.length<=64000){"Список слишком большой. Разделите его на части."}
 val lines=text.lineSequence().map{it.trim().removePrefix("\uFEFF")}.filter{it.isNotBlank()}.toList()
 require(lines.isNotEmpty()){ "Добавьте список треков." }
 require(lines.size<=200){"Можно перенести до 200 строк за один раз."}
 return lines.mapIndexed { index,line ->
  val parts=line.split(Regex("\\s+[—–-]\\s+"),limit=2)
  require(parts.size==2&&parts.all{it.isNotBlank()&&it.codePointCount(0,it.length)<=200}&&!line.contains("://")){"Строка ${index+1}: используйте формат «Исполнитель — Название»."}
  MusicTransferEntry(parts[0].trim(),parts[1].trim())
 }.distinctBy{transferKey(it.artist)+"\u0000"+transferKey(it.title)}
}
