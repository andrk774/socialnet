package com.socialnet.mobile

import android.app.Instrumentation
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.view.accessibility.AccessibilityNodeInfo
import androidx.activity.compose.setContent
import androidx.compose.material3.Surface
import androidx.compose.runtime.MutableState
import androidx.lifecycle.viewModelScope
import com.socialnet.mobile.theme.MangoTheme
import kotlinx.coroutines.cancel
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okhttp3.MediaType.Companion.toMediaType
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File

/** Real Compose screens, isolated fixture requests. Requires a signed-out QA emulator. */
internal fun verifySocialDesign(i: Instrumentation, refreshOnly: Boolean = false, recommendationsOnly: Boolean = false): String {
    val c = i.targetContext
    val api = MobileSync.get(c).api
    check(!api.hasSession()) { "Use a signed-out QA emulator" }
    val preferences = c.getSharedPreferences("appearance", 0)
    val oldTheme = preferences.getString("theme", null)
    preferences.edit().putString("theme", "light").commit()
    FirebasePush.prefs(c).edit().putBoolean("opt_in", false).commit()
    val image = Bitmap.createBitmap(900, 700, Bitmap.Config.ARGB_8888)
    // A deterministic illustration, not a real person's photo or account data.
    Canvas(image).apply {
        drawColor(android.graphics.Color.rgb(172, 211, 232))
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        paint.color = android.graphics.Color.rgb(72, 108, 123)
        drawPath(Path().apply { moveTo(0f, 470f); lineTo(260f, 90f); lineTo(430f, 340f); lineTo(590f, 165f); lineTo(900f, 470f); close() }, paint)
        paint.color = android.graphics.Color.rgb(35, 102, 123); drawRect(0f, 470f, 900f, 700f, paint)
        paint.color = android.graphics.Color.rgb(39, 83, 67)
        drawPath(Path().apply { moveTo(0f, 400f); lineTo(200f, 480f); lineTo(110f, 700f); lineTo(0f, 700f); close() }, paint)
    }
    val photo = ByteArrayOutputStream().also { image.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
    image.recycle()
    val user = """{"id":42,"username":"alex","first_name":"Алексей","last_name":"Морозов","about":"Фотография, путешествия и хорошие люди","relationship":{"status":"self"}}"""
    val post = """{"id":11,"author":{"first_name":"Анна","last_name":"Смирнова","username":"anna"},"text":"Выходные, которые хочется повторить.","created_at":"2026-12-07T12:00:00Z","likes_count":342,"comments_count":28,"photos":[{"id":"photo-1","url":"/qa/photo"}]}"""
    val conversations = """{"items":[{"id":10,"kind":"direct","peer":{"first_name":"Анна","last_name":"Смирнова"},"last_message":{"body":"Отлично, до встречи!","created_at":"2026-12-07T12:00:00Z"},"unread":0},{"id":20,"title":"Друзья","kind":"group","last_message":{"body":"Кто с нами в выходные?","created_at":"2026-12-07T11:00:00Z"},"unread":3},{"id":30,"title":"Дизайн SocialNet","kind":"group","last_message":{"body":"Новый вариант уже готов"},"unread":0},{"id":40,"kind":"direct","peer":{"first_name":"Михаил"},"last_message":{"body":"Голосовое сообщение"},"unread":1}],"next_cursor":null}"""
    val hiddenPost = java.util.concurrent.atomic.AtomicBoolean(false)
    val feedbackWrites = java.util.concurrent.atomic.AtomicInteger()
    val slowRefresh = java.util.concurrent.atomic.AtomicBoolean(false)
    val feedReads = java.util.concurrent.atomic.AtomicInteger()
    var failFeed = true
    var paging = 0
    val chatReads = java.util.concurrent.atomic.AtomicInteger()
    val client = OkHttpClient.Builder().addInterceptor { chain ->
        val request = chain.request()
        val path = request.url.encodedPath.removePrefix("/api/v1")
        var status = 200
        val body = when {
            path == "/posts/11/recommendation-hide" -> { check(request.method in listOf("PUT","DELETE")); hiddenPost.set(request.method=="PUT"); feedbackWrites.incrementAndGet(); "{}" }
            path == "/qa/photo" -> null
            path == "/users/me" || path == "/users/by-username/alex" -> user
            path == "/conversations" -> {
                chatReads.incrementAndGet()
                when {
                    paging == 2 -> """{"items":[],"next_cursor":null}"""
                    paging == 1 && request.url.queryParameter("before") == "50" -> """{"items":[{"id":10,"title":"Архивная беседа","kind":"group"}],"next_cursor":null}"""
                    paging == 1 -> """{"items":[{"id":100,"title":"Проверка страниц","kind":"group"}],"next_cursor":50}"""
                    else -> conversations
                }
            }
            path.endsWith("/messages") -> """{"items":[{"id":91,"body":"Фото из переписки","created_at":"2026-12-07T12:00:00Z","attachments":[{"kind":"photo","url":"/qa/photo"}]}],"next_cursor":null}"""
            path == "/users/42/cover" -> """{"url":"/qa/photo"}"""
            path == "/feed" || path == "/users/42/posts" -> { feedReads.incrementAndGet(); if(slowRefresh.get()) Thread.sleep(2500); if (hiddenPost.get() && request.url.queryParameter("mode")=="recommendations") """{"items":[],"next_cursor":null}""" else if (slowRefresh.get() || request.url.queryParameter("mode") == "friends" && failFeed) { status = 503; "{}" } else """{"items":[$post],"next_cursor":null}""" }
            path == "/photos" -> """{"items":[{"id":"photo-1","url":"/qa/photo","thumb_url":"/qa/photo"},{"id":"photo-2","url":"/qa/photo","thumb_url":"/qa/photo"},{"id":"private-archived","url":"/qa/photo","archived":true}],"next_cursor":null}"""
            else -> """{"items":[],"next_cursor":null}"""
        }
        Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(status).message("Local fixture")
            .body(body?.toResponseBody("application/json".toMediaType()) ?: photo.toResponseBody("image/png".toMediaType())).build()
    }.build()
    fun apiField(name: String, value: Any) = SocialnetApi::class.java.getDeclaredField(name).apply { isAccessible = true }.set(api, value)
    apiField("token", "local-fixture"); apiField("routedClient", client); apiField("clientKey", api.connectionKey())
    api.screenCache.clear()
    val activity = i.startActivitySync(Intent(c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as MainActivity
    lateinit var vm: MobileModel
    i.runOnMainSync { vm = MobileModel(activity.application) }
    Thread.sleep(350)
    @Suppress("UNCHECKED_CAST")
    fun ready() { (MobileModel::class.java.getDeclaredField("ready\$delegate").apply { isAccessible = true }.get(vm) as MutableState<Boolean>).value = true }
    fun allNodes(): List<AccessibilityNodeInfo> {
        val all = mutableListOf<AccessibilityNodeInfo>()
        fun visit(node: AccessibilityNodeInfo?) { if (node == null) return; all.add(node); for (j in 0 until node.childCount) visit(node.getChild(j)) }
        visit(i.uiAutomation.rootInActiveWindow); return all.filter { it.isVisibleToUser && !Rect().also(it::getBoundsInScreen).isEmpty }
    }
    fun nodes(text: String) = allNodes().filter { it.text?.toString() == text || it.contentDescription?.toString() == text }
    fun waitFor(text: String) { repeat(100) { if (nodes(text).isNotEmpty()) return; Thread.sleep(100) }; error("Missing UI: $text") }
    fun click(text: String, bottom: Boolean = false) {
        waitFor(text)
        var node = if (bottom) nodes(text).maxBy { Rect().also(it::getBoundsInScreen).centerY() } else nodes(text).first()
        val tapBounds=Rect().also(node::getBoundsInScreen)
        while (!node.isClickable && node.parent != null) node = node.parent
        if(bottom || !node.performAction(AccessibilityNodeInfo.ACTION_CLICK)) {
            val bounds=tapBounds
            check(!bounds.isEmpty) { "Cannot click $text" }
            val at=android.os.SystemClock.uptimeMillis()
            val down=android.view.MotionEvent.obtain(at,at,android.view.MotionEvent.ACTION_DOWN,bounds.exactCenterX(),bounds.exactCenterY(),0)
            val up=android.view.MotionEvent.obtain(at,at+80,android.view.MotionEvent.ACTION_UP,bounds.exactCenterX(),bounds.exactCenterY(),0)
            i.sendPointerSync(down);i.sendPointerSync(up);down.recycle();up.recycle()
        }; Thread.sleep(350)
    }
    fun screenshot(name: String) { Thread.sleep(500); val bitmap = i.uiAutomation.takeScreenshot(); File(c.getExternalFilesDir(null), "design-$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }; bitmap.recycle() }
    fun bottomOrder() {
        val centers = listOf("Главная", "Поиск", "Чаты", "Клипы", "Меню").map { label ->
            check(nodes(label).isNotEmpty()) { "Missing bottom label: $label; visible: ${allNodes().map { it.text to it.contentDescription }}" }
            val node = nodes(label).maxBy { Rect().also(it::getBoundsInScreen).centerY() }
            Rect().also(node::getBoundsInScreen)
        }
        check(centers.zipWithNext().all { (a,b) -> a.centerX() < b.centerX() }) { "Bottom navigation reordered: $centers" }
        check(centers.maxOf { it.centerY() } - centers.minOf { it.centerY() } < 70) { "Bottom buttons moved" }
    }
    try {
        i.runOnMainSync { ready(); activity.setContent { MangoTheme { MobileApp(vm) } } }
        waitFor("Выходные, которые хочется повторить."); Thread.sleep(750); bottomOrder(); screenshot("feed")
        if (recommendationsOnly) {
            click("Рекомендации"); waitFor("Для вас · по интересам и реакциям"); waitFor("Выходные, которые хочется повторить.")
            click("Действия записи"); click("Не интересно"); waitFor("Запись скрыта из рекомендаций")
            check(hiddenPost.get() && feedbackWrites.get()==1)
            check(nodes("Выходные, которые хочется повторить.").isEmpty())
            click("Отменить"); waitFor("Выходные, которые хочется повторить.")
            check(!hiddenPost.get() && feedbackWrites.get()==2)
            screenshot("recommendations")
            return "PASS: recommendations tab, hide, server confirmation and undo, no duplicated post. All requests intercepted locally."
        }
        if (refreshOnly) {
            slowRefresh.set(true)
            click("Настройки ленты"); click("Обновить"); waitFor("Обновляем…")
            check(nodes("Выходные, которые хочется повторить.").isNotEmpty()) { "Refresh erased current posts" }
            screenshot("refresh-loading")
            waitFor("Повторить загрузку")
            check(nodes("Выходные, которые хочется повторить.").isNotEmpty()) { "Failed refresh erased current posts" }
            slowRefresh.set(false)
            val before = feedReads.get()
            click("Повторить загрузку")
            repeat(60) { if (feedReads.get() <= before || nodes("Повторить загрузку").isNotEmpty()) Thread.sleep(100) }
            check(feedReads.get() == before + 1 && nodes("Повторить загрузку").isEmpty()) { "Retry did not reload exactly once" }
            check(nodes("Выходные, которые хочется повторить.").size == 1) { "Retry duplicated post" }
            screenshot("refresh-finished")
            return "PASS: animated refresh, retained feed during slow/failed refresh, single retry, no duplicated post. All requests intercepted locally."
        }
        click("Друзья"); waitFor("Повторить загрузку")
        check(nodes("В этой ленте пока нет записей").isEmpty()) { "Failure presented as empty feed" }
        failFeed = false; Thread.sleep(5100); click("Повторить загрузку"); waitFor("Выходные, которые хочется повторить.")
        click("Уведомления"); waitFor("Уведомления"); click("Главная", bottom = true); waitFor("Выходные, которые хочется повторить.")
        click("Чаты", bottom = true); waitFor("Анна Смирнова"); bottomOrder(); screenshot("chats")
        click("Группы"); check(nodes("Анна Смирнова").isEmpty()); click("Дизайн SocialNet"); waitFor("Фото из переписки")
        val imageNode = allNodes().first { n -> n.actionList.any { it.label?.toString() == "Открыть фото из сообщения" } }
        check(imageNode.performAction(AccessibilityNodeInfo.ACTION_CLICK)); waitFor("Фотография 1"); screenshot("photo")
        i.uiAutomation.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK); Thread.sleep(250)
        i.uiAutomation.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK); waitFor("Друзья")
        check(nodes("Анна Смирнова").isEmpty()) { "Group filter was lost after returning from chat" }
        click("Все"); waitFor("Анна Смирнова")
        preferences.edit().putString("theme", "dark").commit(); screenshot("chats-dark")
        preferences.edit().putString("theme", "light").commit()
        fun refreshChats() {
            val before = chatReads.get()
            i.runOnMainSync { vm.refresh() }
            repeat(100) { if (chatReads.get() > before && !vm.syncing) return; Thread.sleep(100) }
            error("Chat refresh did not finish")
        }
        paging = 1; refreshChats(); check(vm.chatCursor == "50")
        i.runOnMainSync { vm.olderChats() }; waitFor("Архивная беседа")
        check(vm.chatCursor == null)
        refreshChats(); check(vm.chatCursor == null) { "Refresh reopened exhausted chat pagination" }
        paging = 2; refreshChats(); check(vm.chats.isEmpty()) { "Complete empty list retained stale chats" }
        i.runOnMainSync { activity.setContent { MangoTheme { Surface { NativeProfile(api, "alex") {} } } } }
        waitFor("Алексей Морозов"); waitFor("Фото"); click("Фото"); screenshot("profile")
        // Only two visible gallery photos, never the archived third photo.
        check(allNodes().count { n -> n.actionList.any { it.label?.toString() == "Открыть фотографию" } } == 2)
        return "PASS: real Compose feed/chats/profile, fixed bottom button order, nested navigation, feed error/retry, preserved chat filter, message photo viewer, light/dark themes, archived-photo exclusion, exhausted chat pagination and removed chats. All requests intercepted locally."
    } catch (e: Throwable) { screenshot("failure"); throw e }
    finally {
        i.runOnMainSync { vm.viewModelScope.cancel(); activity.finish() }
        apiField("token", ""); apiField("clientKey", "fixture-finished")
        api.screenCache.clear(); client.connectionPool.evictAll()
        preferences.edit().apply { if (oldTheme == null) remove("theme") else putString("theme", oldTheme) }.commit()
    }
}
