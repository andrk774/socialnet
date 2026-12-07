package com.socialnet.mobile

import android.Manifest
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import androidx.core.app.NotificationManagerCompat
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

object NotificationSetup {
    fun allowed(c: Context): Boolean {
        if (!NotificationManagerCompat.from(c).areNotificationsEnabled()) return false
        val channel = c.getSystemService(NotificationManager::class.java).getNotificationChannel(BackgroundNotifications.CHANNEL)
        return channel == null || channel.importance != NotificationManager.IMPORTANCE_NONE
    }
    fun openSettings(c: Context) {
        val channel = c.getSystemService(NotificationManager::class.java).getNotificationChannel(BackgroundNotifications.CHANNEL)
        val intent = if (channel?.importance == NotificationManager.IMPORTANCE_NONE)
            Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_CHANNEL_ID, BackgroundNotifications.CHANNEL)
        else Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
        c.startActivity(intent.putExtra(Settings.EXTRA_APP_PACKAGE, c.packageName))
    }
}

/** Ask once after sign-in; an explicit refusal is never overridden on app restart. */
@Composable fun NotificationOnboarding() {
    val c = LocalContext.current
    val scope = rememberCoroutineScope()
    val preferences = FirebasePush.prefs(c)
    val available = remember { FirebasePush.available(c) }
    var show by remember { mutableStateOf(!preferences.contains("opt_in") && !preferences.contains("enabled") && !BackgroundNotifications.enabled(c)) }
    fun enable() {
        scope.launch {
            try {
                if (available) FirebasePush.setEnabled(c, true)
                else { preferences.edit().putBoolean("opt_in", true).apply(); BackgroundNotifications.setEnabled(c, true) }
            } catch (e: CancellationException) { throw e }
              catch (_: Exception) { FirebasePush.status(c, "Не удалось включить уведомления. Откройте настройки уведомлений.") }
        }
    }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) enable() else preferences.edit().putBoolean("opt_in", false).apply()
    }
    LaunchedEffect(Unit) {
        val optedIn = preferences.getBoolean("opt_in", FirebasePush.enabled(c))
        if (optedIn && NotificationSetup.allowed(c)) {
            // Also runs for an existing cached session, where activate() is not called.
            if (available) { if (!FirebasePush.enabled(c)) enable() else FirebasePush.schedule(c) }
            else BackgroundNotifications.setEnabled(c, true)
        }
    }
    fun dismiss() { preferences.edit().putBoolean("opt_in", false).apply(); show = false }
    if (show) AlertDialog(onDismissRequest = { dismiss() },
        title = { Text("Не пропускайте сообщения") },
        text = { Text(if (available) "Включите уведомления о новых сообщениях, друзьях и событиях, даже когда SocialNet свёрнут. Текст личной переписки скрыт на экране блокировки."
            else "На этом устройстве доступны фоновые проверки новых сообщений и событий. Android может доставлять их с задержкой. Включить уведомления?") },
        confirmButton = { TextButton(onClick = {
            show = false
            if (Build.VERSION.SDK_INT >= 33 && !NotificationManagerCompat.from(c).areNotificationsEnabled()) permission.launch(Manifest.permission.POST_NOTIFICATIONS)
            else enable()
        }) { Text("Включить уведомления") } },
        dismissButton = { TextButton(onClick = { dismiss() }) { Text("Позже") } })
}

@Composable fun NotificationDeliveryStatus(showConfigure: Boolean = true, onConfigure: () -> Unit) {
    val c = LocalContext.current
    var allowed by remember { mutableStateOf(NotificationSetup.allowed(c)) }
    var active by remember { mutableStateOf(FirebasePush.enabled(c) || BackgroundNotifications.enabled(c)) }
    var status by remember { mutableStateOf(FirebasePush.status(c)) }
    LaunchedEffect(Unit) { while (true) {
        allowed = NotificationSetup.allowed(c)
        active = FirebasePush.enabled(c) || BackgroundNotifications.enabled(c)
        status = FirebasePush.status(c)
        delay(1500)
    } }
    if (!allowed || !active) Card {
        ListItem(headlineContent = { Text(if (!allowed) "Показ уведомлений запрещён" else "Уведомления на устройстве выключены") },
            supportingContent = { Column {
                Text(if (!allowed) "Разрешите уведомления SocialNet и канал обновлений в настройках Android." else "Включите мгновенные уведомления в настройках SocialNet.")
                if (!allowed || showConfigure) TextButton(onClick = { if (!allowed) NotificationSetup.openSettings(c) else onConfigure() }) { Text("Настроить уведомления") }
            } })
    } else if (FirebasePush.enabled(c)) Text(status, style = MaterialTheme.typography.bodySmall)
}
