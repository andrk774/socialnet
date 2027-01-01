package com.socialnet.mobile

import android.Manifest
import android.app.Notification
import android.app.NotificationManager
import android.app.NotificationChannel
import android.provider.Settings
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowSystemClock
import java.time.Duration

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35, 36])
class MusicDownloadNotificationsTest {
    private val app get() = RuntimeEnvironment.getApplication()
    private val manager get() = requireNotNull(app.getSystemService(NotificationManager::class.java))
    private fun notices() = manager.activeNotifications.map { it.notification }
        .filter { it.channelId == "music-downloads" }

    @Before fun prepare() {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        MusicDownloadNotifications.clearAll(app)
    }

    @After fun cleanup() {
        MusicDownloadNotifications.clearAll(app)
    }

    private fun download(owner: Long, key: String) = MusicDownloadNotifications(app, owner, key).apply {
        start(JSONObject().put("title", "Мой\nтрек").put("artist", "Группа"))
    }

    @Test fun privateSilentProgressBecomesDismissibleOnlyAfterSave() {
        val task = download(1, "first")
        val starting = notices().single()
        assertTrue(starting.extras.getBoolean(Notification.EXTRA_PROGRESS_INDETERMINATE))
        assertTrue(starting.flags and Notification.FLAG_ONGOING_EVENT != 0)
        assertNull(manager.getNotificationChannel(starting.channelId).sound)
        task.progress(100)
        val progress = notices().single()
        assertEquals(99, progress.extras.getInt(Notification.EXTRA_PROGRESS))
        assertEquals(Notification.CATEGORY_PROGRESS, progress.category)
        task.complete()
        task.close()
        val done = notices().single()
        assertEquals(app.getString(R.string.music_download_complete), done.extras.getCharSequence(Notification.EXTRA_TITLE))
        assertEquals("Мой трек · Группа", done.extras.getCharSequence(Notification.EXTRA_TEXT))
        assertEquals(Notification.VISIBILITY_PRIVATE, done.visibility)
        assertNull(done.publicVersion.extras.getCharSequence(Notification.EXTRA_TEXT))
        assertTrue(done.flags and Notification.FLAG_AUTO_CANCEL != 0)
        assertEquals(0, done.flags and Notification.FLAG_ONGOING_EVENT)
        assertEquals(MusicDownloadNotifications.OPEN_DOWNLOADS, shadowOf(done.contentIntent).savedIntent.action)
        MusicDownloadNotifications.cancel(app, 1, "first")
        assertTrue(notices().isEmpty())
    }

    @Test fun unknownLengthRemainsIndeterminateAndKnownLengthUsesWorkerProgress() {
        assertTrue(MusicDownloadNotifications.ensureChannel(app))
        val task = download(1, "first")
        task.progress(0)
        assertTrue(notices().single().extras.getBoolean(Notification.EXTRA_PROGRESS_INDETERMINATE))
        task.progress(28)
        val progress = notices().single().extras
        assertFalse(progress.getBoolean(Notification.EXTRA_PROGRESS_INDETERMINATE))
        assertEquals(28, progress.getInt(Notification.EXTRA_PROGRESS))
        task.progress(40)
        assertEquals(28, notices().single().extras.getInt(Notification.EXTRA_PROGRESS))
        ShadowSystemClock.advanceBy(Duration.ofSeconds(1))
        task.progress(73)
        assertEquals(73, notices().single().extras.getInt(Notification.EXTRA_PROGRESS))
        task.close()
        assertTrue(notices().isEmpty())
    }

    @Test fun staleWorkersCannotCancelOrResurrectOtherTransfers() {
        val original = download(1, "first")
        val second = download(1, "second")
        val retry = download(1, "first")
        original.close()
        assertEquals(2, notices().size)
        second.close()
        second.complete()
        assertEquals(Notification.CATEGORY_PROGRESS, notices().single().category)
        retry.complete()
        val other = download(2, "first")
        assertEquals(2, notices().size)
        MusicDownloadNotifications.clearOtherAccounts(app, 2)
        assertEquals(Notification.CATEGORY_PROGRESS, notices().single().category)
        MusicDownloadNotifications.clearAll(app)
        other.progress(55)
        other.complete()
        assertTrue(notices().isEmpty())
    }

    @Test fun playlistLimitsCompletedNoticesButKeepsActiveTransfers() {
        val pending = download(1, "pending")
        repeat(6) { download(1, it.toString()).complete() }
        assertEquals(3, notices().count { it.category == Notification.CATEGORY_STATUS })
        assertEquals(1, notices().count { it.category == Notification.CATEGORY_PROGRESS })
        pending.close()
    }

    @Test fun settingsTargetOnlyMusicDownloadsUnlessTheWholeAppIsBlocked() {
        val settings = MusicDownloadNotifications.settingsIntent(app)
        assertEquals(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS, settings.action)
        assertEquals("music-downloads", settings.getStringExtra(Settings.EXTRA_CHANNEL_ID))
        assertEquals(app.packageName, settings.getStringExtra(Settings.EXTRA_APP_PACKAGE))
        shadowOf(manager).setNotificationsEnabled(false)
        try {
            val blocked = MusicDownloadNotifications.settingsIntent(app)
            assertEquals(Settings.ACTION_APP_NOTIFICATION_SETTINGS, blocked.action)
            download(1, "blocked").complete()
            assertTrue(notices().isEmpty())
        } finally {
            shadowOf(manager).setNotificationsEnabled(true)
        }
    }

    @Test fun disabledChannelIsNotRecreatedOrRaised() {
        manager.createNotificationChannel(NotificationChannel(
            "music-downloads", "Downloads", NotificationManager.IMPORTANCE_NONE
        ))
        val task = download(1, "silent")
        task.progress(33)
        assertTrue(notices().isEmpty())
        task.complete()
        assertTrue(notices().isEmpty())
        assertEquals(NotificationManager.IMPORTANCE_NONE,
            manager.getNotificationChannel("music-downloads").importance)
        assertEquals(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS,
            MusicDownloadNotifications.settingsIntent(app).action)
    }

    @Test fun missingNotificationPermissionSkipsProgressAndCompletion() {
        shadowOf(app).denyPermissions(Manifest.permission.POST_NOTIFICATIONS)
        val task = download(1, "first")
        task.progress(42)
        task.complete()
        task.close()
        assertTrue(notices().isEmpty())
    }

    @Test fun pausingAndResumingUseDifferentPrivateActions() {
        val track=JSONObject().put("title","Тест").put("artist","Исполнитель")
        val current=MusicDownloadNotifications(app,23,"track","work-id")
        current.start(track)
        val pause=notices().single().actions.single()
        assertEquals("Пауза",pause.title)
        val intent=shadowOf(pause.actionIntent).savedIntent
        assertEquals(23L,intent.getLongExtra("owner",0))
        assertEquals("work-id",intent.getStringExtra("work"))
        assertFalse(intent.getBooleanExtra("resume",true))
        MusicDownloadNotifications(app,23,"track","work-id").paused(track,57)
        current.close()
        val paused=notices().single()
        assertEquals(57,paused.extras.getInt(Notification.EXTRA_PROGRESS))
        val resume=paused.actions.single()
        assertEquals("Продолжить",resume.title)
        assertTrue(shadowOf(resume.actionIntent).savedIntent.getBooleanExtra("resume",false))
        assertNotEquals(pause.actionIntent,resume.actionIntent)
    }

    @Test fun recapSharesOnlyTheVisibleSummary() {
        val data=JSONObject("""{"period":"year","year":2031,"days":7,"tracks":12,
            "top_artists":[{"artist":"Артист"}],"top_tracks":[{"id":"private-id","artist":"А",
            "title":"Тест","url":"private-url"},{"title":"private-second"}]}""")
        val text=musicRecapText(data)
        assertTrue(text.contains("2031"))
        assertTrue(text.contains("Трек № 1 — А — Тест"))
        assertFalse(text.contains("private"))
        assertEquals("",musicRecapText(JSONObject()))
    }
}
