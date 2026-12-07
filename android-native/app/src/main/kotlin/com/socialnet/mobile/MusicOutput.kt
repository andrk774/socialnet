package com.socialnet.mobile

import android.content.Context
import android.content.Intent
import android.media.MediaRouter2
import android.os.Build
import android.provider.Settings
import android.widget.Toast

/** Let Android route the existing media session, including Bluetooth and phone audio. */
internal fun showMusicOutputPicker(context: Context) {
    if (Build.VERSION.SDK_INT >= 34 && runCatching {
        MediaRouter2.getInstance(context).showSystemOutputSwitcher()
    }.getOrDefault(false)) return
    // Older Android versions do not expose the system output dialog to apps.
    try {
        context.startActivity(Intent(Settings.ACTION_BLUETOOTH_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (_: android.content.ActivityNotFoundException) {
        Toast.makeText(context, "Откройте выбор аудиоустройства в настройках телефона", Toast.LENGTH_LONG).show()
    }
}
