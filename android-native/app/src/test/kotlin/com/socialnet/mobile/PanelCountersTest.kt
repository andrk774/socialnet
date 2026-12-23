package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class PanelCountersTest {
    @Test fun separatePanelsAndReset() {
        val c = PanelCounters()
        c.compose(MeasuredPanel.FEED, true)
        c.compose(MeasuredPanel.FEED, false)
        c.compose(MeasuredPanel.PLAYER, true)
        c.frame(MeasuredPanel.FEED, 16_000_000, 16_000_000, 0)
        c.frame(MeasuredPanel.FEED, 24_000_000, 16_000_000, 1)
        val lines = c.rows()
        assertTrue(lines.first().contains("повторных композиций 1"))
        assertTrue(lines.first().contains("p95 24 мс · сверх бюджета 1/2 · пропуски измерений 1"))
        assertTrue(lines.last().contains("нет замеров"))
        c.reset()
        c.frame(MeasuredPanel.FEED, 500, 100, 0)
        assertTrue(c.rows().isEmpty())
    }
    @Test fun percentileUsesOnlyTheLast120Frames() {
        val c = PanelCounters()
        c.compose(MeasuredPanel.MINI,true)
        repeat(100) { c.frame(MeasuredPanel.MINI, 80_000_000, 16_000_000, 0) }
        repeat(114) { c.frame(MeasuredPanel.MINI, 12_000_000, 16_000_000, 0) }
        repeat(6) { c.frame(MeasuredPanel.MINI, 20_000_000, 16_000_000, 0) }
        assertTrue(c.rows().single().contains("p95 12 мс"))
    }
}
