package com.socialnet.tv;

import org.junit.Test;
import static org.junit.Assert.*;

public class ScreenRulesTest {
    private final String id = "f9544ea7-25ab-48da-a609-a18a103f313e";

    @Test public void onlyCatalogMedia() {
        for (String path : new String[]{"/audio/"+id+".mp3","/video/"+id+"/720p.mp4",
                "/video/"+id+"/360p.mp4","/video/"+id+"/master.m3u8"})
            assertEquals(ScreenRules.ORIGIN + path, ScreenRules.media(path));
    }

    @Test public void noExternalOrPrivateTargets() {
        for (String path : new String[]{null, "//example.org", "https://example.org/audio/"+id+".mp3",
                "/video/"+id+".mp3", "/audio/"+id+".mp3?q", "/audio/"+id+".mp3#part",
                "/video/"+id+"/../720p.mp4","/api/v1/me","/video/"+id+"/index.m3u8"})
            assertThrows(IllegalArgumentException.class, () -> ScreenRules.media(path));
    }

    @Test public void limits() {
        assertTrue(ScreenRules.validLoad(2000, 1999, 0));
        assertFalse(ScreenRules.validLoad(2001, 1999, 0));
        assertFalse(ScreenRules.validLoad(1, 1, 0));
        assertFalse(ScreenRules.validLoad(1, -1, 0));
        assertFalse(ScreenRules.validLoad(1, 0, 86400001));
        assertEquals(0, ScreenRules.seek(-5, 100));
        assertEquals(100, ScreenRules.seek(Long.MAX_VALUE, 100));
    }

    @Test public void noCommandsBeforeConfirmationOrReplays() {
        assertFalse(ScreenRules.canApply(false, 1, 0));
        assertFalse(ScreenRules.canApply(true, 1, 1));
        assertFalse(ScreenRules.canApply(true, 1, 2));
        assertTrue(ScreenRules.canApply(true, 2, 1));
    }
}
