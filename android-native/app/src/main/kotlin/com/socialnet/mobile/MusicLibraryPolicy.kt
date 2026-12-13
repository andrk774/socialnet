package com.socialnet.mobile

import java.net.URI
import java.net.URLDecoder
import java.util.Locale

enum class MusicOrder(val label:String) { SAVED("Порядок плейлиста"), TITLE("По названию"), ARTIST("По исполнителю"), DURATION("По длительности") }
data class MusicLibraryEntry(val id:String,val title:String,val artist:String,val seconds:Long)
// The server uses the filename as a title when the audio has no title tag.
internal fun musicUploadName(displayName:String?, extension:String?):String {
 val name=displayName.orEmpty().substringAfterLast('/').substringAfterLast('\\')
  .filterNot{it.isISOControl()}.trim()
 if(name.isNotEmpty() && name!="." && name!="..")return name
 return if(extension.isNullOrBlank())"track" else "track.$extension"
}

internal fun isMusicStream(url:String,mime:String):Boolean =
 mime.contains("mpegurl",ignoreCase=true) || url.substringBefore('?').substringBefore('#').endsWith(".m3u8",ignoreCase=true)

fun filterMusic(rows:List<MusicLibraryEntry>,query:String,order:MusicOrder):List<MusicLibraryEntry>{
 val words=query.trim().lowercase(Locale.ROOT).split(Regex("\\s+")).filter{it.isNotBlank()}
 val found=rows.filter{r->val text=(r.title+" "+r.artist).lowercase(Locale.ROOT);words.all{it in text}}
 return when(order){
  MusicOrder.SAVED->found
  MusicOrder.TITLE->found.sortedBy{it.title.lowercase(Locale.ROOT)}
  MusicOrder.ARTIST->found.sortedWith(compareBy<MusicLibraryEntry>{it.artist.lowercase(Locale.ROOT)}.thenBy{it.title.lowercase(Locale.ROOT)})
  MusicOrder.DURATION->found.sortedBy{it.seconds.coerceAtLeast(0)}
 }
}
fun musicDuration(seconds:Long):String {val n=seconds.coerceAtLeast(0);return if(n>=3600)"${n/3600} ч ${n/60%60} мин"else "${n/60}:${(n%60).toString().padStart(2,'0')}"}
fun toggleMusicSelection(selected:Set<String>,id:String)=if(id in selected)selected-id else selected+id
fun selectVisibleMusic(selected:Set<String>,visible:Set<String>)=if(visible.isNotEmpty()&&selected.containsAll(visible))selected-visible else selected+visible
fun moveMusic(ids:List<String>,id:String,delta:Int):List<String>{val from=ids.indexOf(id);val to=from+delta;if(from<0||to !in ids.indices)return ids;return ids.toMutableList().apply{removeAt(from);add(to,id)}}

object MusicLinks {
 private val uuid=Regex("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")
 fun share(base:String,id:String):String {require(uuid.matches(id));return base.trimEnd('/')+"/music?track="+id.lowercase(Locale.ROOT)}
 fun track(url:String?,base:String):String?=runCatching{
  val u=URI(url?:return null);val b=URI(base)
  if(u.scheme!="https"||!u.host.equals(b.host,true)||u.port!=b.port||u.userInfo!=null||u.path!="/music"||u.fragment!=null)return null
  val values=u.rawQuery.orEmpty().split('&').map{it.split('=',limit=2)}.filter{it[0]=="track"}
  if(values.size!=1)return null
  URLDecoder.decode(values.single().getOrNull(1).orEmpty(),"UTF-8").takeIf{uuid.matches(it)}?.lowercase(Locale.ROOT)
 }.getOrNull()
}
