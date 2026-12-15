package com.socialnet.mobile

import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext

/** Re-evaluate when the default connection changes, without polling or starting a network request. */
@Composable internal fun limitAutoplay(): Boolean {
    val context = LocalContext.current
    if (!context.storageOptions().getBoolean("save-data", false)) return false
    val manager = context.getSystemService(ConnectivityManager::class.java) ?: return true
    var limited by remember { mutableStateOf(true) }
    DisposableEffect(manager) {
        val listener = object : ConnectivityManager.NetworkCallback() {
            override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
                limited = caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ||
                    !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
            }
            override fun onLost(network: Network) { limited = true }
        }
        val subscribed = runCatching { manager.registerDefaultNetworkCallback(listener) }.isSuccess
        onDispose { if (subscribed) manager.unregisterNetworkCallback(listener) }
    }
    return limited
}
