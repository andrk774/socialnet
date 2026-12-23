package com.socialnet.mobile

import android.app.Notification
import android.app.PendingIntent
import android.content.Intent
import androidx.media3.session.MediaSession
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35, 36])
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class MusicStatusBarTest {
    @Test fun keepsFullSingleLineTitleAndSeparateArtist() {
        val metadata = playbackMetadata(JSONObject()
            .put("title", "  Длинное\r\nназвание песни 🎧  ")
            .put("artist", "  Исполнитель  ")).build()
        assertEquals("Длинное название песни 🎧", metadata.title)
        assertEquals(metadata.title, metadata.displayTitle)
        assertEquals("Исполнитель", metadata.artist)
        assertEquals(metadata.artist, metadata.subtitle)
    }

    @Test fun missingTagsDoNotExposeTrackIdentifiersOrNull() {
        for (missing in listOf(JSONObject.NULL, " \t ", null)) {
            val track = JSONObject().put("id", "internal-id").put("url", "file:///music")
                .put("title", missing).put("artist", missing)
            val metadata = playbackMetadata(track).build()
            assertEquals("Без названия", metadata.displayTitle)
            assertNull(metadata.subtitle)
        }
    }

    @Suppress("DEPRECATION")
    @Test fun notificationUsesCurrentSessionEvenBeforeAudioIsReady() {
        val context = RuntimeEnvironment.getApplication()
        val music = MusicSession.get(context)
        val tracks = listOf("Первая", "Вторая").mapIndexed { index, title ->
            JSONObject().put("id", index.toString()).put("title", title).put("artist", "Группа")
        }
        val player = MusicSessionPlayer(music)
        val open = PendingIntent.getActivity(context, 0,
            Intent(context, MainActivity::class.java).setAction(MainActivity.OPEN_MUSIC),
            PendingIntent.FLAG_IMMUTABLE)
        val session = MediaSession.Builder(context, player).setSessionActivity(open).build()
        try {
            for (index in tracks.indices) {
                music.start(tracks, index)
                player.refresh()
                val notification = preparingMusicNotification(context, session)
                val title = tracks[index].getString("title")
                assertEquals(title, session.player.mediaMetadata.displayTitle)
                assertEquals(title, notification.extras.getCharSequence(Notification.EXTRA_TITLE))
                assertEquals("Группа", notification.extras.getCharSequence(Notification.EXTRA_TEXT))
                assertEquals(session.platformToken, notification.extras.getParcelable(Notification.EXTRA_MEDIA_SESSION))
                assertEquals(Notification.CATEGORY_TRANSPORT, notification.category)
                assertEquals(open, notification.contentIntent)
            }
            music.close()
            player.refresh()
            assertNull(session.player.mediaMetadata.displayTitle)
        } finally {
            session.release()
            player.release()
            music.releaseController()
            music.close()
        }
    }
}
