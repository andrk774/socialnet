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
        val video = intent.getBooleanExtra("video", false)
        val end = PendingIntent.getService(this, key.hashCode(),
            Intent(this, CallMediaService::class.java).setAction("hang-up").putExtra("call", key),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_ONE_SHOT)
        val note = callNotification(this, false, video)
            .addAction(android.R.drawable.sym_call_missed, "Завершить", end).build()
        try {
            if (Build.VERSION.SDK_INT >= 30) {
                val camera = if (video) ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA else 0
                startForeground(ACTIVE_CALL, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE or camera)
            } else startForeground(ACTIVE_CALL, note)
        } catch (_: RuntimeException) {
            hangUp?.invoke()
            stopSelf(startId)
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        if (started != null && active == started) hangUp?.invoke()
        super.onDestroy()
    }
}
