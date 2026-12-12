package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class UpdatePolicyTest {
    private val base="https://social.mangoecosystem.ru/"
    private val url=base+"static/downloads/android/socialnet.apk"
    private val release=AppRelease(4,"0.2.2",1024,"a".repeat(64),url,"")
    @Test fun onlySameOriginHttpsDownloads(){
        assertTrue(UpdatePolicy.trustedUrl(base,url))
        listOf("http://social.mangoecosystem.ru/static/downloads/android/a.apk",
            "https://social.mangoecosystem.ru.evil.test/static/downloads/android/a.apk",
            "https://evil.test/static/downloads/android/a.apk",
            "https://user@social.mangoecosystem.ru/static/downloads/android/a.apk",
            "https://social.mangoecosystem.ru:8443/static/downloads/android/a.apk",
            "https://social.mangoecosystem.ru/api/private.apk",url+"?redirect=elsewhere",
            base+"static/downloads/android/../private.apk").forEach{assertFalse(it,UpdatePolicy.trustedUrl(base,it))}
    }
    @Test fun acceptsLargeSignedReleaseMetadataButRejectsIncompleteManifest(){
        UpdatePolicy.validate(release,base)
        UpdatePolicy.validate(release.copy(size=3L*1024*1024*1024),base)
        listOf(release.copy(size=0),release.copy(size=-1),release.copy(code=0),
            release.copy(sha256="abc"),release.copy(name="")).forEach{candidate->
            assertTrue(runCatching{UpdatePolicy.validate(candidate,base)}.isFailure)
        }
    }
}
