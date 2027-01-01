package com.socialnet.mobile

import org.json.JSONObject
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive

internal fun JSONObject.pageCursor():String?=if(isNull("next_cursor"))null else optString("next_cursor").takeIf{it.isNotBlank()&&it!="null"}
internal fun mergeChatLines(old:List<Line>,fresh:List<Line>):List<Line> = (old+fresh).associateBy{it.id}.values.sortedBy{it.id}
// A refreshed latest page is authoritative for its window, including deletions.
internal fun reconcileChatLines(old:List<Line>,fresh:List<Line>,complete:Boolean):List<Line> {
 val boundary=fresh.minOfOrNull{it.id}
 val older=if(complete||boundary==null)emptyList()else old.filter{it.id<boundary}
 return mergeChatLines(older,fresh)
}
internal fun parseChatLine(m:JSONObject,owner:Long):Line{
 val deleted=!m.isNull("deleted_at")
 val encrypted=m.optBoolean("encrypted")
 val attachments=if(deleted || encrypted) emptyList() else m.objectItems("attachments")
 return Line(m.getLong("id"),if(deleted || encrypted) "" else m.optString("body"),m.optString("created_at"),
  attachments.filter{it.optString("kind") !in setOf("photo","voice","video","track")}.map{Pair(it.optString("title").ifBlank{"Файл"},it.optString("url"))},
  m.optLong("sender_id")==owner,attachments.filter{it.optString("kind")=="photo"}.map{it.optString("url")},attachments.filter{it.optString("kind") in setOf("voice","video","track")},encrypted,deleted,
  if(deleted || encrypted)null else chatQuote(m.optJSONObject("reply")),m.optString("kind")=="service",attachments.map{it.optString("kind")})
}
// Reconnect may have missed more than a page. Fetch back to the last known
// message before committing the refreshed window; never leave a silent gap.
internal suspend fun refreshChatWindow(api:SocialnetApi,id:Long,knownNewest:Long?):JSONObject {
 var page=api.request("/conversations/$id/messages?limit=50",allowOffline=false)
 require(page.optJSONArray("items")!=null){"Нет данных переписки"}
 val rows=page.objectItems().toMutableList();var cursor=page.pageCursor();val seen=mutableSetOf<String>()
 require(rows.isNotEmpty()||cursor==null){"Сервер вернул пустую страницу истории с продолжением."}
 while(knownNewest!=null&&cursor!=null&&rows.minOfOrNull{it.getLong("id")}?.let{it>knownNewest}==true){
  currentCoroutineContext().ensureActive()
  require(seen.add(cursor)){"Сервер повторил страницу истории. Повторите синхронизацию."}
  page=api.request("/conversations/$id/messages?limit=50&before=$cursor",allowOffline=false)
  require(page.optJSONArray("items")!=null){"Нет данных переписки"}
  val older=page.objectItems();rows.addAll(older);cursor=page.pageCursor()
  require(older.isNotEmpty()||cursor==null){"Сервер вернул пустую страницу истории с продолжением."}
 }
 return JSONObject().put("items",org.json.JSONArray(rows.distinctBy{it.getLong("id")})).put("next_cursor",cursor?:JSONObject.NULL)
}
// Scan every page rather than presenting the latest fifty messages as a complete search.
internal suspend fun scanChat(api:SocialnetApi,id:Long,onPage:(List<JSONObject>,Boolean)->Unit){
 var cursor:String?=null;val seen=mutableSetOf<String>()
 do {currentCoroutineContext().ensureActive();val page=api.request("/conversations/$id/messages?limit=50"+(cursor?.let{"&before=$it"}?:""));val next=page.pageCursor()
  require(next==null||seen.add(next)){"Сервер повторил страницу истории. Повторите поиск."}
  onPage(page.objectItems(),next==null);cursor=next
 }while(cursor!=null)
}

// The on-screen queue must belong to both the current account and the open chat.
internal fun pendingForChat(state:JSONObject, owner:Long, chat:Long?):List<Pending> {
 if(chat==null || owner<=0L || state.optJSONObject("user")?.optLong("id")!=owner)return emptyList()
 return state.objectItems("queue").filter{it.optLong("conversation")==chat}.map { op ->
  Pending(op.getString("id"),op.optString("body").ifBlank{op.optString("name","Вложение")},
    op.optString("status"),op.optString("error"), pendingAttachments(op))
 }
}

internal fun pendingAttachments(op:JSONObject):List<PendingAttachment> =
 (if(op.has("uploads"))draftUploads(op) else listOf(op)).filter{it.has("name") && (it.has("file_size") || it.has("bytes") || it.has("attachment"))}.map { upload ->
  val status = when {
   upload.has("attachment") -> "uploaded"
   upload.optString("transfer_state") == "failed" -> "failed"
   else -> "queued" // A previous process cannot still be uploading.
  }
  PendingAttachment(upload.getString("id"),upload.optString("name"),status,if(status=="uploaded")100 else 0,upload.optString("transfer_error"),upload.optLong("file_size"))
 }

internal fun chatPreview(last:JSONObject?):String = when {
 last==null -> ""
 !last.isNull("deleted_at") -> "Сообщение удалено"
 last.optBoolean("encrypted") -> "Зашифрованное сообщение"
 last.isNull("body") -> ""
 else -> last.optString("body")
}

internal fun chatPageLines(page:JSONObject,owner:Long,chat:Long):List<Line> {
 require(page.optJSONArray("items")!=null) { "Не удалось загрузить сообщения" }
 return page.objectItems().map { message ->
  require(!message.has("conversation_id") || message.optLong("conversation_id")==chat) { "Беседа изменилась" }
  parseChatLine(message,owner)
 }
}
