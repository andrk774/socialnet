package com.socialnet.mobile
import org.junit.Assert.*
import org.junit.Test

class SessionCookiesTest {
    @Test fun secureCookieTakesPrecedenceOverLegacyAndOtherOriginsNames() {
        val header="refresh_token=legacy; __Host-social_session=current; social_session=wrong"
        assertEquals("current", SessionCookies.read("https://social.example/",header))
        assertEquals("legacy", SessionCookies.read("http://localhost/",header))
        assertNull(SessionCookies.read("https://social.example/","refresh_token=legacy"))
        assertNull(SessionCookies.read("https://social.example/","other__Host-social_session=wrong"))
        assertNull(SessionCookies.read("https://social.example/","__Host-social_session="))
        assertNull(SessionCookies.read("https://social.example/",null))
    }
}
