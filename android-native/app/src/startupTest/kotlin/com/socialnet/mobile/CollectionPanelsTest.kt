package com.socialnet.mobile

import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import java.time.LocalDate
import java.time.YearMonth
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows=[InitProviderShadow::class],sdk=[35],qualifiers="ru-rRU-w360dp-h800dp-xxhdpi")
class CollectionPanelsTest {
    @get:Rule val ui=createComposeRule()

    @Test fun selectDayAndResetOrChangeMonth() {
        val day=LocalDate.of(2030,3,19)
        var selection by mutableStateOf<LocalDate?>(null)
        var visible by mutableStateOf(YearMonth.from(day))
        ui.setContent {
            MaterialTheme { CalendarMonth(visible,selection,mapOf(day to 2),{visible=it},{selection=it}) }
        }
        ui.onNodeWithContentDescription("19 марта 2030, записей 2").performClick()
        ui.runOnIdle { assertEquals(day,selection) }
        ui.onNodeWithText("Все даты").performClick()
        ui.runOnIdle { assertNull(selection) }
        ui.onNodeWithContentDescription("Следующий месяц").performClick()
        ui.runOnIdle { assertEquals(YearMonth.of(2030,4),visible) }
    }

    @Test fun summaryOmitsPrivateAttachmentIdentifiers() {
        val payload=JSONObject("""{"text":"План","poll":{"question":"Когда?"},"photo_ids":["private-a","private-b"],
           "document_ids":["private-c"],"track_ids":["private-d"]}""")
        val summary=scheduledSummary(payload)
        assertTrue(summary.contains("Фото · 2"))
        assertTrue(summary.contains("Когда?"))
        assertTrue(summary.contains("Файлы · 1"))
        assertFalse(summary.contains("private"))
        assertEquals("Запись",scheduledSummary(null))
    }
}
