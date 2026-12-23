package com.socialnet.mobile

import org.junit.Assert.assertEquals
import org.junit.Test

class SectionNavigationTest {
    @Test fun restoreOnlyNamedTopLevelDestinations() {
        mainDestinations.forEach { assertEquals(it, restoredSection(it)) }
        listOf(null, "", "settings", "/im/1234", "https://example.org/")
            .forEach { assertEquals("Главная", restoredSection(it)) }
    }
}
