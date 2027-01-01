package com.socialnet.mobile

import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35])
class BusinessPolicyTest {
    private val now = Instant.parse("2026-01-01T12:00:00Z")
    private val start = now.plusSeconds(3600)
    private val end = start.plusSeconds(3600)

    @Test fun calendarDatesRequireFutureBoundedIntervals() {
        assertTrue(bookingSeriesValid(start, end, "", 1, ZoneOffset.UTC, now))
        assertTrue(bookingSeriesValid(start, start.plusSeconds(900), "", 1, ZoneOffset.UTC, now))
        assertTrue(bookingSeriesValid(start, start.plus(Duration.ofHours(8)), "weekly", 26, ZoneOffset.UTC, now))
        assertFalse(bookingSeriesValid(start, start.plusSeconds(899), "", 1, ZoneOffset.UTC, now))
        assertFalse(bookingSeriesValid(start, start.plusSeconds(28801), "", 1, ZoneOffset.UTC, now))
        assertFalse(bookingSeriesValid(now, end, "", 1, ZoneOffset.UTC, now))
        assertFalse(bookingSeriesValid(start, end, "daily", 1, ZoneOffset.UTC, now))
        assertFalse(bookingSeriesValid(start, end, "weekly", 27, ZoneOffset.UTC, now))
        assertFalse(bookingSeriesValid(start, end, "monthly", 2, ZoneOffset.UTC, now))
        assertFalse(bookingSeriesValid(start.plus(Duration.ofDays(170)), end.plus(Duration.ofDays(170)),
            "weekly", 4, ZoneOffset.UTC, now))
    }

    @Test fun nonexistentWallTimeInASeriesIsRejected() {
        val date = Instant.parse("2026-03-07T07:30:00Z")
        assertFalse(bookingSeriesValid(date, date.plusSeconds(3600), "daily", 2,
            ZoneId.of("America/New_York"), now))
    }

    @Test fun calendarIsUtcAndFoldsUtf8WithoutAllowingExtraFields() {
        val title = "Занятие, №1;\\\nМесто " + "🍊".repeat(45) + "\r\nEXTRA:line"
        val calendar = bookingCalendar(77, title, start, end, now)
        val unfolded = calendar.replace("\r\n ", "")
        assertTrue(calendar.endsWith("END:VCALENDAR\r\n"))
        assertTrue(calendar.split("\r\n").all { it.toByteArray().size <= 75 })
        assertTrue(unfolded.contains("DTSTART:20260101T130000Z\r\nDTEND:20260101T140000Z"))
        assertTrue(unfolded.contains("SUMMARY:Занятие\\, №1\\;\\\\\\nМесто " + "🍊".repeat(45) + "\\nEXTRA:line"))
        assertFalse(calendar.contains("\r\nEXTRA:"))
    }

    @Test fun supportLinksRejectSensitiveParametersAndCredentials() {
        assertTrue(publicSupportLink(""))
        assertTrue(publicSupportLink("https://example.org/public"))
        for (bad in listOf("https://example.org/#x", "https://example.org/?q=value", "https://user@example.org",
            "https:///missing", "https://example.org/back\\slash", "http://example.org", "https://example.org/" + "а".repeat(250))) {
            assertFalse(bad, publicSupportLink(bad))
        }
    }

    @Test fun supportFileNamesMustBePlainAndBounded() {
        assertTrue(supportFileName("Описание задачи.pdf"))
        for (bad in listOf("", "..", ".", "folder/x", "a\\b", "line\nbreak", "x".repeat(161), "я".repeat(91))) {
            assertFalse(supportFileName(bad))
        }
    }

    @Test fun decisionsBelongToCurrentApproverAndOwnerCanOnlyCancel() {
        val run = JSONObject().put("id", "00000000-0000-0000-0000-000000000001")
            .put("initiator_id", 9).put("status", "pending").put("current_step", 0)
            .put("steps", JSONArray().put(JSONObject().put("approver_id", 6)).put(JSONObject().put("approver_id", 7)))
        assertEquals(setOf("approve", "reject"), allowedDecisions(run, 6, false))
        assertEquals(setOf("cancel"), allowedDecisions(run, 9, false))
        assertEquals(setOf("cancel"), allowedDecisions(run, 8, true))
        assertTrue(allowedDecisions(run, 7, false).isEmpty())
        assertTrue(allowedDecisions(run.put("current_step", 1), 6, false).isEmpty())
        assertEquals(setOf("approve", "reject", "cancel"), allowedDecisions(run, 7, true))
        assertTrue(allowedDecisions(run.put("status", "approved"), 7, true).isEmpty())
        assertTrue(allowedDecisions(run.put("status", "pending").put("current_step", 2), 9, true).isEmpty())
        assertTrue(allowedDecisions(run.put("current_step", 0).put("id", "unexpected/path"), 6, true).isEmpty())
    }

    @Test fun eligibleLinksPreserveTheirSubjectAndRejectAmbiguousIds() {
        val base = "https://social.example.org/"
        val uuid = "00000000-0000-0000-0000-000000000001"
        for (path in listOf("admin?tab=tickets&ticket=5", "admin?tab=roles&user=1", "admin/errors",
            "forms?submission=$uuid", "forms?article=SN-005", "forms?community=7", "forms?ad=2", "workflows?community=4", "booking")) {
            assertEquals(path, nativeSection(base, base + path))
        }
        for (path in listOf("admin?tab=tickets&ticket=0", "admin?tab=users&ticket=5", "forms?submission=missing",
            "workflows?community=4&community=5", "forms?ad=0")) {
            assertNull(nativeSection(base, base + path))
        }
        assertNull(socialLink(base, base + "admin?tab=tickets&ticket=5"))
        assertEquals("support?ticket=5", socialLink(base, base + "support?ticket=5"))
    }
}
