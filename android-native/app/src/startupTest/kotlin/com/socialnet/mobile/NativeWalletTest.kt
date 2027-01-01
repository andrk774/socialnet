package com.socialnet.mobile

import android.content.Context
import android.net.Uri
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.time.Instant
import java.util.UUID

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35])
class NativeWalletTest {
    @Test fun transferRangeRejectsNegativeDecimalsOverflowAndWhitespace() {
        listOf("", "1.5", "-10", "0", " 1", "1 ", "01", "+1", "1e2", "1000001", "99999999999999999999")
            .forEach { assertNull(it, coinAmount(it)) }
        assertEquals(1L, coinAmount("1"))
        assertEquals(1000000L, coinAmount("1000000"))
        assertNull(coinAmount("100001", 100000L))
    }

    @Test fun walletWritesAreLimitedToExpectedRoutesAndMethods() {
        listOf("/wallet/transfer", "/wallet/purchases", "/wallet/daily-bonus", "/wallet/history/clear", "/plus/buy",
            "/fundraisers/7/donate", "/communities/14/donate", "/communities/14/wallet/payout",
            "/creator-products/7/buy", "/creator-products/2/notes", "/creator-products", "/loyalty/redeem")
            .forEach { assertTrue(it, walletEndpoint(it, "POST")) }
        listOf("/wallet/transfer?", "/wallet/../admin", "/creator-products/0/buy", "/communities/-3/donate",
            "//wallet/transfer", "/creator-products/2", "/plus", "/communities/01/wallet/payout")
            .forEach { assertFalse(it, walletEndpoint(it, "POST")) }
        assertTrue(walletEndpoint("/plus", "PATCH"))
        assertFalse(walletEndpoint("/plus/buy", "PATCH"))
        assertTrue(walletEndpoint("/creator-products/9", "DELETE"))
        assertFalse(walletEndpoint("/wallet/transfer", "DELETE"))
        assertTrue(walletNeedsVerification("/creator-products/12/buy"))
        assertFalse(walletNeedsVerification("/wallet/history/clear"))
    }

    @Test fun guardChecksLargeSumsRecentDuplicateOutgoingDebitsAndVelocity() {
        val now = Instant.parse("2026-03-07T12:00:00Z")
        fun tx(id: Long, seconds: Long, amount: Long) = CoinMovement(id, "", amount, now.minusSeconds(seconds).toString())
        val page = CoinPage(2000, 0, listOf(tx(1, 3, -1000), tx(2, 4, -21), tx(3, 299, -99)), null)
        assertEquals(4, transferWarnings(page, 1000, now).size)
        val clean = page.copy(entries = listOf(tx(1, 1, 10), tx(2, 300, -10), tx(3, 301, -10)))
        assertTrue(transferWarnings(clean, 10, now).isEmpty())
    }

    private fun paymentRow(status: String = "pending") = JSONObject()
        .put("id", UUID.randomUUID().toString()).put("package_id", "coins_100").put("coins", 100)
        .put("currency", "RUB").put("amount_kopecks", 9900).put("refunded_kopecks", 0)
        .put("created_at", "2026-03-08T01:00:00Z").put("status", status)
        .put("confirmation_url", "https://yoomoney.ru/checkout?order=1")

    @Test fun noCheckoutForTerminalStatesOrUnverifiedRedirects() {
        val row = paymentRow()
        assertNotNull(coinPayment(row).checkout)
        for (status in listOf("succeeded", "created", "canceled", "error", "refunded", "partially_refunded")) {
            assertNull(coinPayment(row.put("status", status)).checkout)
        }
        listOf("http://yoomoney.ru/checkout", "https://yoomoney.ru.evil.test/x", "https://other@yookassa.ru/x",
            "https://yoomoney.ru:8443/x", "https://yoomoney.ru@evil.test/x", "javascript:noop", "file:///checkout")
            .forEach { assertNull(checkoutUrl(it)) }
        assertThrows(IllegalArgumentException::class.java) { coinPayment(paymentRow().put("currency", "EUR")) }
        assertThrows(IllegalArgumentException::class.java) { coinPayment(paymentRow().put("refunded_kopecks", 9901)) }
        assertNull(paymentId("x/../y"))
        assertEquals("99,01 ₽", rubles(9901))
    }

    @Test fun uncertainOperationUsesOneKeyAcrossRecreationAndNoPlaintext() {
        val prefs = RuntimeEnvironment.getApplication().getSharedPreferences("transfer-test", Context.MODE_PRIVATE)
        val first = CoinAttempts(prefs, "profile:1")
        val operation = CoinReview(1, "/wallet/transfer",
            JSONObject().put("amount", 21).put("memo", "private memo").put("to_user_id", 3).toString(), "")
        val key = first.start(operation.operation)
        val again = CoinAttempts(prefs, "profile:1")
        assertEquals(key, again.start(operation.operation))
        assertNotEquals(key, CoinAttempts(prefs, "profile:2").start(operation.operation))
        assertNotEquals(key, again.start(operation.operation.replace("21", "22")))
        assertEquals(key, operation.body(key).getString("idempotency_key"))
        assertFalse(prefs.all.toString().contains("private memo"))
        again.complete(operation.operation, "stale")
        assertEquals(key, first.pending(operation.operation))
        first.complete(operation.operation, key)
        assertNull(again.pending(operation.operation))
    }

    @Test fun pendingCheckoutOnlyClearsWithMatchingTerminalOrder() {
        val prefs = RuntimeEnvironment.getApplication().getSharedPreferences("order-test", Context.MODE_PRIVATE)
        val store = CoinAttempts(prefs, "profile:1")
        val row = paymentRow()
        val payment = coinPayment(row)
        val op = payment.pack.operation
        val key = store.start(op)
        store.track(payment, key)
        store.settle(coinPayment(paymentRow("succeeded")))
        assertEquals(key, store.pending(op))
        assertFalse(prefs.all.toString().contains("checkout"))
        store.settle(coinPayment(row.put("status", "succeeded")))
        assertNull(store.pending(op))
    }

    @Test fun promotionOnlyAcceptsActiveDemoAndCatalogUsesSafeFilters() {
        val start = Instant.parse("2026-01-12T00:00:00Z")
        val terms = JSONObject().put("demo", true).put("version", "demo-1").put("restriction", "test")
            .put("starts_at", start.toString()).put("ends_at", start.plusSeconds(3600).toString())
        assertNull(promotionTerms(terms, start).amount)
        assertThrows(IllegalArgumentException::class.java) { promotionTerms(terms, start.plusSeconds(3600)) }
        assertThrows(IllegalArgumentException::class.java) { promotionTerms(terms.put("demo", false), start) }
        assertEquals("author=7", catalogFilter(Uri.parse("/digital?author=7")))
        assertEquals("library=1", catalogFilter(Uri.parse("/digital?author=7&library=1")))
        assertEquals("", catalogFilter(Uri.parse("/digital?author=-5")))
    }
}
