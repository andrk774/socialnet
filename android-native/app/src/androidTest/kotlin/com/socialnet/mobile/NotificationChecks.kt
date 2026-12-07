package com.socialnet.mobile

import android.app.NotificationManager
import android.content.Context
import androidx.core.app.NotificationManagerCompat
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeout

// Explicit opt-in instrumentation: sends one test push to this signed-in device only.
suspend fun verifyPushDelivery(context: Context): String = withTimeout(60000) {
    check(FirebasePush.enabled(context)) { "FCM disabled by user" }
    check(FirebasePush.available(context)) { "Google Play Services unavailable" }
    check(NotificationManagerCompat.from(context).areNotificationsEnabled()) { "Android notifications disabled" }
    val api = MobileSync.get(context).api
    check(api.hasSession()) { "Sign-in required" }
    check(FirebasePush.register(context)) { "Device registration failed" }
    val previous = FirebasePush.prefs(context).getLong("received_at", 0)
    FirebasePush.prefs(context).edit().putLong("test_until",System.currentTimeMillis()+60000).apply()
    val result = api.request("/push/fcm/test", FirebasePush.registration(context))
    check(result.optString("status") == "accepted") { "Server did not accept test" }
    while (FirebasePush.prefs(context).getLong("received_at", 0) <= previous) delay(500)
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    repeat(10) {
        if (manager.activeNotifications.any { it.tag == "socialnet-notifications" && it.id == 1 }) {
            return@withTimeout "PASS: authenticated own-device test accepted; new FCM data received; Android notification posted. No credentials logged.\n"
        }
        delay(200)
    }
    error("FCM received but notification not found")
}
