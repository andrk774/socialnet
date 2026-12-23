package com.socialnet.mobile

import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.FrameMetrics
import android.view.Window
import androidx.activity.compose.LocalActivity
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.DialogWindowProvider
import androidx.compose.material3.*

internal enum class MeasuredPanel(val title: String) {
    MINI("Мини-плеер"), PLAYER("Плеер"), FEED("Лента"), FILTERS("Фильтры")
}

// Counters live in the current debug process only. No text, IDs or per-frame logs.
internal class PanelCounters {
    private class Sample {
        var entries = 0
        var repeats = 0
        var missed = 0
        var dropped = 0
        var total = 0
        val times = LongArray(120)
    }
    private val data = mutableMapOf<MeasuredPanel,Sample>()
    fun reset() = data.clear()
    fun compose(panel: MeasuredPanel, first: Boolean) {
        val s = data.getOrPut(panel) { Sample() }
        if (first) s.entries++ else s.repeats++
    }
    fun frame(panel: MeasuredPanel, ns: Long, limit: Long, dropped: Int) {
        if (ns <= 0 || limit <= 0) return
        val s = data[panel] ?: return
        if (ns > limit) s.missed++
        s.dropped += dropped.coerceAtLeast(0)
        s.times[s.total++ % s.times.size] = ns
    }
    fun rows() = data.map { (panel,s) ->
        val count = minOf(s.total, s.times.size)
        val p95 = if (count == 0) "нет замеров" else {
            val time = s.times.copyOf(count).sortedArray()[(count * 95 - 1) / 100]
            "p95 " + ((time + 500_000) / 1_000_000) + " мс"
        }
        panel.title + " · входов " + s.entries + " · повторных композиций " + s.repeats +
            "\nКадры окна · " + p95 + " · сверх бюджета " + s.missed + "/" + s.total +
            " · пропуски измерений " + s.dropped
    }
}

private val samples = PanelCounters()

@Composable
@NonSkippableComposable
internal fun MeasurePanel(panel: MeasuredPanel) {
    val view = LocalView.current
    val window = (view.parent as? DialogWindowProvider)?.window ?: LocalActivity.current?.window
    val entered = remember(panel) { booleanArrayOf(false) }
    SideEffect {
        samples.compose(panel, !entered[0])
        entered[0] = true
    }
    DisposableEffect(panel, window, view) {
        var live = true
        val listener = Window.OnFrameMetricsAvailableListener { _, frame, lost ->
            if (live) {
                val deadline = if (Build.VERSION.SDK_INT >= 31) frame.getMetric(FrameMetrics.DEADLINE) else 0L
                val budget = if (deadline > 0) deadline else
                    (1_000_000_000.0 / (view.display?.refreshRate?.takeIf { it > 0 } ?: 60f)).toLong()
                samples.frame(panel, frame.getMetric(FrameMetrics.TOTAL_DURATION), budget, lost)
            }
        }
        val attached = window != null && window.decorView.isHardwareAccelerated &&
            runCatching { window.addOnFrameMetricsAvailableListener(listener, Handler(Looper.getMainLooper())) }.isSuccess
        onDispose {
            live = false
            if (attached) runCatching { window?.removeOnFrameMetricsAvailableListener(listener) }
        }
    }
}

@Composable
internal fun PerformanceSummary() {
    var lines by remember { mutableStateOf(samples.rows()) }
    Text("Отрисовка · отладочная сборка", style = MaterialTheme.typography.titleMedium)
    Text("p95 за последние 120 кадров окна. Экраны могут быть открыты одновременно. Счётчики остаются на устройстве.")
    if (lines.isEmpty()) Text("Откройте ленту, фильтры или плеер и вернитесь сюда.")
    lines.forEach { Text(it) }
    TextButton(onClick = { samples.reset(); lines = emptyList() }) { Text("Сбросить показатели экрана") }
}
