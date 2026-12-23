package com.socialnet.mobile

import android.app.Activity
import android.content.Context
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.CancellationSignal
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.annotation.RequiresApi
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp

/** Keep the unlock grant in memory only, for one uninterrupted foreground visit. */
internal object AppLock {
    private fun prefs(c: Context) = c.getSharedPreferences("app-lock", Context.MODE_PRIVATE)
    fun enabled(c: Context) = prefs(c).getBoolean("enabled", false)
    private var visible = 0
    var granted by mutableStateOf(false)
        private set

    fun start() { visible++ }
    fun stop() {
        visible--
        if (visible == 0) granted = false
    }

    fun allow() { if (visible > 0) granted = true }

    fun setEnabled(c: Activity, value: Boolean) {
        if (value) allow()
        prefs(c).edit().putBoolean("enabled", value).apply()
        secure(c)
        if (value) SocialWidget.reset(c)
    }

    fun secure(activity: Activity) {
        if (enabled(activity)) activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }

    @RequiresApi(30)
    private fun methods() = BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL

    fun supported(c: Context) = Build.VERSION.SDK_INT >= 30 &&
        c.getSystemService(BiometricManager::class.java)?.canAuthenticate(methods()) == BiometricManager.BIOMETRIC_SUCCESS

    @RequiresApi(30)
    fun authenticate(activity: Activity, signal: CancellationSignal, finish: (String?) -> Unit) {
        BiometricPrompt.Builder(activity).setTitle("Разблокировать SocialNet")
            .setSubtitle("Подтвердите личность в Android")
            .setAllowedAuthenticators(methods()).build()
            .authenticate(signal, activity.mainExecutor, object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    if (!signal.isCanceled && !activity.isDestroyed) finish(null)
                }
                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    if (!signal.isCanceled && !activity.isDestroyed) finish(errString.toString())
                }
            })
    }
}

abstract class ProtectedActivity : ComponentActivity() {
    override fun onStart() {
        AppLock.start()
        AppLock.secure(this)
        super.onStart()
    }

    override fun onStop() {
        AppLock.stop()
        super.onStop()
    }

    @Composable protected fun ProtectedContent(content: @Composable () -> Unit) {
        val state = rememberSaveableStateHolder()
        if (AppLock.granted || !AppLock.enabled(this)) {
            state.SaveableStateProvider("content", content)
            return
        }
        Surface(Modifier.fillMaxSize()) {
            Column(Modifier.safeDrawingPadding().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically)) {
                Icon(Icons.Outlined.Lock, null, Modifier.size(44.dp), tint = MaterialTheme.colorScheme.primary)
                Text("SocialNet заблокирован", style = MaterialTheme.typography.titleLarge)
                LockButton(this@ProtectedActivity, "Разблокировать") { AppLock.allow() }
            }
        }
    }
}

@Composable private fun LockButton(activity: Activity, title: String, success: () -> Unit) {
    var pending by remember { mutableStateOf<CancellationSignal?>(null) }
    var error by remember { mutableStateOf("") }
    DisposableEffect(Unit) { onDispose { pending?.cancel() } }
    Button(enabled = pending == null, onClick = {
        if (Build.VERSION.SDK_INT >= 30 && AppLock.supported(activity)) {
            val signal = CancellationSignal()
            pending = signal
            error = ""
            AppLock.authenticate(activity, signal) { failure ->
                pending = null
                if (failure == null) success() else error = failure
            }
        } else error = "Настройте блокировку экрана в Android и повторите попытку."
    }) { Text(title) }
    if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
}

@Composable internal fun DevicePrivacySettings() {
    val context = LocalContext.current
    val activity = androidx.activity.compose.LocalActivity.current ?: return
    var locked by remember { mutableStateOf(AppLock.enabled(context)) }
    val prefs = context.getSharedPreferences("widgets", Context.MODE_PRIVATE)
    var counts by remember { mutableStateOf(prefs.getBoolean("counts", false)) }
    Text("Защита приложения", style = MaterialTheme.typography.titleLarge, modifier = Modifier.padding(top = 16.dp))
    if (Build.VERSION.SDK_INT >= 30) {
        Text("После сворачивания потребуется отпечаток пальца, другая надёжная биометрия или код устройства. Снимки экрана будут отключены. Настройки уведомлений действуют отдельно.",
            color = MaterialTheme.colorScheme.onSurfaceVariant)
        LockButton(activity, if (locked) "Отключить блокировку" else "Включить блокировку") {
            locked = !locked
            AppLock.setEnabled(activity, locked)
        }
    } else Text("Блокировка приложения доступна с Android 11.")
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text("Счётчики на виджетах", style = MaterialTheme.typography.titleMedium)
            Text(if (locked) "Скрыты при блокировке приложения" else
                "Число друзей и непрочитанных сообщений и уведомлений из загруженных списков. Обновляются при просмотре разделов.",
                color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
        }
        Switch(checked = counts && !locked, enabled = !locked, onCheckedChange = {
            counts = it
            prefs.edit().putBoolean("counts", it).apply()
            if (!it) SocialWidget.reset(context)
        })
    }
}
