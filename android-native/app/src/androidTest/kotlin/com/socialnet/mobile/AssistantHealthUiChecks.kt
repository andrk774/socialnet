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
    fun nodes(): List<AccessibilityNodeInfo> {
        i.uiAutomation.clearCache()
        return allNodes(i.uiAutomation.rootInActiveWindow)
    }
    fun find(text: String, visible: Boolean = false) = nodes().firstOrNull {
        (!visible || it.isVisibleToUser) && (it.text?.toString() == text || it.contentDescription?.toString() == text)
    }
    fun waitFor(label: String, condition: () -> Boolean) {
        repeat(60) { if (condition()) return; Thread.sleep(100) }
        error("Timeout: $label; visible: " + nodes().filter { it.isVisibleToUser }.mapNotNull { it.text }.joinToString(" | "))
    }
    fun scroll(forward: Boolean): Boolean = nodes().filter { it.isScrollable }.sortedByDescending {
        android.graphics.Rect().also(it::getBoundsInScreen).let { bounds -> bounds.width().toLong() * bounds.height() }
    }.any {
        it.performAction(if (forward) AccessibilityNodeInfo.ACTION_SCROLL_FORWARD else AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD)
    }
    fun top() {
        repeat(12) {
            if (find("Источник", true) != null) return
            scroll(false)
            Thread.sleep(400)
        }
    }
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
    fun mount(access: FakeAssistantHealthAccess, initialQuestion: AssistantHealthQuestion? = null) {
        val id = ++screen
        i.runOnMainSync {
            activity.setContent {
                MangoTheme { Surface(Modifier.fillMaxSize()) {
                    key(id) { AssistantHealthSheet(access, onClose = { closed++ }, onDisconnected = { disconnected++ }, onSend = { sent.add(it) }, initialQuestion = initialQuestion) }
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
        waitFor("read request") { access.reads == 1 }
        waitFor("preview") { if (find("Предпросмотр · ещё не отправлено") != null) true else { scroll(true); false } }
        check(access.reads == 1 && sent.isEmpty())
        tap("Проверить перед отправкой")
        waitFor("confirmation") { find("Передать сводку ИИ?") != null }
        screenshot("health-confirmation-preview.png")
        check(sent.isEmpty())
        tap("Отмена")
        check(sent.isEmpty())
        top()
        tap("Источник")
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

        val history = FakeAssistantHealthAccess()
        mount(history)
        tap("Период")
        tap("Всё время")
        waitFor("history permission notice") { find("Для всей истории нужно отдельное разрешение. Без него сводка за всё время не будет загружаться.") != null }
        check(history.reads == 0 && sent.size == 1)
        waitFor("disabled read button visible") { if (find("Показать сводку") != null) true else { scroll(true); false } }
        check(generateSequence(find("Показать сводку")) { it.parent }.any { !it.isEnabled }) { "All time must not silently read a limited period" }

        val fullHistory = FakeAssistantHealthAccess().apply { permissions = permissions + HEALTH_HISTORY_PERMISSION }
        mount(fullHistory)
        tap("Период")
        tap("Всё время")
        tap("Показать сводку")
        waitFor("all time preview") { if (find("Предпросмотр · ещё не отправлено") != null) true else { scroll(true); false } }
        check(fullHistory.lastRange?.allTime == true && fullHistory.reads == 1 && sent.size == 1)
        tap("Проверить перед отправкой")
        fullHistory.permissions = fullHistory.permissions - HEALTH_HISTORY_PERMISSION
        tap("Разрешить и отправить")
        waitFor("history permission revoked") { find("Сводка устарела или доступ изменился. Получите её заново.") != null }
        check(sent.size == 1) { "History revocation must block sending the summary" }

        val unsupported = FakeAssistantHealthAccess(AssistantHealthAvailability.UNAVAILABLE)
        mount(unsupported)
        check(find("Показать сводку") == null && unsupported.reads == 0 && sent.size == 1)
        screenshot("health-unavailable-preview.png")

        val sleep = FakeAssistantHealthAccess().apply { permissions = setOf(AssistantHealthMetric.SLEEP.permission) }
        mount(sleep, requireNotNull(assistantHealthQuestion("Сколько я сегодня спал?")))
        check(sleep.reads == 0 && sent.size == 1)
        tap("Показать сводку")
        waitFor("sleep read") { sleep.reads == 1 }
        check(sleep.lastSelected == setOf(AssistantHealthMetric.SLEEP) && sleep.lastRange?.allTime == false)
        tap("Проверить перед отправкой")
        check(sent.size == 1)
        tap("Разрешить и отправить")
        waitFor("reviewed sleep request") { sent.size == 2 }
        check(sent.last().contains("Сколько я сегодня спал?") && sent.last().contains("8 ч 0 мин") && !sent.last().contains("Шаги:"))
        return "PASS health UI: source/period dropdowns, explicit read, preview, cancel, source invalidation, revoked consent rejection, explicit send, disconnect, all-time history gate and revocation, unavailable device, sleep question with reviewed sleep-only data; fake records only."
    } catch (e: Throwable) {
        screenshot("health-ui-failure.png")
        throw e
    } finally { i.runOnMainSync { activity.finish() } }
}

private class FakeAssistantHealthAccess(private val state: AssistantHealthAvailability = AssistantHealthAvailability.AVAILABLE) : AssistantHealthAccess {
    @Volatile var permissions = setOf(AssistantHealthMetric.STEPS.permission)
    @Volatile var reads = 0
    @Volatile var disconnects = 0
    @Volatile var lastRange: AssistantHealthRange? = null
    @Volatile var lastSelected: Set<AssistantHealthMetric> = emptySet()
    override fun availability() = state
    override fun historyAvailable() = true
    override suspend fun grantedPermissions() = permissions
    override suspend fun read(source: AssistantHealthSource, range: AssistantHealthRange, selected: Set<AssistantHealthMetric>): AssistantHealthSummary {
        reads++
        lastRange = range
        lastSelected = selected
        return AssistantHealthSummary(source, range, selected, permissions, mapOf(AssistantHealthMetric.STEPS to "1234", AssistantHealthMetric.SLEEP to "8 ч 0 мин"))
    }
    override suspend fun disconnect() { disconnects++; permissions = emptySet() }
}
