package com.socialnet.mobile

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35])
class NativeDiscoveryTest {
    private fun item(id: Int = 1, price: Int = 10, quantity: Int = 2): JSONObject =
        JSONObject().put("id", id).put("seller_id", 2).put("title", "Книга")
            .put("price", price).put("quantity", quantity).put("stock", 99).put("active", true)

    @Test fun checkoutBindsConfirmationToEveryProductEvenIfTotalIsUnchanged() {
        val book = checkedCart(listOf(item()), 5)!!.single()
        val other = checkedCart(listOf(item(id = 2)), 5)!!.single()
        assertEquals(book.subtotal, other.subtotal)
        assertNotEquals(book, other)
        assertNotEquals(book, checkedCart(listOf(item(price = 20, quantity = 1)), 5)!!.single())
        assertNotEquals(book, checkedCart(listOf(item().put("seller_id", 3)), 5)!!.single())
        assertNotEquals(book, checkedCart(listOf(item().put("title", "Плакат")), 5)!!.single())
        val expected = book.expected()
        assertEquals(1, expected.getInt("id"))
        assertEquals(2, expected.getInt("seller_id"))
        assertEquals(10, expected.getInt("price"))
        assertEquals(2, expected.getInt("quantity"))
        assertEquals("Книга", expected.getString("title"))
        assertEquals(5, expected.length())
    }

    @Test fun invalidOrUnavailableLinesBlockCheckoutAndTotalsAreLongs() {
        assertNull(checkedCart(emptyList(), 5))
        assertNull(checkedCart(listOf(item()), 2))
        assertNull(checkedCart(listOf(item(), item()), 5))
        assertNull(checkedCart(listOf(item(2), item(1)), 5))
        assertNull(checkedCart(listOf(item().put("active", false)), 5))
        assertNull(checkedCart(listOf(item().put("stock", 1)), 5))
        listOf(-1, 0, 100).forEach { assertNull(checkedCart(listOf(item(quantity = it)), 5)) }
        listOf(-1, 0, 1_000_001).forEach { assertNull(checkedCart(listOf(item(price = it)), 5)) }
        val lines = (1..51).map { item(it, 1_000_000, 99) }
        assertNull(checkedCart(lines, 5))
        assertEquals(4_950_000_000L, checkedCart(lines.take(50), 5)!!.sumOf { it.subtotal })
    }

    @Test fun shipmentAndCompletionAreLimitedToTheRightRoles() {
        fun changes(status: String, seller: Boolean) = marketTransitions(status, seller).map { it.first }
        assertEquals(listOf("accepted", "cancelled"), changes("new", true))
        assertEquals(listOf("cancelled"), changes("new", false))
        assertEquals(listOf("shipped", "cancelled"), changes("accepted", true))
        assertEquals(listOf("cancelled"), changes("accepted", false))
        assertEquals(listOf("completed"), changes("shipped", false))
        assertTrue(changes("shipped", true).isEmpty())
        for (status in listOf("completed", "cancelled", "unknown")) {
            assertTrue(changes(status, true).isEmpty())
            assertTrue(changes(status, false).isEmpty())
        }
        assertTrue(walletNeedsVerification("/market/orders"))
        assertTrue(walletEndpoint("/market/orders/42/status", "POST"))
        assertFalse(walletEndpoint("/market/orders/42/status", "DELETE"))
        assertFalse(walletEndpoint("/market/orders/0/status", "POST"))
    }

    @Test fun spokenResumeConvertsSecondsOnceAndNeverSeeksPastEnd() {
        assertEquals(39_000, spokenResume(39, 120))
        assertEquals(0, spokenResume(-1, 120))
        assertEquals(0, spokenResume(120, 120))
        assertEquals(0, spokenResume(121, 120))
        assertEquals(0, spokenResume(Int.MAX_VALUE - 1, Int.MAX_VALUE))
    }
}
