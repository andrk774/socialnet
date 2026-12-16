package com.socialnet.mobile

import java.net.URI

internal object VkImportPolicy {
 const val AUDIO_LIMIT=50*1024*1024
 const val COVER_LIMIT=5*1024*1024
 private fun uri(raw:String,fragmentAllowed:Boolean=false)=runCatching{URI(raw).takeIf{it.scheme=="https"&&it.rawUserInfo==null&&it.port==-1&&(fragmentAllowed||it.rawFragment==null)}}.getOrNull()
 fun page(raw:String):Boolean=uri(raw,true)?.host in listOf("vk.com","vk.ru","www.vk.com","www.vk.ru","m.vk.com","m.vk.ru")
 fun navigation(raw:String):Boolean=uri(raw,true)?.host in listOf("vk.com","vk.ru","www.vk.com","www.vk.ru","m.vk.com","m.vk.ru","id.vk.com","id.vk.ru","login.vk.com","login.vk.ru","oauth.vk.com","oauth.vk.ru")
 fun media(raw:String,cover:Boolean=false):Boolean {
  val host=uri(raw)?.host?.lowercase()?:return false
  val domains=if(cover)listOf("vkuserphoto.ru","vkuserphoto.net","vkuserphoto.com","userapi.com","vk.me") else listOf("vkuseraudio.ru","vkuseraudio.net","vkuseraudio.com","useraudio.net","useraudio.com","vk-cdn.net","okcdn.ru")
  return domains.any{host==it||host.endsWith(".$it")}
 }
 fun manifest(raw:String)=media(raw)&&runCatching{URI(raw).path.lowercase().let{it.endsWith(".mpd")||it.endsWith(".m3u8")}}.getOrDefault(false)
 fun filename(artist:String,title:String,ext:String)=("$artist — $title".replace(Regex("[<>:\"/\\\\|?*\\p{Cntrl}]"),"_").trim().take(100).ifBlank{"audio"})+".$ext"
 fun extension(bytes:ByteArray):String {
  require(bytes.size>=12){"Пустой или повреждённый файл"}
  fun at(n:Int,s:String)=s.indices.all{bytes.getOrNull(n+it)?.toInt()==s[it].code}
  return when {
   at(4,"ftyp")->"m4a"
   at(0,"OggS")->"ogg"
   at(0,"fLaC")->"flac"
   at(0,"RIFF")&&at(8,"WAVE")->"wav"
   at(0,"ID3")->"mp3" // MediaExtractor subsequently checks the actual track.
   bytes[0].toInt() and 255==255&&bytes[1].toInt() and 246==240->"aac"
   bytes[0].toInt() and 255==255&&bytes[1].toInt() and 224==224->"mp3"
   else->error("Формат аудиофайла не распознан")
  }
 }
}
