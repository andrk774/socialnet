package com.socialnet.mobile

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.VolumeUp
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay

internal object NotificationSounds {
    const val CHANNEL = "socialnet-updates-sound-v1"
    val attributes: AudioAttributes get() = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_NOTIFICATION)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
    // Use a resource name: numeric resource IDs may change in a later APK.
    fun websiteUri(c: Context): Uri = Uri.parse("android.resource://${c.packageName}/raw/notification")

    fun channel(c: Context): NotificationChannel = ensureChannel(c, CHANNEL, BackgroundNotifications.CHANNEL)

    @Synchronized
    internal fun ensureChannel(c: Context, id: String, legacyId: String): NotificationChannel {
        val manager = c.getSystemService(NotificationManager::class.java)
        manager.getNotificationChannel(id)?.let { return it }
        val previous = manager.getNotificationChannel(legacyId)
        // Android owns user choices. Never replace a disabled/silent/customized channel.
        if (previous != null && (previous.importance != NotificationManager.IMPORTANCE_DEFAULT ||
                previous.sound != Settings.System.DEFAULT_NOTIFICATION_URI ||
                (Build.VERSION.SDK_INT >= 29 && previous.hasUserSetImportance()) ||
                (Build.VERSION.SDK_INT >= 30 && previous.hasUserSetSound()))) return previous
        val channel = NotificationChannel(id, "Обновления SocialNet", NotificationManager.IMPORTANCE_DEFAULT).apply {
            description = "Сообщения и события SocialNet"
            setSound(websiteUri(c), attributes)
            if (previous != null) {
                setShowBadge(previous.canShowBadge())
                enableLights(previous.shouldShowLights())
                lightColor = previous.lightColor
                previous.vibrationPattern?.let { vibrationPattern = it }
                enableVibration(previous.shouldVibrate())
                lockscreenVisibility = previous.lockscreenVisibility
                group = previous.group
            }
        }
        manager.createNotificationChannel(channel)
        return manager.getNotificationChannel(id)
    }

    fun openSettings(c: Context) {
        c.startActivity(Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, c.packageName)
            .putExtra(Settings.EXTRA_CHANNEL_ID, channel(c).id))
    }

    fun title(c: Context): String {
        val channel = channel(c)
        if (channel.importance == NotificationManager.IMPORTANCE_NONE) return "Уведомления запрещены в Android"
        if (channel.importance < NotificationManager.IMPORTANCE_DEFAULT || channel.sound == null) return "Без звука"
        if (channel.sound == websiteUri(c)) return "SocialNet · как на сайте"
        if (channel.sound == Settings.System.DEFAULT_NOTIFICATION_URI) return "Системный звук"
        return runCatching { RingtoneManager.getRingtone(c, channel.sound)?.getTitle(c) }.getOrNull()
            ?.takeIf { it.isNotBlank() } ?: "Выбран в Android"
    }
}

@Composable
internal fun NotificationSoundSetting() {
    val context = LocalContext.current
    var title by remember { mutableStateOf(NotificationSounds.title(context)) }
    var player by remember { mutableStateOf<MediaPlayer?>(null) }
    var previewError by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { while (true) { title = NotificationSounds.title(context); delay(1500) } }
    DisposableEffect(Unit) { onDispose { player?.release() } }
    OutlinedCard(Modifier.fillMaxWidth()) {
        ListItem(
            leadingContent = { Icon(Icons.Outlined.VolumeUp, contentDescription = null) },
            headlineContent = { Text("Звук уведомлений") },
            supportingContent = { Text(title) },
        )
        Row(Modifier.padding(start = 8.dp, end = 8.dp, bottom = 8.dp)) {
            TextButton(onClick = {
                player?.release(); player = null; previewError = false
                // Explicit preview only; notification delivery is always controlled by Android.
                val uri = NotificationSounds.channel(context).sound ?: NotificationSounds.websiteUri(context)
                val preview = MediaPlayer()
                player = preview
                try {
                    preview.setAudioAttributes(NotificationSounds.attributes)
                    preview.setDataSource(context, uri)
                    preview.setOnCompletionListener { it.release(); if (player === it) player = null }
                    preview.setOnErrorListener { p, _, _ -> p.release(); if (player === p) player = null; previewError = true; true }
                    preview.setOnPreparedListener { it.start() }
                    preview.prepareAsync()
                } catch (_: Exception) { preview.release(); player = null; previewError = true }
            }) { Text("Прослушать") }
            TextButton(onClick = { NotificationSounds.openSettings(context) }) { Text("Настроить звук") }
        }
        if (previewError) Text("Не удалось воспроизвести звук", Modifier.padding(16.dp), color = MaterialTheme.colorScheme.error)
    }
}
