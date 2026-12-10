package com.socialnet.mobile

import android.app.Instrumentation
import android.app.NotificationManager
import android.content.Intent
import android.view.accessibility.AccessibilityNodeInfo
import androidx.activity.compose.setContent
import androidx.compose.material3.Surface
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import com.socialnet.mobile.theme.MangoTheme
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okhttp3.MediaType.Companion.toMediaType
import org.json.JSONObject
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList

/** Local fixtures only: no notification mutations or messages reach the server. */
fun verifyNotificationUI(i: Instrumentation): String {
    val c=i.targetContext
    check(!MobileSync.get(c).api.hasSession()) { "Use a signed-out QA emulator" }
    val avatar=android.graphics.Bitmap.createBitmap(64,64,android.graphics.Bitmap.Config.ARGB_8888).apply{eraseColor(android.graphics.Color.rgb(53,128,220))}
    val notification=ConversationNotifications.build(c,42,91,501,"Анна · проверка","Сообщение для проверки",androidx.core.graphics.drawable.IconCompat.createWithBitmap(avatar))
    val style=checkNotNull(androidx.core.app.NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(notification))
    check(style.messages.single().person?.name=="Анна · проверка" && style.messages.single().person?.icon!=null)
    check(style.messages.single().text=="Сообщение для проверки")
    check(notification.visibility==android.app.Notification.VISIBILITY_PRIVATE)
    check(notification.publicVersion.extras.getCharSequence(android.app.Notification.EXTRA_TEXT)=="Новое сообщение")
    check(notification.actions.size==2)
    check(notification.actions[0].title=="Ответить" && notification.actions[0].remoteInputs.single().resultKey==ConversationNotifications.REPLY)
    check(notification.actions[1].title=="Прочитано" && notification.actions[1].remoteInputs.isNullOrEmpty())
    check(notification.extras.getLong(ConversationNotifications.MESSAGE_ID)==501L)
    checkNotificationReadOwner(c)
    check(ConversationNotifications.build(c,42,91,502,"Анна","Зашифрованное сообщение",reply=false).actions.isNullOrEmpty())
    val calls=CopyOnWriteArrayList<String>();var removed=false
    val api=SocialnetApi(c)
    val fixture=OkHttpClient.Builder().addInterceptor { chain ->
        val request=chain.request();val path=request.url.encodedPath.removePrefix("/api/v1")
        calls.add(request.method+" "+path)
        val body=when {
            path=="/notifications/901"&&request.method=="DELETE"->{removed=true;"{}"}
            path=="/notifications/902/mute"->"{}"
            path=="/notifications"->JSONObject().put("items",org.json.JSONArray().also{a->
                if(!removed)a.put(JSONObject().put("id",901).put("type","mention").put("body","Упомянул вас в обсуждении маршрута").put("created_at","2026-12-06T08:00:00Z").put("read",false))
                a.put(JSONObject().put("id",902).put("type","friend_request").put("body","Новая заявка в друзья").put("created_at","2026-12-06T07:00:00Z").put("read",true))
            }).put("next_cursor",JSONObject.NULL).toString()
            path=="/users/me/notification-settings"->"{\"settings\":{\"push_enabled\":true,\"muted_types\":[]},\"available_types\":[\"mention\",\"friend_request\"]}"
            else->error("Unexpected fixture request: "+request.method+" "+path)
        }
        Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(200).message("Fixture").body(body.toResponseBody("application/json".toMediaType())).build()
    }.build()
    fun field(name:String,value:Any){SocialnetApi::class.java.getDeclaredField(name).apply{isAccessible=true}.set(api,value)}
    field("token","local-fixture-only");field("routedClient",fixture);field("clientKey",api.connectionKey())
    val activity=i.startActivitySync(Intent(c,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as MainActivity
    fun nodes(text:String):List<AccessibilityNodeInfo> {
        val matches=mutableListOf<AccessibilityNodeInfo>()
        fun visit(node:AccessibilityNodeInfo?) {
            if(node==null)return
            if(node.text?.toString()?.contains(text)==true||node.contentDescription?.toString()?.contains(text)==true)matches.add(node)
            for(j in 0 until node.childCount)visit(node.getChild(j))
        }
        visit(i.uiAutomation.rootInActiveWindow)
        return matches
    }
    fun waitFor(text:String) { repeat(60){if(nodes(text).isNotEmpty())return;Thread.sleep(100)};error("Missing text: $text") }
    fun clickText(text:String){waitFor(text);var node=nodes(text).first();while(!node.isClickable&&node.parent!=null)node=node.parent;check(node.performAction(AccessibilityNodeInfo.ACTION_CLICK)){"Click failed: $text"};Thread.sleep(250)}
    fun menu(){
        fun find(n:AccessibilityNodeInfo?):AccessibilityNodeInfo? {if(n==null)return null;if(n.contentDescription?.toString()=="Действия с уведомлением")return n;for(j in 0 until n.childCount)find(n.getChild(j))?.let{return it};return null}
        var node=find(i.uiAutomation.rootInActiveWindow)?:error("No notification menu")
        while(!node.isClickable&&node.parent!=null)node=node.parent
        check(node.performAction(AccessibilityNodeInfo.ACTION_CLICK));Thread.sleep(250)
    }
    try {
        i.runOnMainSync{activity.setContent{MangoTheme{Surface(Modifier.fillMaxSize()){NativeNotifications(api){_,_->}}}}}
        waitFor("Упомянул вас в обсуждении маршрута");menu();waitFor("Не уведомлять");waitFor("Настроить");waitFor("Убрать из списка")
        val image=i.uiAutomation.takeScreenshot();File(c.getExternalFilesDir(null),"notification-menu.png").outputStream().use{image.compress(android.graphics.Bitmap.CompressFormat.PNG,100,it)}
        clickText("Убрать из списка");waitFor("Уведомление убрано из списка");check(calls.contains("DELETE /notifications/901"))
        menu();clickText("Не уведомлять");waitFor("Уведомления этого типа отключены");check(calls.contains("POST /notifications/902/mute"))
        menu();clickText("Настроить");waitFor("Мгновенные уведомления")
        // Permission is granted only by the QA harness; real installs ask the user.
        i.uiAutomation.executeShellCommand("pm grant ${c.packageName} android.permission.POST_NOTIFICATIONS").close()
        Thread.sleep(250);check(NotificationSetup.allowed(c));BackgroundNotifications.notify(c)
        val manager=c.getSystemService(NotificationManager::class.java)
        manager.notify("socialnet-chat-qa",1,notification)
        i.uiAutomation.executeShellCommand("cmd statusbar expand-notifications").close();waitFor("Анна · проверка");Thread.sleep(400)
        i.uiAutomation.takeScreenshot()?.let{image->File(c.cacheDir,"conversation-notification.png").outputStream().use{image.compress(android.graphics.Bitmap.CompressFormat.PNG,100,it)};image.recycle()}
        i.uiAutomation.executeShellCommand("cmd statusbar collapse").close()
        repeat(20){if(manager.activeNotifications.any{it.tag=="socialnet-notifications"})return "PASS: native menu, own-row removal, category mute, settings navigation and Android notification renderer; all API writes intercepted locally.\n";Thread.sleep(100)}
        error("Android notification was not posted")
    } catch(e:Throwable) {
        val image=i.uiAutomation.takeScreenshot();File(c.getExternalFilesDir(null),"notification-failure.png").outputStream().use{image.compress(android.graphics.Bitmap.CompressFormat.PNG,100,it)}
        throw IllegalStateException("Fixture calls: "+calls.joinToString()+"; "+e.message,e)
    } finally {
        c.getSystemService(NotificationManager::class.java).cancel("socialnet-notifications",1)
        c.getSystemService(NotificationManager::class.java).cancel("socialnet-chat-qa",1)
        i.runOnMainSync{activity.finish()};api.screenCache.clear();fixture.connectionPool.evictAll()
    }
}

/** Identity must be checked under the same lock as the write; a rejected write is never replayed. */
private fun checkNotificationReadOwner(c:android.content.Context)=kotlinx.coroutines.runBlocking {
    val calls=CopyOnWriteArrayList<String>();var owner=43L;var rejectWrite=false
    val api=SocialnetApi(c)
    val fixture=OkHttpClient.Builder().addInterceptor { chain ->
        val request=chain.request();val path=request.url.encodedPath.removePrefix("/api/v1")
        calls.add(request.method+" "+path)
        val body=when(path){
            "/users/me"->JSONObject().put("id",owner).toString()
            "/conversations/91/read"->{
                check(request.method=="POST")
                val buffer=okio.Buffer();request.body!!.writeTo(buffer)
                check(JSONObject(buffer.readUtf8()).getLong("up_to")==501L)
                "{}"
            }
            else->error("Unexpected notification action: $path")
        }
        Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(if(rejectWrite&&path.endsWith("/read"))401 else 200).message("Fixture").body(body.toResponseBody("application/json".toMediaType())).build()
    }.build()
    fun field(name:String,value:Any){SocialnetApi::class.java.getDeclaredField(name).apply{isAccessible=true}.set(api,value)}
    field("token","local-fixture-only");field("routedClient",fixture);field("clientKey",api.connectionKey())
    try {
        check(!api.markReadFromNotification(42,91,501));check(calls.toList()==listOf("GET /users/me"))
        calls.clear();owner=42
        check(api.markReadFromNotification(42,91,501));check(calls.toList()==listOf("GET /users/me","POST /conversations/91/read"))
        calls.clear();rejectWrite=true
        val failure=runCatching{api.markReadFromNotification(42,91,501)}.exceptionOrNull()
        check(failure is ApiFailure && failure.status==401)
        check(calls.toList()==listOf("GET /users/me","POST /conversations/91/read"))
        val now=java.time.Instant.parse("2026-12-08T10:00:00Z")
        check(notificationAge("2026-12-08T09:59:10Z",now)=="сейчас")
        check(notificationAge("2026-12-08T08:00:00Z",now)=="2 ч")
        check(notificationAge("invalid",now)=="")
    } finally {fixture.connectionPool.evictAll()}
}
