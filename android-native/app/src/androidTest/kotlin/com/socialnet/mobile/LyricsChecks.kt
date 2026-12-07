package com.socialnet.mobile

import android.app.Instrumentation
import android.content.Intent
import android.graphics.Rect
import android.os.Bundle
import android.view.accessibility.AccessibilityNodeInfo
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Surface
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import com.socialnet.mobile.theme.MangoTheme
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okhttp3.MediaType.Companion.toMediaType
import org.json.JSONObject
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/** Actual Compose UI and HTTP handling, restricted to a signed-out QA device. */
internal fun verifyMusicLyrics(i: Instrumentation): String {
    val api = MobileSync.get(i.targetContext).api
    check(!api.hasSession()) { "Use a signed-out QA emulator" }
    val first = "00000000-0000-4000-8000-000000000001"
    val second = "00000000-0000-4000-8000-000000000002"
    val failedRead = AtomicBoolean(true)
    val failedSave = AtomicBoolean(true)
    var stored = "Первая тестовая строка\nВторая тестовая строка"
    var hold: CountDownLatch? = null
    var entered: CountDownLatch? = null
    val writes = mutableListOf<String>()
    val client = OkHttpClient.Builder().addInterceptor { chain ->
        val request = chain.request()
        var status = 200
        val path = request.url.encodedPath.removePrefix("/api/v1")
        val body = when (path) {
            "/tracks/$first/lyrics" -> {
                if (request.method == "PUT") {
                    val buffer = okio.Buffer(); request.body!!.writeTo(buffer)
                    val value = JSONObject(buffer.readUtf8()).getString("text")
                    synchronized(writes) { writes.add(value) }
                    if (failedSave.getAndSet(false)) status = 503 else stored = value
                } else {
                    entered?.countDown(); check(hold?.await(15, TimeUnit.SECONDS) != false)
                    if (failedRead.getAndSet(false)) status = 503
                }
                JSONObject().put("text", stored).put("can_edit", true).toString()
            }
            "/tracks/$second/lyrics" -> """{"text":"","can_edit":false}"""
            else -> """{"items":[]}"""
        }
        Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(status).message("Local fixture")
            .body(body.toResponseBody("application/json".toMediaType())).build()
    }.build()
    fun field(name: String, value: Any) = SocialnetApi::class.java.getDeclaredField(name).apply { isAccessible = true }.set(api, value)
    field("token", "local-fixture"); field("routedClient", client); field("clientKey", api.connectionKey())
    val activity = i.startActivitySync(Intent(i.targetContext, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as MainActivity
    var track by mutableStateOf(first)
    fun nodes(): List<AccessibilityNodeInfo> {
        val out = mutableListOf<AccessibilityNodeInfo>()
        fun visit(n: AccessibilityNodeInfo?) { if (n == null) return; out.add(n); for (j in 0 until n.childCount) visit(n.getChild(j)) }
        visit(i.uiAutomation.rootInActiveWindow)
        return out.filter { it.isVisibleToUser && !Rect().also(it::getBoundsInScreen).isEmpty }
    }
    fun waitFor(text: String): AccessibilityNodeInfo {
        repeat(100) { nodes().firstOrNull { it.text?.toString() == text }?.let { return it }; Thread.sleep(100) }
        error("Missing lyrics UI: $text")
    }
    fun click(text: String) {
        var n = waitFor(text)
        while (!n.isClickable && n.parent != null) n = n.parent
        check(n.performAction(AccessibilityNodeInfo.ACTION_CLICK)); Thread.sleep(200)
    }
    try {
        i.runOnMainSync { activity.setContent { MangoTheme { Surface { Column(Modifier.verticalScroll(rememberScrollState())) {
            key(track) { MusicLyrics(api, JSONObject().put("id", track).put("title", if (track == first) "Первый трек" else "Второй трек").put("artist", "Тестовый исполнитель")) }
        } } } } }
        waitFor("Повторить загрузку текста")
        check(nodes().none { it.text?.toString() == "Текст этой песни пока не добавлен." })
        click("Повторить загрузку текста"); waitFor(stored)
        click("Редактировать текст")
        val editor = nodes().first { it.isEditable }
        val edit = "Новый тестовый текст\nС сохранённым переносом"
        check(editor.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, edit)
        }))
        click("Сохранить текст")
        waitFor("Не удалось сохранить текст. Не удалось выполнить запрос (код 503)")
        check(nodes().any { it.isEditable && it.text?.toString() == edit })
        click("Сохранить текст"); waitFor("Текст сохранён."); waitFor(edit)
        check(synchronized(writes) { writes == listOf(edit, edit) })
        i.runOnMainSync { track = second }; waitFor("Текст этой песни пока не добавлен.")
        check(nodes().none { it.text?.toString() in listOf("Добавить текст", "Редактировать текст", edit) })
        hold = CountDownLatch(1); entered = CountDownLatch(1)
        i.runOnMainSync { track = first }; check(entered!!.await(10, TimeUnit.SECONDS))
        waitFor("Загружаем текст…")
        i.runOnMainSync { track = second }; hold!!.countDown()
        waitFor("Второй трек"); waitFor("Текст этой песни пока не добавлен.")
        check(nodes().none { it.text?.toString() == edit })
        return "PASS: separate lyrics API, Russian multiline text, read failure/retry, owner editing, failed save retains draft, read-only empty state, cancelled stale track response. No remote requests."
    } finally {
        hold?.countDown(); i.runOnMainSync { activity.finish() }
        field("token", ""); field("clientKey", "fixture-finished")
        api.screenCache.clear(); client.connectionPool.evictAll()
    }
}
