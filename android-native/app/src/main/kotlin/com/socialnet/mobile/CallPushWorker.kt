package com.socialnet.mobile

import android.content.Context
import android.os.Build
import androidx.work.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay

internal suspend fun callAlertsAllowed(api: SocialnetApi): Boolean {
    val settings = api.request("/users/me/notification-settings", allowOffline = false).getJSONObject("settings")
    if (!ConversationNotifications.settingsAllow(settings)) return false
    val muted = settings.optJSONArray("muted_types") ?: return true
    return (0 until muted.length()).none { muted.optString(it) in listOf("call", "message") }
}

// FCM never supplies a caller or an action. Refresh authenticated state even for a
// delayed event. A notification can only open the app, never start media capture.
class CallPushWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    companion object {
        fun enqueue(c: Context, data: Map<String, String>) {
            val prefs = FirebasePush.prefs(c)
            if (!matchesPushBinding(FirebasePush.enabled(c), MobileSync.get(c).api.hasSession(),
                    prefs.getString("binding", null), prefs.getString("user", null), data, "socialnet_call")) return
            val request = OneTimeWorkRequestBuilder<CallPushWorker>()
                .setInputData(workDataOf("binding" to data["binding"], "owner" to data["user_id"], "queued" to android.os.SystemClock.elapsedRealtime()))
            if (Build.VERSION.SDK_INT >= 31) request.setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
            WorkManager.getInstance(c).enqueueUniqueWork("socialnet-incoming-call", ExistingWorkPolicy.REPLACE, request.build())
        }
    }

    override suspend fun doWork(): Result {
        val c = applicationContext
        val owner = inputData.getString("owner")?.toLongOrNull() ?: return Result.success()
        val binding = inputData.getString("binding") ?: return Result.success()
        val api = MobileSync.get(c).api
        val prefs = FirebasePush.prefs(c)
        fun valid() = !isStopped && FirebasePush.enabled(c) && api.hasSession() &&
            prefs.getString("binding", null) == binding && prefs.getString("user", null) == owner.toString()
        val queued = inputData.getLong("queued", -1)
        fun timely() = callPushIsFresh(queued, android.os.SystemClock.elapsedRealtime())
        for (attempt in 0..1) {
          if (!valid() || !timely()) break
          try {
            val ringing = api.request("/calls", allowOffline = false).objectItems().any { it.callRecord().incoming(owner) }
            val notify = ringing && callAlertsAllowed(api)
            if (valid() && timely()) incomingNotification(c, notify)
            break
          } catch (e: CancellationException) {
            throw e
          } catch (_: java.io.IOException) {
            // One short retry for transient loss of connectivity, never a delayed re-ring.
            if (attempt == 0 && timely()) delay(1200)
          } catch (_: Exception) {
            break
          }
        }
        return Result.success()
    }
}

internal fun callPushIsFresh(queued: Long, now: Long) =
    queued >= 0 && now >= queued && now - queued < 45_000
