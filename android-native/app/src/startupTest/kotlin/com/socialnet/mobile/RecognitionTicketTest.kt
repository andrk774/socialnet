package com.socialnet.mobile

import android.content.Intent
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import java.time.LocalDate
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35], qualifiers = "ru-rRU-w360dp-h800dp-xxhdpi")
class RecognitionTicketTest {
    @get:Rule val ui = createComposeRule()
    private val event = TrackConcert(
        LocalDate.of(2030, 3, 19), "в Челябинске", "Сцена", "https://tickets.example.org/tour/1"
    )

    @Test fun validatesBeforeShowingPurchase() {
        val data = JSONObject().put("concert", event.payload())
        assertEquals(event, upcomingConcert(data, event.day))
        data.getJSONObject("concert").put("ticket_url", "intent://untrusted")
        assertEquals("", upcomingConcert(data, event.day)?.ticketUrl)
        data.getJSONObject("concert").remove("ticket_url")
        assertEquals("", upcomingConcert(data, event.day)?.ticketUrl)
    }

    @Test fun previewsDomainThenOpensOnlyTheSelectedLink() {
        ui.setContent { MaterialTheme { ConcertPill(event, "Артист") } }
        val application = shadowOf(RuntimeEnvironment.getApplication())
        application.clearNextStartedActivities()
        ui.onNodeWithText("Концерт 19 марта в Челябинске").performClick()
        ui.onNodeWithText("tickets.example.org").assertIsDisplayed()
        assertNull(application.peekNextStartedActivity())
        ui.onNodeWithText("Купить билеты").performScrollTo().performClick()
        val intent = requireNotNull(application.nextStartedActivity)
        assertEquals(Intent.ACTION_VIEW, intent.action)
        assertTrue(intent.hasCategory(Intent.CATEGORY_BROWSABLE))
        assertEquals(event.ticketUrl, intent.dataString)
    }
}
