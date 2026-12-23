package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class RegistrationTest {
    @Test fun pastedHandleAndReservedBotNames() {
        assertEquals("Sky_07", cleanSignupName("\uFEFF @Sky_07\u200B"))
        assertNull(signupNameError("Sky_07"))
        assertNotNull(signupNameError("Bot12"))
        assertNotNull(signupNameError("alex-123"))
        assertNotNull(signupNameError("ру"))
        assertNull(signupNameError("a".repeat(32)))
        assertNotNull(signupNameError("a".repeat(33)))
    }

    @Test fun passwordLengthMatchesServerCodePoints() {
        assertFalse(validSignupPassword("🙂".repeat(4)))
        assertTrue(validSignupPassword("🙂".repeat(8)))
        assertTrue(validSignupPassword("🙂".repeat(128)))
        assertFalse(validSignupPassword("🙂".repeat(129)))
    }

    @Test fun registrationConflictIdentifiesFieldWithoutLeakingInput() {
        val path = "/auth/register"
        assertTrue(authError(path, 409, "conflict", setOf("username"))!!.contains("имя пользователя"))
        assertTrue(authError(path, 409, "conflict", setOf("email"))!!.contains("почта"))
        assertTrue(authError(path, 422, "validation_failed", setOf("password"))!!.contains("128"))
        assertNull(authError("/auth/login", 401, "invalid_credentials", emptySet()))
        assertNull(authError("/posts", 409, "conflict", setOf("username")))
    }
}
