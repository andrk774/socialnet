package com.socialnet.mobile

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows=[InitProviderShadow::class],sdk=[35])
class DirectorySearchGroupsTest {
    @Test fun clipsHaveTheirOwnGroupAndDoNotRepeatInPosts() {
        val response=JSONObject("""{"users":[{"id":2}],"posts":[{"id":1},{"id":2}],"clips":[{"id":"2"}],
            "videos":[],"tracks":[{"id":"t1"}],"routes":null,"unknown":[{"id":12}]}""")
        val groups=directoryGroups("all",response)
        assertEquals(listOf("users","posts","clips","tracks"),groups.keys.toList())
        assertEquals("1",groups.getValue("posts").single().optString("id"))
        assertEquals("2",groups.getValue("clips").single().optString("id"))
        assertEquals("2",groups.getValue("users").single().optString("id"))
    }
    @Test fun singleTabReadsItemsEvenWhenOtherGroupsAreMissing() {
        val response=JSONObject("""{"items":[{"id":"v1"},{"id":"v2"}]}""")
        assertEquals(listOf("v1","v2"),directoryGroups("videos",response).getValue("videos").map{it.optString("id")})
        assertTrue(directoryGroups("tracks",JSONObject()).isEmpty())
    }
}
