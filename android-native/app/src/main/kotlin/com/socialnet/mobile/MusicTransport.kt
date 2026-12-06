package com.socialnet.mobile

import android.content.ComponentName
import android.content.Context
import androidx.core.content.ContextCompat
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture

/** One controller for both Compose player surfaces. The service owns playback. */
internal class MusicTransport(private val context: Context) {
    private var connection: ListenableFuture<MediaController>? = null
    private var controller: MediaController? = null

    fun connect() {
        if (connection != null) return
        val future = MediaController.Builder(context,
            SessionToken(context, ComponentName(context, MusicPlaybackService::class.java)))
            .setListener(object : MediaController.Listener {
                override fun onDisconnected(controller: MediaController) { disconnect() }
            }).buildAsync()
        connection = future
        future.addListener({
            if (connection === future) {
                controller = runCatching { future.get() }.getOrNull()
                if (controller == null) disconnect()
            }
        }, ContextCompat.getMainExecutor(context))
    }

    fun send(command: Int, action: (MediaController) -> Unit): Boolean {
        val active = controller ?: return false
        if (!active.isConnected || !active.isCommandAvailable(command)) return false
        action(active)
        return true
    }

    fun disconnect() {
        controller = null
        val previous = connection
        connection = null
        if (previous != null) MediaController.releaseFuture(previous)
    }
}
