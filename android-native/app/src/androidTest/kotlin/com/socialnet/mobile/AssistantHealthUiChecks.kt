package com.socialnet.mobile

import android.app.Instrumentation
import android.content.Intent
import android.graphics.Bitmap
import android.view.accessibility.AccessibilityNodeInfo
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import com.socialnet.mobile.theme.MangoTheme
import java.io.File
import java.util.Collections

/** Fake health access and a collecting send callback: no health records or AI requests. */
internal fun verifyAssistantHealthUI(i: Instrumentation): String {
    val activity = i.startActivitySync(Intent(i.targetContext, HealthUiTestActivity::class.java)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as HealthUiTestActivity
    val sent = Collections.synchronizedList(mutableListOf<String>())
    var closed = 0
    var disconnected = 0
    var screen = 0
    fun allNodes(node: AccessibilityNodeInfo?): List<AccessibilityNodeInfo> {
        if (node == null) return emptyList()
        return listOf(node) + (0 until node.childCount).flatMap { allNodes(node.getChild(it)) }
    }
    fun nodes() = allNodes(i.uiAutomation.rootInActiveWindow)
    fun find(text: String, visible: Boolean = false) = nodes().firstOrNull {
        (!visible || it.isVisibleToUser) && (it.text?.toString() == text || it.contentDescription?.toString() == text)
    }
    fun waitFor(label: String, condition: () -> Boolean) {
        repeat(60) { if (condition()) return; Thread.sleep(100) }
        error("Timeout: $label; visible: " + nodes().filter { it.isVisibleToUser }.mapNotNull { it.text }.joinToString(" | "))
    }
    fun scroll(forward: Boolean): Boolean = nodes().filter { it.isScrollable }.asReversed().any {
        it.performAction(if (forward) AccessibilityNodeInfo.ACTION_SCROLL_FORWARD else AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD)
    }
    fun top() { repeat(10) { if (!scroll(false)) return; Thread.sleep(120) } }
    fun tap(text: String) {
        repeat(16) {
            var node = find(text, true)
            if (node != null) {
                while (node != null && !node.isClickable) node = node.parent
                if (node?.isEnabled == true && node?.performAction(AccessibilityNodeInfo.ACTION_CLICK) == true) {
                    Thread.sleep(250)
                    return
                }
                Thread.sleep(250)
                return@repeat
            }
            val target = find(text)
            if (target != null) target.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SHOW_ON_SCREEN.id)
            else scroll(true)
            Thread.sleep(160)
        }
        error("Not visible: $text; nodes: " + nodes().map { "${it.text}:${it.isVisibleToUser}" }.joinToString(" | "))
    }
    fun screenshot(name: String) {
        val bitmap = requireNotNull(i.uiAutomation.takeScreenshot()) { "Screenshot unavailable" }
        try {
            File(i.targetContext.filesDir, name).outputStream().use {
                check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)) { "Screenshot encoding failed" }
            }
        } finally { bitmap.recycle() }
    }
    fun mount(access: FakeAssistantHealthAccess) {
        val id = ++screen
        i.runOnMainSync {
            activity.setContent {
                MangoTheme { Surface(Modifier.fillMaxSize()) {
                    key(id) { AssistantHealthSheet(access, onClose = { closed++ }, onDisconnected = { disconnected++ }, onSend = { sent.add(it) }) }
                } }
            }
        }
        waitFor("health sheet") { find("Здоровье и активность") != null }
        Thread.sleep(350)
    }
    try {
        val access = FakeAssistantHealthAccess()
        mount(access)
        check(access.reads == 0 && sent.isEmpty()) { "Opening sheet must not read or send health data" }
        screenshot("health-source-preview.png")
        tap("Показать сводку")
        waitFor("preview") { find("Предпросмотр · ещё не отправлено") != null }
        check(access.reads == 1 && sent.isEmpty())
        tap("Проверить перед отправкой")
        waitFor("confirmation") { find("Передать сводку ИИ?") != null }
        screenshot("health-confirmation-preview.png")
        check(sent.isEmpty())
        tap("Отмена")
        check(sent.isEmpty())
        top()
        tap("Google Fit")
        check(find("Предпросмотр · ещё не отправлено") == null) { "Changing source must discard preview" }
        check(access.reads == 1)
        tap("Показать сводку")
        tap("Проверить перед отправкой")
        access.permissions = emptySet()
        tap("Разрешить и отправить")
        waitFor("revoked permission rejection") { find("Сводка устарела или доступ изменился. Получите её заново.") != null }
        check(sent.isEmpty() && closed == 0) { "Revoked data must not be sent" }

        val approved = FakeAssistantHealthAccess()
        mount(approved)
        tap("Показать сводку")
        tap("Проверить перед отправкой")
        tap("Разрешить и отправить")
        waitFor("explicit send") { sent.size == 1 }
        check(approved.reads == 1 && closed == 1)
        check(sent.single().contains("Samsung Health") && sent.single().contains("Шаги: 1234"))
        check(!sent.single().contains("Пульс:"))

        val disconnect = FakeAssistantHealthAccess()
        mount(disconnect)
        tap("Показать сводку")
        tap("Отключить доступ SocialNet")
        waitFor("disconnect") { disconnect.disconnects == 1 && disconnected == 1 }
        waitFor("disconnected preview removed") { find("Предпросмотр · ещё не отправлено") == null && sent.size == 1 }
        check(disconnect.permissions.isEmpty())

        val unsupported = FakeAssistantHealthAccess(AssistantHealthAvailability.UNAVAILABLE)
        mount(unsupported)
        check(find("Показать сводку") == null && unsupported.reads == 0 && sent.size == 1)
        screenshot("health-unavailable-preview.png")
        return "PASS health UI: explicit read, preview, cancel, source invalidation, revoked consent rejection, explicit send, disconnect, unavailable device; fake records only."
    } catch (e: Throwable) {
        screenshot("health-ui-failure.png")
        throw e
    } finally { i.runOnMainSync { activity.finish() } }
}

private class FakeAssistantHealthAccess(private val state: AssistantHealthAvailability = AssistantHealthAvailability.AVAILABLE) : AssistantHealthAccess {
    @Volatile var permissions = setOf(AssistantHealthMetric.STEPS.permission)
    @Volatile var reads = 0
    @Volatile var disconnects = 0
    override fun availability() = state
    override suspend fun grantedPermissions() = permissions
    override suspend fun read(source: AssistantHealthSource, range: AssistantHealthRange, selected: Set<AssistantHealthMetric>): AssistantHealthSummary {
        reads++
        return AssistantHealthSummary(source, range, selected, permissions, mapOf(AssistantHealthMetric.STEPS to "1234"))
    }
    override suspend fun disconnect() { disconnects++; permissions = emptySet() }
}
