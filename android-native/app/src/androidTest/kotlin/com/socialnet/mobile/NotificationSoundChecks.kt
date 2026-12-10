package com.socialnet.mobile

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.media.MediaMetadataRetriever
import android.provider.Settings
import java.util.UUID

/** Channel API regression check. All synthetic channels use isolated IDs and are removed. */
internal fun verifyNotificationSound(context: Context): String {
    val manager = context.getSystemService(NotificationManager::class.java)
    val prefix = "qa-notification-sound-${UUID.randomUUID()}"
    val ids = mutableListOf<String>()
    fun pair(kind: String): Pair<String, String> {
        val pair = "$prefix-$kind-new" to "$prefix-$kind-old"
        ids.add(pair.first); ids.add(pair.second)
        return pair
    }
    try {
        val (fresh, absent) = pair("fresh")
        val first = NotificationSounds.ensureChannel(context, fresh, absent)
        check(first.sound == NotificationSounds.websiteUri(context))
        check(NotificationSounds.ensureChannel(context, fresh, absent).id == first.id)
        for ((name, importance, sound) in listOf(
            Triple("blocked", NotificationManager.IMPORTANCE_NONE, Settings.System.DEFAULT_NOTIFICATION_URI),
            Triple("quiet", NotificationManager.IMPORTANCE_LOW, Settings.System.DEFAULT_NOTIFICATION_URI),
            Triple("silent", NotificationManager.IMPORTANCE_DEFAULT, null),
            Triple("custom", NotificationManager.IMPORTANCE_DEFAULT, NotificationSounds.websiteUri(context)),
        )) {
            val (newId, oldId) = pair(name)
            manager.createNotificationChannel(NotificationChannel(oldId, "QA temporary", importance).apply { setSound(sound, NotificationSounds.attributes) })
            val preserved = NotificationSounds.ensureChannel(context, newId, oldId)
            check(preserved.id == oldId && preserved.sound == sound && preserved.importance == importance) { "Changed $name preference" }
            check(manager.getNotificationChannel(newId) == null)
        }
        val (newId, oldId) = pair("standard")
        manager.createNotificationChannel(NotificationChannel(oldId, "QA temporary", NotificationManager.IMPORTANCE_DEFAULT).apply {
            setSound(Settings.System.DEFAULT_NOTIFICATION_URI, NotificationSounds.attributes)
            enableVibration(true); vibrationPattern = longArrayOf(0, 50, 20, 50)
            setShowBadge(false)
        })
        val migrated = NotificationSounds.ensureChannel(context, newId, oldId)
        check(migrated.id == newId && migrated.sound == NotificationSounds.websiteUri(context))
        check(migrated.shouldVibrate() && !migrated.canShowBadge())
        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(context, NotificationSounds.websiteUri(context))
            check((retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0) > 0)
        } finally { retriever.release() }
        val active = NotificationSounds.channel(context)
        return "PASS: shared website sound decodes; default channel migration; blocked, quiet, silent and custom choices preserved; active channel=${active.id}, website_sound=${active.sound == NotificationSounds.websiteUri(context)}.\n"
    } finally { ids.forEach { manager.deleteNotificationChannel(it) } }
}
