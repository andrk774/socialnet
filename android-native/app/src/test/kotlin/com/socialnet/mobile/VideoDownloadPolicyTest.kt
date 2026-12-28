package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class VideoDownloadPolicyTest {
    private val mobile=VideoNetworkState(true,true,false)
    @Test fun defaultWaitsForWifiAndDoesNotOverridePowerOrOffline() {
        val policy=VideoDownloadPolicy()
        assertEquals("Ожидание Wi-Fi",policy.waiting(mobile))
        assertNull(policy.waiting(mobile.copy(metered=false)))
        assertNull(policy.waiting(mobile,exception=true))
        assertNotNull(policy.waiting(mobile.copy(connected=false),exception=true))
        assertNotNull(policy.waiting(mobile.copy(battery=10),exception=true))
        assertNull(policy.waiting(mobile.copy(battery=10,charging=true),exception=true))
    }
    @Test fun separateRoamingAndSizeProfilesAreEnforced() {
        val policy=VideoDownloadPolicy(mobile=true,mobileLimitMb=20)
        assertNull(policy.waiting(mobile,20L*1024*1024))
        assertNotNull(policy.waiting(mobile,20L*1024*1024+1))
        assertNotNull(policy.waiting(mobile.copy(roaming=true)))
        assertNull(policy.copy(roaming=true).waiting(mobile.copy(roaming=true)))
        assertNull(policy.waiting(mobile.copy(roaming=true),Long.MAX_VALUE,exception=true))
    }
}
