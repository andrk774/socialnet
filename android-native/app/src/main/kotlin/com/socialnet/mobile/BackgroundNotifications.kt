package com.socialnet.mobile

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.*
import kotlinx.coroutines.CancellationException
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.concurrent.TimeUnit

/** Periodic authenticated polling; deliberately independent of Firebase/GMS. */
object BackgroundNotifications {
    private const val WORK = "socialnet-notifications"
    const val CHANNEL = "socialnet-background"
    fun preferences(c: Context) = c.getSharedPreferences(WORK, Context.MODE_PRIVATE)
    fun enabled(c: Context) = preferences(c).getBoolean("enabled", false)
    fun setEnabled(c: Context, enabled: Boolean) {
        preferences(c).edit().putBoolean("enabled", enabled).apply()
        preferences(c).edit().putString("generation", java.util.UUID.randomUUID().toString()).apply()
        val manager = WorkManager.getInstance(c)
        if (!enabled) {
            ConversationNotifications.clear(c)
            manager.cancelUniqueWork(WORK)
            NotificationManagerCompat.from(c).cancel(WORK, 1)
            return
        }
        manager.enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<BackgroundNotificationWorker>(15, TimeUnit.MINUTES)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build())
    }
    fun clear(c: Context) {
        setEnabled(c, false)
        preferences(c).edit().clear().apply()
    }
    fun notify(c: Context) {
        val manager = c.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(CHANNEL, "Обновления socialnet", NotificationManager.IMPORTANCE_DEFAULT))
        val intent = PendingIntent.getActivity(c, 1, Intent(c, MainActivity::class.java).setAction(MainActivity.OPEN_NOTIFICATIONS), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        manager.notify(WORK, 1, NotificationCompat.Builder(c, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("socialnet")
            .setContentText("Есть новые уведомления. Откройте приложение.")
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setContentIntent(intent)
            .setAutoCancel(true).build())
    }
}

class BackgroundNotificationWorker(c: Context, p: WorkerParameters) : CoroutineWorker(c, p) {
    override suspend fun doWork(): Result {
        val c = applicationContext
        if (!BackgroundNotifications.enabled(c) || !NotificationManagerCompat.from(c).areNotificationsEnabled()) return Result.success()
        val generation = BackgroundNotifications.preferences(c).getString("generation", null)
        // Share the same API instance/refresh mutex with the foreground and outbox.
        val api = MobileSync.get(c).api
        if (!api.hasSession()) return Result.success()
        return try {
            val account = api.request("/users/me").getLong("id")
            val settings = api.request("/users/me/notification-settings").getJSONObject("settings")
            if (!settings.optBoolean("push_enabled", true)) return Result.success()
            if (!settings.isNull("quiet_start") && !settings.isNull("quiet_end")) {
                val now = ZonedDateTime.now(runCatching { ZoneId.of(settings.optString("timezone", "UTC")) }.getOrDefault(ZoneId.of("UTC")))
                val minute = now.hour * 60 + now.minute
                val start = settings.getInt("quiet_start"); val end = settings.getInt("quiet_end")
                if (quietMinute(minute, start, end)) return Result.success()
            }
            val rows = api.request("/notifications?limit=50").objectItems()
            val prefs = BackgroundNotifications.preferences(c)
            val key = "last-${BuildConfig.SERVER_URL.hashCode()}-$account"
            val last = if (prefs.contains(key)) prefs.getLong(key, 0) else null
            val muted = settings.optJSONArray("muted_types")
            val types = (0 until (muted?.length() ?: 0)).map { muted!!.getString(it) }.toSet()
            val update = notificationDecision(rows.map { NotificationItem(it.getLong("id"), it.optBoolean("read"), it.optString("type")) }, last, types)
            // A logout/account switch while HTTP was in flight must not publish anything.
            if (!api.hasSession() || api.request("/users/me").getLong("id") != account ||
                !BackgroundNotifications.enabled(c) || prefs.getString("generation", null) != generation) return Result.success()
            ConversationNotifications.refresh(c, account, true) {
                BackgroundNotifications.enabled(c) && prefs.getString("generation", null) == generation
            }
            if (update.alert && BackgroundNotifications.enabled(c) && prefs.getString("generation", null) == generation) BackgroundNotifications.notify(c)
            check(prefs.edit().putLong(key, update.newest).commit())
            Result.success()
        } catch (e: CancellationException) { throw e }
          catch (e: ApiFailure) { if (e.status == 401 || e.status == 403) Result.success() else Result.retry() }
          catch (e: Exception) { Result.retry() }
    }
}

@Composable fun BackgroundNotificationSetting() {
    val c = LocalContext.current
    var enabled by remember { mutableStateOf(BackgroundNotifications.enabled(c)) }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        BackgroundNotifications.setEnabled(c, granted); enabled = granted
    }
    ListItem(headlineContent = { Text("Фоновые уведомления без Google") },
        supportingContent = { Text("Проверка примерно раз в 15 минут; в режиме сна возможна задержка. Первое подключение запоминает текущие уведомления.") },
        trailingContent = { Switch(enabled, { value ->
            if (value && android.os.Build.VERSION.SDK_INT >= 33) permission.launch(Manifest.permission.POST_NOTIFICATIONS)
            else { BackgroundNotifications.setEnabled(c, value); enabled = value }
        }) })
}
