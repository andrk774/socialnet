package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class MangoUiTest {
    @Test fun onlyStoredFilesCanReachFullProgress() {
        assertEquals(99, transferProgress(true, 0, 100))
        assertEquals(0, transferProgress(true, 0, -12))
        assertNull(transferProgress(false, 0, 100))
        assertEquals(100, transferProgress(false, 451, 0))
    }
}
