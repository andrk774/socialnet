package com.socialnet.mobile

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.BatteryManager
import android.os.Build

internal data class VideoNetworkState(val connected: Boolean, val metered: Boolean, val roaming: Boolean,
    val battery: Int = 100, val charging: Boolean = false)

internal data class VideoDownloadPolicy(val mobile: Boolean = false, val roaming: Boolean = false, val mobileLimitMb: Int = 50) {
    fun waiting(state: VideoNetworkState, bytes: Long = 0, exception: Boolean = false): String? = when {
        !state.connected -> "Нет подключения к сети"
        state.battery in 0..14 && !state.charging -> "Ожидание заряда аккумулятора"
        exception -> null
        state.roaming && !roaming -> "Ожидание сети без роуминга"
        state.metered && !mobile -> "Ожидание Wi-Fi"
        state.metered && bytes > mobileLimitMb * 1024L * 1024 -> "Видео превышает лимит мобильной сети"
        else -> null
    }
    fun save(context: Context) {
        context.getSharedPreferences("video-downloads", Context.MODE_PRIVATE).edit()
            .putBoolean("mobile", mobile).putBoolean("roaming", roaming).putInt("limit", mobileLimitMb).apply()
    }
    companion object {
        fun load(context: Context): VideoDownloadPolicy {
            val p = context.getSharedPreferences("video-downloads", Context.MODE_PRIVATE)
            return VideoDownloadPolicy(p.getBoolean("mobile", false), p.getBoolean("roaming", false), p.getInt("limit", 50).coerceIn(5, 2000))
        }
    }
}

@Suppress("DEPRECATION")
internal fun videoNetworkState(context: Context): VideoNetworkState {
    val cm = context.getSystemService(ConnectivityManager::class.java)
    val caps = cm.getNetworkCapabilities(cm.activeNetwork)
    val battery = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
    val level = battery?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
    val scale = battery?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
    val charging = (battery?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0) != 0
    return VideoNetworkState(caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true,
        cm.isActiveNetworkMetered,
        if (Build.VERSION.SDK_INT >= 28) caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_ROAMING) == false
        else cm.activeNetworkInfo?.isRoaming == true,
        if (level >= 0 && scale > 0) level * 100 / scale else -1, charging)
}
