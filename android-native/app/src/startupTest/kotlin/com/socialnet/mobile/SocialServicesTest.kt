package com.socialnet.mobile

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35])
class SocialServicesTest {
    @Test fun locationIsRoundedBeforeSubmissionAndHiddenResultsAreDiscarded() {
        assertEquals(55.76 to -33.33, approximateNearby(55.756123, -33.3332))
        assertNull(approximateNearby(Double.NaN, 10.0))
        assertNull(approximateNearby(91.0, 80.0))
        assertNull(approximateNearby(12.0, -181.0))
        val person = JSONObject().put("id", 17).put("username", "demo").put("distance", "до 2 км")
            .put("lat", 55.756123).put("lon", 33.3332)
        val result = JSONObject().put("visible", true).put("people", JSONArray().put(person).put(person))
        val snapshot = nearbySnapshot(result)
        assertEquals("до 2 км", snapshot.people.single().distance)
        assertFalse(snapshot.toString().contains("55.756123"))
        assertTrue(nearbySnapshot(result.put("visible", false)).people.isEmpty())
        assertTrue(nearbySnapshot(JSONObject().put("visible", false)).people.isEmpty())
    }

    @Test fun catalogRoutesUseOnlyTrustedIdsAndAccountSpecificFavorites() {
        val row = JSONObject().put("id", 9).put("name", "Demo").put("kind", "game")
            .put("category", "Спорт").put("launch_url", "https://example.invalid/untrusted")
        val entry = requireNotNull(serviceEntry(row))
        assertEquals("mini-apps/9", entry.path)
        assertTrue(entry.matches(" СПОРТ "))
        assertTrue(entry.matches("deMo"))
        assertNull(serviceEntry(row.put("id", -1)))
        assertNotEquals(serviceFavoriteKey(101), serviceFavoriteKey(102))
        assertThrows(IllegalArgumentException::class.java) { serviceFavoriteKey(0) }
        val path = directoryPath(ServiceList.GAMES, "x&view=owned", "a/b")
        assertEquals("/app-directory?view=catalog&kind=game&q=x%26view%3Downed&category=a%2Fb", path)
        assertTrue(directoryPath(ServiceList.MY, "", "").startsWith("/app-directory?view=all&"))
        assertEquals(socialServices.size, socialServices.distinctBy { it.path }.size)
        assertTrue(socialServices.all { it.path.matches(Regex("[a-z0-9/._-]+")) && !it.path.contains("..") })
    }

    @Test fun walletHistoryUsesStableCursorAndNeverKeepsTheCounterpartyOrMemo() {
        fun page(id: Long, cursor: Long?) = JSONObject().put("balance", 38).put("debt", 2).put("transactions",
            JSONObject().put("items", JSONArray().put(JSONObject()
                .put("id", id).put("kind", "transfer").put("amount", 7).put("direction", "out")
                .put("memo", "Hidden memo").put("counterparty", JSONObject().put("name", "Private recipient"))
                .put("created_at", "2026-12-20T11:06:00Z"))).put("next_cursor", cursor ?: JSONObject.NULL))
        val first = coinPage(page(100, 100))
        assertEquals(100L, first.before)
        assertEquals(-7L, first.entries.single().amount)
        assertEquals(2L, first.debt)
        val next = coinPage(page(50, null), first)
        assertNull(next.before)
        assertEquals(listOf(100L, 50L), next.entries.map { it.id })
        assertFalse(next.toString().contains("Private recipient"))
        assertFalse(next.toString().contains("Hidden memo"))
        assertThrows(IllegalArgumentException::class.java) { coinPage(page(100, 100), first) }
    }

    @Test fun subscriptionUsesServerLimitsAndOnlyExistingPlansCanBeRenewed() {
        val body = JSONObject().put("days", 30).put("price", 220).put("active", false).put("auto_renew", false)
            .put("limits", JSONObject().put("antennas", JSONArray().put(4).put(21)))
        val inactive = plusDetails(body)
        assertFalse(inactive.canChange)
        assertEquals(4L, inactive.limits.single().regular)
        assertEquals(21L, inactive.limits.single().premium)
        body.put("active", true).put("expires_at", "2030-01-01T12:00:00Z")
        val active = plusDetails(body)
        assertTrue(active.canChange)
        assertNotEquals(active, plusDetails(body.put("price", 221)))
        assertThrows(IllegalArgumentException::class.java) { plusDetails(body.put("days", -1)) }
    }
}
