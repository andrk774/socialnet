package com.socialnet.mobile

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import androidx.core.app.NotificationCompat
import org.json.JSONObject
import kotlinx.coroutines.*

/** Each transfer owns its notification until completion, cancellation or a new attempt. */
internal class MusicDownloadNotifications(
    private val context: Context,
    private val owner: Long,
    private val key: String,
    private val work: String? = null
) {
    private val tag = tagFor(owner, key)
    private var lastUpdate = 0L
    private var lastPercent = -1
    private var label = ""

    init {
        synchronized(active) { active[tag] = this }
    }

    fun start(track: JSONObject) {
        val metadata = playbackMetadata(track).build()
        label = listOfNotNull(metadata.title, metadata.artist).joinToString(" · ").take(180)
        progress(0)
    }

    fun paused(track: JSONObject, percent: Int) = synchronized(active) {
        if (active[tag] === this) {
            val metadata = playbackMetadata(track).build()
            label = listOfNotNull(metadata.title, metadata.artist).joinToString(" · ").take(180)
            post(percent.coerceIn(0,99), paused = true)
            active.remove(tag)
        }
    }

    fun progress(percent: Int): Unit = synchronized(active) {
        if (active[tag] !== this) return@synchronized
        // Network transfer may reach 100 before the atomic move to offline storage.
        val value = percent.coerceIn(0, 99)
        val now = SystemClock.elapsedRealtime()
        if (value <= lastPercent || (lastPercent > 0 && now - lastUpdate < 1_000)) return@synchronized
        lastUpdate = now
        lastPercent = value
        post(value)
    }

    fun complete(): Unit = synchronized(active) {
        if (active[tag] !== this) return@synchronized
        if (!post(null)) cancelNotification(context, tag)
        active.remove(tag)
    }

    fun close() = synchronized(active) {
        // A cancelled worker can finish after the replacement has already started.
        if (active[tag] === this) clear(context, tag)
    }

    private fun post(percent: Int?, paused: Boolean = false): Boolean {
        try {
            if (Build.VERSION.SDK_INT >= 33 &&
                context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false
            val manager = context.getSystemService(NotificationManager::class.java) ?: return false
            if (!manager.areNotificationsEnabled()) return false
            if (channel(context, manager).importance == NotificationManager.IMPORTANCE_NONE) return false

            val done = percent == null
            val icon = if (done) android.R.drawable.stat_sys_download_done else android.R.drawable.stat_sys_download
            val title = if (paused) "Загрузка на паузе" else context.getString(if (done) R.string.music_download_complete else R.string.music_download_active)
            val open = PendingIntent.getActivity(context, ID, Intent(context, MainActivity::class.java)
                .setAction(OPEN_DOWNLOADS)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            val lockScreen = NotificationCompat.Builder(context, CHANNEL).setSmallIcon(icon)
                .setContentTitle(title).setSilent(true).build()
            val builder = NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(icon).setContentTitle(title).setContentText(label)
                .setContentIntent(open).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setPublicVersion(lockScreen).setSilent(true).setOnlyAlertOnce(true)
                .setAutoCancel(done).setOngoing(!done && !paused)
                .setCategory(if (done) NotificationCompat.CATEGORY_STATUS else NotificationCompat.CATEGORY_PROGRESS)
            if (percent != null) {
                if (work != null) {
                    val intent = Intent(context, MusicDownloadPauseReceiver::class.java)
                        .setAction("com.socialnet.mobile.music.$work.$paused")
                        .putExtra("owner",owner).putExtra("track",key).putExtra("work",work).putExtra("resume",paused)
                    val action = PendingIntent.getBroadcast(context, ID, intent,
                        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
                    builder.addAction(if(paused) android.R.drawable.ic_media_play else android.R.drawable.ic_media_pause,
                        if(paused) "Продолжить" else "Пауза", action)
                }
                builder.setProgress(100, percent, !paused && percent == 0)
                    .setTimeoutAfter(11 * 60_000L) // A killed worker cannot leave permanent progress.
                if (percent > 0) builder.setSubText("$percent %")
            } else {
                // A playlist can contain hundreds of tracks. Keep the most recent completions.
                manager.activeNotifications.filter {
                    it.id == ID && it.tag != tag && it.tag?.startsWith(prefix(owner)) == true &&
                        it.notification.category == Notification.CATEGORY_STATUS
                }.sortedByDescending { it.postTime }.drop(2).forEach { manager.cancel(it.tag, ID) }
            }
            manager.notify(tag, ID, builder.build())
            return true
        } catch (_: RuntimeException) {
            // Notification permission and channel settings can change during a download.
            return false
        }
    }

    companion object {
        const val OPEN_DOWNLOADS = "com.socialnet.mobile.OPEN_MUSIC_DOWNLOADS"
        private const val CHANNEL = "music-downloads"
        private const val ID = 2302
        private val active = mutableMapOf<String, MusicDownloadNotifications>()
        private fun prefix(owner: Long) = "$CHANNEL:$owner:"
        private fun tagFor(owner: Long, key: String) = prefix(owner) + key

        private fun channel(context: Context, manager: NotificationManager): NotificationChannel =
            manager.getNotificationChannel(CHANNEL) ?: NotificationChannel(
                CHANNEL, context.getString(R.string.music_download_channel), NotificationManager.IMPORTANCE_LOW
            ).apply {
                setSound(null, null)
                manager.createNotificationChannel(this)
            }

        fun ensureChannel(context: Context): Boolean = runCatching {
            channel(context, requireNotNull(context.getSystemService(NotificationManager::class.java)))
            true
        }.getOrDefault(false)

        fun settingsIntent(context: Context): Intent {
            val enabled = context.getSystemService(NotificationManager::class.java)?.areNotificationsEnabled() == true
            return (if (enabled && ensureChannel(context)) {
                Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_CHANNEL_ID, CHANNEL)
            } else Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS))
                .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        }

        private fun cancelNotification(context: Context, tag: String) {
            runCatching { context.getSystemService(NotificationManager::class.java)?.cancel(tag, ID) }
        }

        private fun clear(context: Context, tag: String) {
            active.remove(tag)
            cancelNotification(context, tag)
        }

        fun cancel(context: Context, owner: Long, key: String) = synchronized(active) {
            clear(context, tagFor(owner, key))
        }

        fun clearAll(context: Context) = clearOtherAccounts(context, 0L)

        fun clearOtherAccounts(context: Context, owner: Long) = synchronized(active) {
            val tags = active.keys.toMutableSet()
            runCatching {
                context.getSystemService(NotificationManager::class.java)?.activeNotifications
                    ?.filter { it.id == ID }?.mapNotNullTo(tags) { it.tag }
            }
            for (tag in tags) {
                if (tag.startsWith("$CHANNEL:") && !tag.startsWith(prefix(owner))) clear(context, tag)
            }
        }
    }
}

/** Non-exported. A stale action cannot operate on a different account or replacement job. */
class MusicDownloadPauseReceiver : android.content.BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val owner = intent.getLongExtra("owner",0)
        val key = intent.getStringExtra("track") ?: return
        val work = intent.getStringExtra("work") ?: return
        if (owner <= 0 || runCatching { java.util.UUID.fromString(key).toString() }.getOrNull() != key) return
        val app = context.applicationContext
        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                withTimeout(8000L) {
                    val sync = MobileSync.get(app)
                    if (sync.cached().optJSONObject("user")?.optLong("id") != owner) return@withTimeout
                    val queue = OfflineMusic(app,owner)
                    val track = queue.requestedTrack(key) ?: return@withTimeout
                    if (intent.getBooleanExtra("resume",false)) queue.resume(track,expected=work)
                    else queue.pause(track,expected=work)
                }
            } catch (_: Exception) {
                // The durable queue remains accessible from the download center.
            } finally { pending.finish() }
        }
    }
}
