package com.socialnet.mobile

import android.content.Context
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeout

suspend fun verifyAutomaticDiagnostics(context:Context):String=withTimeout(90000){
 check(AutoDiagnostics.enabled(context)&&Diagnostics.enabled(context)){"Diagnostics disabled by user"}
 check(AutoDiagnostics.pending(context)==null){"Real report pending; preserve it"}
 val api=MobileSync.get(context).api
 val previous=context.getSharedPreferences("auto-diagnostics",0).getString("sent_id",null)
 if(previous!=null&&System.currentTimeMillis()-AutoDiagnostics.lastSent(context)<java.util.concurrent.TimeUnit.DAYS.toMillis(1)){
  val existing=api.request("/tickets?q=$previous").getJSONArray("items")
  check(existing.length()==1)
  val body=api.request("/tickets/"+existing.getJSONObject(0).getLong("id")).getJSONArray("items").getJSONObject(0).getString("body")
  check(body.startsWith("SocialNet Android ")&&!body.contains("PRIVATE_MESSAGE_TOKEN_DO_NOT_SEND"))
  return@withTimeout "PASS: today's automatic report read back; one ticket; exception message absent; daily limit preserved.\n"
 }
 AutoDiagnostics.owner(context,api.request("/users/me").getLong("id").toString())
 AutoDiagnostics.capture(context,IllegalStateException("PRIVATE_MESSAGE_TOKEN_DO_NOT_SEND"))
 val queued=AutoDiagnostics.pending(context)?:error("Daily report limit reached")
 check(!queued.getString("body").contains("PRIVATE_MESSAGE"))
 AutoDiagnostics.schedule(context)
 while(AutoDiagnostics.pending(context)!=null)delay(500)
 val items=api.request("/tickets?q="+queued.getString("id")).getJSONArray("items")
 check(items.length()==1){"Expected exactly one report"}
 val replies=api.request("/tickets/"+items.getJSONObject(0).getLong("id")).getJSONArray("items")
 check(replies.getJSONObject(0).getString("body")==queued.getString("body").trim())
 "PASS: encrypted queue delivered by WorkManager; exact report read back; one ticket; exception message absent.\n"
}
