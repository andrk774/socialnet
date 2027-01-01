package com.socialnet.mobile

import java.time.Instant
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35])
class ManagementPolicyTest {
    private val now = Instant.parse("2026-01-01T00:00:00Z")
    private val owner = DeskPrincipal(1, emptySet())
    private val reviewer = DeskPrincipal(2, setOf("ads.read", "ads.manage"))

    @Test fun noRoleAloneGrantsStaffAccess() {
        assertTrue(owner.copy(role = "admin").tabs(false).isEmpty())
        assertEquals(listOf(DeskTab.OwnAds), owner.tabs(true))
        assertTrue(owner.copy(id = 0).tabs(true).isEmpty())
        assertEquals(listOf(DeskTab.Ads), reviewer.tabs(false))
        assertEquals(listOf(DeskTab.Reports), owner.copy(permissions = setOf("reports.read")).tabs(false))
        assertFalse(DeskTab.Appeals in owner.copy(permissions = setOf("reports.resolve")).tabs(false))
        assertTrue(DeskTab.Appeals in owner.copy(permissions = setOf("reports.read", "reports.resolve")).tabs(false))
    }

    @Test fun banRestrictionsMatchStaffHierarchy() {
        val mod = DeskPrincipal(3, setOf("users.ban"), "moderator")
        assertFalse(owner.canBan(2, "user"))
        assertFalse(mod.canBan(3, "user"))
        assertFalse(mod.canBan(4, "moderator"))
        assertTrue(mod.canBan(4, "user"))
        assertTrue(mod.copy(role = "admin").canBan(4, "moderator"))
        assertFalse(mod.copy(role = "admin").canBan(4, "admin"))
    }

    @Test fun priceIsExactAndBounded() {
        assertEquals(1L, campaignAmount("0,01"))
        assertEquals(100_003L, campaignAmount("1000.03"))
        assertEquals(1_000_000_000L, campaignAmount("10000000"))
        for (bad in listOf("0", "-2", "+3", "1.011", "1.2.3", "1e3", "10000000.01", "")) assertNull(campaignAmount(bad))
        assertEquals(0L, campaignAmount("0", 10_000_000, true))
        assertNull(campaignAmount("100000.01", 10_000_000, true))
    }

    @Test fun campaignsRequireHttpsWithoutCredentials() {
        assertTrue(campaignLink("https://example.org/test?utm=1"))
        for (url in listOf("http://example.org", "https://user@example.org", "https:///path", "file:///test",
            "https://example.org/" + "я".repeat(1024))) assertFalse(campaignLink(url))
    }

    @Test fun campaignOwnerAndReviewerAreSeparated() {
        val ad = JSONObject().put("id", 7).put("owner_id", owner.id).put("status", "pending")
            .put("ends_at", now.plusSeconds(60).toString()).put("cpm_kopecks", 170)
        assertTrue(campaignActions(owner, true, ad, 100, now).isEmpty())
        assertTrue(campaignActions(reviewer.copy(permissions = setOf("ads.read")), true, ad, 100, now).isEmpty())
        assertFalse("approve" in campaignActions(reviewer.copy(id = owner.id), true, ad, 100, now))
        assertEquals(setOf("approve", "reject"), campaignActions(reviewer, true, ad, 100, now))
        assertEquals(setOf("reject"), campaignActions(reviewer, true, ad, 100, now.plusSeconds(60)))
        ad.put("status", "draft")
        assertEquals(setOf("edit", "submit"), campaignActions(owner, false, ad, 100, now))
        assertEquals(setOf("edit"), campaignActions(owner, false, ad, 0, now))
        assertTrue(campaignActions(reviewer, false, ad, 100, now).isEmpty())
        ad.put("status", "paused")
        assertEquals(setOf("resume"), campaignActions(owner, false, ad, 0, now))
        assertTrue(campaignActions(owner, false, ad, 0, now.plusSeconds(60)).isEmpty())
    }

    @Test fun moderationPathsAreRestrictedToSupportedTargets() {
        val report = JSONObject().put("target_type", "comment").put("target_id", 123)
        assertEquals("/mod/comments/123", moderationTarget(report))
        assertNull(moderationTarget(report.put("target_uuid", "invalid/path")))
        assertNull(moderationTarget(report.put("target_uuid", JSONObject.NULL).put("target_type", "message")))
    }

    @Test fun noticeCoordinatesAreFiniteAndGeographicallyBounded() {
        assertEquals(listOf(50.2, 37.0, 55.2, 45.0), noticeArea(listOf("50,2", "37", "55.2", "45")))
        assertNull(noticeArea(listOf("30", "0", "35.1", "0")))
        assertNull(noticeArea(listOf("30", "0", "31", "8.1")))
        assertNull(noticeArea(listOf("31", "0", "30", "1")))
        assertNull(noticeArea(listOf("NaN", "0", "1", "2")))
    }

    @Test fun financeAndSystemPermissionsCombineOnlyForCheckout() {
        val finance = DeskPrincipal(4, setOf("finance.manage"))
        assertTrue(DeskTab.Finance in finance.tabs(false))
        assertTrue(DeskTab.Monetization in finance.tabs(false))
        assertFalse(DeskTab.Checkout in finance.tabs(false))
        assertTrue(DeskTab.Checkout in finance.copy(permissions = finance.permissions + "system.manage").tabs(false))
        assertFalse(DeskTab.Checkout in finance.copy(permissions = setOf("system.manage")).tabs(false))
        assertFalse(DeskTab.Counters in DeskPrincipal(4, setOf("system.read")).tabs(false))
        assertTrue(DeskTab.Translation in DeskPrincipal(4, setOf("localization.publish")).tabs(false))
    }

    @Test fun counterAddressesUseTheIdTypeOfTheTarget() {
        val uuid = "00000000-0000-0000-0000-000000000001"
        assertEquals("/admin/view-counts/post/5", counterAddress("post", "5"))
        assertEquals("/admin/view-counts/clip/$uuid", counterAddress("clip", uuid))
        assertNull(counterAddress("post", uuid))
        assertNull(counterAddress("post", "-1"))
        assertNull(counterAddress("clip", "7"))
        assertNull(counterAddress("video", "unknown/path"))
        assertNull(counterAddress("other", "9"))
    }

    @Test fun missingAnalyticsNeverYieldInfiniteRates() {
        assertNull(monetizationRatio(100.0, 0.0))
        assertNull(monetizationRatio(100.0, Double.NaN))
        assertEquals(25.0, monetizationRatio(100.0, 4.0)!!, 0.0001)
    }
}
