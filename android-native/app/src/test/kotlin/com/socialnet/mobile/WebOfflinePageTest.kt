package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class WebOfflinePageTest {
    @Test fun fallbackDeclaresUtf8BeforeRussianText() {
        val html=String(WebOfflinePage.html.toByteArray(Charsets.UTF_8),Charsets.UTF_8)
        assertTrue(html.indexOf("<meta charset=\"utf-8\">") < html.indexOf("Нет соединения"))
        assertTrue(html.contains("Не удалось загрузить раздел"))
        assertFalse(html.contains('\uFFFD'))
    }
}
