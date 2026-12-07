package com.socialnet.mobile

import org.json.JSONObject
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive

internal fun JSONObject.pageCursor():String?=if(isNull("next_cursor"))null else optString("next_cursor").takeIf{it.isNotBlank()&&it!="null"}
internal fun mergeChatLines(old:List<Line>,fresh:List<Line>):List<Line> = (old+fresh).associateBy{it.id}.values.sortedBy{it.id}
internal fun parseChatLine(m:JSONObject,owner:Long):Line{
 val attachments=m.objectItems("attachments")
 return Line(m.getLong("id"),m.optString("body"),m.optString("created_at"),
  attachments.filter{it.optString("kind") !in setOf("photo","voice","video","track")}.map{Pair(it.optString("title").ifBlank{"Файл"},it.optString("url"))},
  m.optLong("sender_id")==owner,attachments.filter{it.optString("kind")=="photo"}.map{it.optString("url")},attachments.filter{it.optString("kind") in setOf("voice","video","track")})
}
// Scan every page rather than presenting the latest fifty messages as a complete search.
internal suspend fun scanChat(api:SocialnetApi,id:Long,onPage:(List<JSONObject>,Boolean)->Unit){
 var cursor:String?=null;val seen=mutableSetOf<String>()
 do {currentCoroutineContext().ensureActive();val page=api.request("/conversations/$id/messages?limit=50"+(cursor?.let{"&before=$it"}?:""));val next=page.pageCursor()
  require(next==null||seen.add(next)){"Сервер повторил страницу истории. Повторите поиск."}
  onPage(page.objectItems(),next==null);cursor=next
 }while(cursor!=null)
}
