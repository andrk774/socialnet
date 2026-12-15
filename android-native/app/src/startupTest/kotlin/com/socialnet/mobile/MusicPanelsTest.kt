package com.socialnet.mobile

import android.provider.CalendarContract
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import java.time.LocalDate
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows=[InitProviderShadow::class],sdk=[35],qualifiers="ru-rRU-w360dp-h800dp-xxhdpi")
class MusicPanelsTest {
    @get:Rule val ui=createComposeRule()
    private val date=LocalDate.of(2030,3,19)
    private val event=TrackConcert(date,"в Челябинске","Большая сцена")
    @Test fun concertDateAndCalendar() {
        val json=JSONObject().put("concert",event.payload())
        assertEquals(event,upcomingConcert(json,date))
        assertNull(upcomingConcert(json,date.plusDays(1)))
        assertNull(upcomingConcert(JSONObject(),date))
        assertNull(upcomingConcert(JSONObject().put("concert",event.payload().put("date","2030-02-30")),date))
        val intent=event.calendarIntent("Группа")
        assertEquals("Большая сцена",intent.getStringExtra(CalendarContract.Events.EVENT_LOCATION))
        assertTrue(intent.getBooleanExtra(CalendarContract.EXTRA_EVENT_ALL_DAY,false))
        assertEquals(86400000L,intent.getLongExtra(CalendarContract.EXTRA_EVENT_END_TIME,0)-intent.getLongExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME,0))
    }
    @Test fun switchTabsAndOpenConcert(){
        ui.setContent {
            MaterialTheme {
                var lyrics by remember{ mutableStateOf(true) }
                Column {
                    PlaybackTabs(lyrics,647){lyrics=it}
                    ConcertPill(event,"Артист")
                }
            }
        }
        ui.onNodeWithText("Текст").assertIsSelected()
        ui.onNodeWithText("Очередь").performClick().assertIsSelected()
        ui.onNodeWithText("647").assertIsDisplayed()
        ui.onNodeWithText("Текст").performClick().assertIsSelected()
        ui.onNodeWithText("Концерт 19 марта в Челябинске").performClick()
        ui.onNodeWithText("Большая сцена").assertIsDisplayed()
        ui.onNodeWithText("В календарь").assertIsDisplayed()
        ui.onNodeWithText("Закрыть").performClick()
        ui.onNodeWithText("Большая сцена").assertDoesNotExist()
    }
}
