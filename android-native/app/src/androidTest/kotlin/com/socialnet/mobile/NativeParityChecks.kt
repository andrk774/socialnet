package com.socialnet.mobile
import android.content.Context
import org.json.JSONObject

internal suspend fun verifyNativeParity(context:Context,generate:Boolean):String{
 val api=MobileSync.get(context).api
 val results=mutableListOf<String>()
 val me=api.request("/users/me");check(me.optLong("id")>0);results+="PASS authenticated account"
 val chats=api.request("/conversations?limit=1");check(chats.has("items"));results+="PASS conversations API"
 chats.objectItems().firstOrNull()?.let{chat->
  val page=api.request("/conversations/${chat.getLong("id")}/messages?limit=1")
  val first=page.objectItems().firstOrNull();page.pageCursor()?.let{cursor->val older=api.request("/conversations/${chat.getLong("id")}/messages?limit=1&before=$cursor");check(older.objectItems().none{it.optLong("id")==first?.optLong("id")});results+="PASS message pagination cursor"}
  api.request("/conversations/${chat.getLong("id")}/scheduled-messages");results+="PASS scheduled messages API"
 }
 api.request("/photo-albums");api.request("/photos");results+="PASS photo albums and library API"
 api.request("/music/catalog");results+="PASS music discovery catalog API"
 val status=api.request("/ai/status");results+="AI images enabled: ${status.optBoolean("images")}; text: ${status.optBoolean("text")}"
 if(generate){check(status.optBoolean("images"));val image=api.request("/ai/generate",JSONObject().put("kind","image").put("prompt","A friendly orange cat waving, one cartoon sticker, no text"));check(image.optString("id").isNotBlank());val sticker=api.request("/stickers",JSONObject().put("id",image.getString("id")).put("title","Кот — проверка ИИ"));val library=api.request("/stickers").objectItems();check(library.any{it.optString("id")==image.getString("id")});val bytes=api.download(api.mediaPath(image.getString("url")));check(bytes.size>1000);results+="PASS real AI image generated, saved to own sticker library, listed and downloaded (${bytes.size} bytes); no chat messages sent"}
 return results.joinToString("\n")
}
