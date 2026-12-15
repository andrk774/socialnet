package com.socialnet.mobile

import android.Manifest
import android.content.Context
import android.util.Log
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import androidx.core.app.NotificationManagerCompat
import androidx.work.*
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.tasks.Tasks
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.TimeUnit

object FirebasePush {
    private const val WORK = "socialnet-fcm-register"
    private val mutex = Mutex()
    fun prefs(c: Context) = c.getSharedPreferences("socialnet-fcm", Context.MODE_PRIVATE)
    fun available(c: Context) = FirebaseApp.getApps(c).any { it.name == FirebaseApp.DEFAULT_APP_NAME } &&
        GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(c) == ConnectionResult.SUCCESS
    fun enabled(c: Context) = prefs(c).getBoolean("enabled", false)
    fun status(c: Context) = prefs(c).getString("status", "FCM выключен") ?: ""
    fun status(c: Context, value: String) { prefs(c).edit().putString("status", value).apply() }
    fun schedule(c: Context) {
        if (!enabled(c) || !available(c)) return
        WorkManager.getInstance(c).enqueueUniqueWork(WORK, ExistingWorkPolicy.KEEP,
            OneTimeWorkRequestBuilder<FCMRegistrationWorker>().setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build())
    }
    suspend fun setEnabled(c: Context, value: Boolean) = withContext(Dispatchers.IO) { mutex.withLock {
        val p = prefs(c)
        p.edit().putBoolean("opt_in", value).apply()
        if (value) {
            check(available(c)) { "Firebase или Google Play Services недоступны. Используйте фоновые уведомления." }
            if (!enabled(c)) p.edit().putBoolean("enabled", true).putString("binding", UUID.randomUUID().toString()).apply()
            FirebaseMessaging.getInstance().isAutoInitEnabled = true
            status(c, "Получение токена и регистрация…")
            schedule(c)
        } else {
            // Invalidate locally before network operations so in-flight pushes are ignored.
            val request = registration(c)
            p.edit().putBoolean("enabled", false).remove("binding").remove("user").remove("token").apply()
            ConversationNotifications.clear(c)
            incomingNotification(c, false)
            WorkManager.getInstance(c).cancelUniqueWork(WORK)
            if (available(c)) {
                FirebaseMessaging.getInstance().isAutoInitEnabled = false
                try { Tasks.await(FirebaseMessaging.getInstance().deleteToken(), 25, TimeUnit.SECONDS) }
                catch (_: Exception) { /* Local binding already invalidated, including while offline. */ }
            }
            NotificationManagerCompat.from(c).cancel("socialnet-notifications", 1)
            status(c, "FCM выключен")
            try { if (request.optString("token").isNotEmpty() && MobileSync.get(c).api.hasSession()) MobileSync.get(c).api.request("/push/fcm/remove", request) }
            catch (e: CancellationException) { throw e } catch (_: Exception) { /* Token invalidated locally even offline. */ }
        }
    } }
    suspend fun disconnect(c: Context) {
        val optedIn = prefs(c).getBoolean("opt_in", enabled(c))
        setEnabled(c, false)
        // Logout revokes this account's token, but preserves the user's device preference.
        prefs(c).edit().putBoolean("opt_in", optedIn).apply()
    }
    fun registration(c: Context): JSONObject = JSONObject().put("token", prefs(c).getString("token", "")).put("binding", prefs(c).getString("binding", ""))
    suspend fun register(c: Context): Boolean = withContext(Dispatchers.IO) { mutex.withLock {
        if (!enabled(c) || !available(c)) return@withLock true
        val api = MobileSync.get(c).api
        if (!api.hasSession()) { status(c, "Для регистрации FCM войдите в аккаунт"); return@withLock true }
        try {
            val token = Tasks.await(FirebaseMessaging.getInstance().token, 25, TimeUnit.SECONDS)
            val binding = prefs(c).getString("binding", null) ?: return@withLock true
            val result = api.request("/push/fcm/devices", JSONObject().put("token", token).put("binding", binding))
            prefs(c).edit().putString("token", token).putString("user", result.getLong("user_id").toString()).apply()
            status(c, if (result.optBoolean("sender_configured")) "FCM зарегистрирован. Можно отправить тест." else "Устройство зарегистрировано; серверный ключ Firebase ещё не подключён.")
            true
        } catch (e: CancellationException) { throw e }
          catch (e: Exception) { status(c, "Регистрация FCM не завершена; будет повторена."); false }
    } }
    fun received(c: Context, data: Map<String, String>) {
        val p = prefs(c)
        if (data["kind"] == "socialnet_call") {
            CallPushWorker.enqueue(c, data)
            return
        }
        if (!matchesPushBinding(enabled(c), MobileSync.get(c).api.hasSession(), p.getString("binding", null), p.getString("user", null), data)) return
        val now = System.currentTimeMillis()
        p.edit().putLong("received_at", now).apply()
        if (NotificationSetup.allowed(c)) {
            // The explicit own-device delivery check must still render a card even
            // when the account has no unread content to fetch.
            if (p.getLong("test_until", 0) >= now) {
                p.edit().remove("test_until").apply()
                BackgroundNotifications.notify(c)
            }
            WorkManager.getInstance(c).enqueueUniqueWork("socialnet-conversation-push", ExistingWorkPolicy.APPEND_OR_REPLACE,
                OneTimeWorkRequestBuilder<ConversationPushWorker>().setInputData(workDataOf("binding" to data["binding"], "owner" to data["user_id"]?.toLongOrNull()))
                    .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build())
            status(c, "Push получен телефоном: " + java.text.DateFormat.getDateTimeInstance().format(java.util.Date(now)))
            Log.i("SocialnetFCM", "Data message received; authenticated notification refresh scheduled")
        } else { status(c, "Push получен, но показ уведомлений запрещён в Android"); Log.i("SocialnetFCM", "Data message received; notifications disabled") }
    }
}

class FCMRegistrationWorker(c: Context, p: WorkerParameters) : CoroutineWorker(c, p) {
    override suspend fun doWork(): Result = if (FirebasePush.register(applicationContext)) Result.success() else Result.retry()
}
class SocialnetMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) { FirebasePush.schedule(this) }
    override fun onMessageReceived(message: RemoteMessage) { FirebasePush.received(this, message.data) }
}

@Composable fun FirebasePushSetting() {
    val c = LocalContext.current
    val scope = rememberCoroutineScope()
    var enabled by remember { mutableStateOf(FirebasePush.enabled(c)) }
    var status by remember { mutableStateOf(FirebasePush.status(c)) }
    var busy by remember { mutableStateOf(false) }
    val available = remember { FirebasePush.available(c) }
    fun change(value: Boolean) { scope.launch { busy = true; try { FirebasePush.setEnabled(c, value); enabled = FirebasePush.enabled(c) } catch (e: CancellationException) { throw e } catch (e: Exception) { FirebasePush.status(c, e.message ?: "Ошибка FCM") } finally { busy = false } } }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { if (it) change(true) else FirebasePush.status(c, "Разрешите уведомления в настройках Android") }
    LaunchedEffect(Unit) { while (true) { status = FirebasePush.status(c); delay(1500) } }
    ListItem(headlineContent = { Text("Мгновенные уведомления") }, supportingContent = { Text(if (available) status else "Firebase или Google Play Services недоступны. Доступны фоновые уведомления.") },
        trailingContent = { Switch(enabled, { if (it && android.os.Build.VERSION.SDK_INT >= 33) permission.launch(Manifest.permission.POST_NOTIFICATIONS) else change(it) }, enabled = available && !busy) })
    if (enabled) TextButton(enabled = !busy, onClick = { scope.launch {
        busy = true
        try {
            check(NotificationSetup.allowed(c)) { "Разрешите уведомления в настройках Android" }
            check(FirebasePush.register(c)) { "Устройство ещё не зарегистрировано. Проверьте подключение." }
            val previous = FirebasePush.prefs(c).getLong("received_at", 0)
            FirebasePush.prefs(c).edit().putLong("test_until",System.currentTimeMillis()+60000).apply()
            FirebasePush.status(c, "Отправляем тестовое уведомление…")
            MobileSync.get(c).api.request("/push/fcm/test", FirebasePush.registration(c))
            if (FirebasePush.prefs(c).getLong("received_at", 0) <= previous)
                FirebasePush.status(c, "Firebase принял тест. Ожидаем получение на этом устройстве…")
        }
        catch (e: CancellationException) { throw e }
        catch (e: Exception) { FirebasePush.status(c, e.message ?: "Тест не отправлен") }
        finally { busy = false }
    } }) { Text("Отправить тестовый push") }
}
