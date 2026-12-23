package com.socialnet.mobile

import android.annotation.SuppressLint
import android.app.*
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

private const val ACTIVE_CALL = 43021
private const val INCOMING_CALL = 43022
private const val CALL_CHANNEL = "socialnet-live-call"
private const val RING_CHANNEL = "socialnet-incoming-call"

private fun callNotification(context: Context, ringing: Boolean, video: Boolean): NotificationCompat.Builder {
    val channel = if (ringing) RING_CHANNEL else CALL_CHANNEL
    val manager = context.getSystemService(NotificationManager::class.java)!!
    manager.createNotificationChannel(NotificationChannel(channel,
        if (ringing) "Входящие звонки" else "Текущий звонок",
        if (ringing) NotificationManager.IMPORTANCE_HIGH else NotificationManager.IMPORTANCE_LOW))
    val intent = Intent(context, MainActivity::class.java)
        .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    val open = PendingIntent.getActivity(context, ACTIVE_CALL, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    return NotificationCompat.Builder(context, channel)
        .setSmallIcon(android.R.drawable.sym_call_incoming)
        .setContentTitle(if (ringing) "Входящий звонок" else if (video) "Видеозвонок" else "Аудиозвонок")
        .setContentText(if (ringing) "Нажмите, чтобы ответить или отклонить" else "Вернуться к звонку")
        .setCategory(NotificationCompat.CATEGORY_CALL)
        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
        .setOngoing(true).setOnlyAlertOnce(true).setContentIntent(open)
}

@SuppressLint("MissingPermission")
internal fun incomingNotification(context: Context, show: Boolean) {
    val manager = NotificationManagerCompat.from(context)
    if (!show) manager.cancel(INCOMING_CALL)
    else if (manager.areNotificationsEnabled()) runCatching {
        manager.notify(INCOMING_CALL, callNotification(context, true, false).setTimeoutAfter(60_000).build())
    }
}

// A service is started only after the person explicitly places or accepts a call.
// It never restarts capture after process death. A stale notification cannot end a new call.
class CallMediaService : Service() {
    companion object {
        private var active: String? = null
        private var running: CallMediaService? = null
        fun projection(id: String, enabled: Boolean): Boolean {
            val service = running ?: return false
            if (active != id || service.started != id || !service.videoCall) return false
            return runCatching { service.publish(id, enabled) }.isSuccess
        }
        private var hangUp: (() -> Unit)? = null
        fun start(context: Context, id: String, video: Boolean, onEnd: () -> Unit) {
            check(active == null) { "Завершите текущий звонок" }
            context.startForegroundService(Intent(context, CallMediaService::class.java)
                .putExtra("call", id).putExtra("video", video))
            active = id
            hangUp = onEnd
        }
        fun stop(context: Context, id: String) {
            if (active != id) return
            active = null
            hangUp = null
            context.stopService(Intent(context, CallMediaService::class.java))
        }
    }

    private var started: String? = null
    private var videoCall = false
    override fun onBind(intent: Intent?) = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val key = intent?.getStringExtra("call")
        if (key == null || active != key) {
            if (active == null) stopSelf(startId)
            return START_NOT_STICKY
        }
        if (intent.action == "hang-up") {
            hangUp?.invoke()
            return START_NOT_STICKY
        }
        started = key
        videoCall = intent.getBooleanExtra("video", false)
        try {
            publish(key, false)
            running = this
        } catch (_: RuntimeException) {
            hangUp?.invoke()
            stopSelf(startId)
        }
        return START_NOT_STICKY
    }

    private fun publish(key: String, sharing: Boolean) {
        val video = videoCall
        val end = PendingIntent.getService(this, key.hashCode(),
            Intent(this, CallMediaService::class.java).setAction("hang-up").putExtra("call", key),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_ONE_SHOT)
        val note = callNotification(this, false, video)
            .apply { if (sharing) setContentTitle("Идёт показ экрана") }
            .addAction(android.R.drawable.sym_call_missed, "Завершить", end).build()
        if (Build.VERSION.SDK_INT >= 29) {
            var types = if (sharing) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION else 0
            if (Build.VERSION.SDK_INT >= 30) {
                types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                if (video) types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
            }
            startForeground(ACTIVE_CALL, note, types)
        } else startForeground(ACTIVE_CALL, note)
    }

    override fun onDestroy() {
        if (running === this) running = null
        if (started != null && active == started) hangUp?.invoke()
        super.onDestroy()
    }
}
