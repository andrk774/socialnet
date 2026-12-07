package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class WebCachePolicyTest {
    @Test fun privateAndCapabilityResponsesAreNeverEligible() {
        for(path in listOf("/api/v1/mod/reports/1/conversation", "/api/v1/users/me", "/admin", "/admin/users", "/mini-app-preview/token/content", "/mini-app-files/1/token/index.html", "/mini-app-content/1", "/media/private.jpg", "/video/private/master.m3u8", "/api/v1/auth/refresh")) {
            assertFalse(path, WebCachePolicy.eligiblePath(path))
        }
        assertTrue(WebCachePolicy.eligiblePath("/static/app/main.js"))
        assertTrue(WebCachePolicy.eligiblePath("/music"))
    }

    @Test fun serverPrivacyDirectivesAndDownloadDispositionAreHonored() {
        for(headers in listOf(mapOf("Cache-Control" to "private, no-store"), mapOf("CACHE-CONTROL" to "NO-CACHE"), mapOf("Set-Cookie" to "session=synthetic"), mapOf("Content-Disposition" to "attachment; filename=test.html"))) {
            assertFalse(WebCachePolicy.mayStore("/static/test.js",200,"text/javascript",headers))
        }
        assertFalse(WebCachePolicy.mayStore("/static/test.js",206,"text/javascript",emptyMap()))
        assertFalse(WebCachePolicy.mayStore("/static/test.js",401,"text/javascript",emptyMap()))
        assertFalse(WebCachePolicy.mayStore("/music",200,"text/html",emptyMap()))
        assertTrue(WebCachePolicy.mayStore("/static/app/main.js",200,"text/javascript",mapOf("Cache-Control" to "public, max-age=60")))
    }

    @Test fun offlineHtmlRetainsOriginAndExecutionRestrictions() {
        val headers=mapOf("Content-Security-Policy" to "default-src 'none'; sandbox allow-scripts", "X-Content-Type-Options" to "nosniff", "Referrer-Policy" to "no-referrer", "X-Frame-Options" to "DENY", "Set-Cookie" to "synthetic")
        val saved=WebCachePolicy.retainedHeaders(headers)
        assertEquals(headers["Content-Security-Policy"],saved["Content-Security-Policy"])
        assertEquals("nosniff",saved["X-Content-Type-Options"])
        assertEquals("no-referrer",saved["Referrer-Policy"])
        assertEquals("DENY",saved["X-Frame-Options"])
        assertFalse(saved.containsKey("Set-Cookie"))
    }
}
