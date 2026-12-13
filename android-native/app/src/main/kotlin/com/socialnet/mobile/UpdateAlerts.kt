package com.socialnet.mobile

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.core.app.NotificationCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.work.*
import com.socialnet.mobile.theme.MangoTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import java.util.concurrent.TimeUnit

internal object UpdateAlerts {
    private const val WORK = "socialnet-app-updates"
    private const val START = "$WORK-start"
    private const val ID = 1
    private val lastCode = "notified-" + UpdatePolicy.channel(BuildConfig.DEBUG)
    private fun prefs(c: Context) = c.getSharedPreferences(WORK, Context.MODE_PRIVATE)
    fun enabled(c: Context) = prefs(c).getBoolean("enabled", true)
    val banner = MutableStateFlow<AppRelease?>(null)

    @Synchronized fun setEnabled(c: Context, enabled: Boolean) {
        prefs(c).edit().putBoolean("enabled", enabled).apply()
        if (enabled) schedule(c) else {
            WorkManager.getInstance(c).apply {
                cancelUniqueWork(START)
                cancelUniqueWork(WORK)
            }
            c.getSystemService(NotificationManager::class.java).cancel(WORK, ID)
            banner.value = null
        }
    }

    fun schedule(c: Context) {
        if (!enabled(c)) return
        val network = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        val manager = WorkManager.getInstance(c)
        manager.enqueueUniqueWork(START, ExistingWorkPolicy.KEEP,
            OneTimeWorkRequestBuilder<UpdateCheckWorker>().setConstraints(network).build())
        manager.enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<UpdateCheckWorker>(12, TimeUnit.HOURS)
                .setInitialDelay(12, TimeUnit.HOURS).setConstraints(network).build())
    }

    @Synchronized fun displayed(c: Context, code: Long) {
        val previous = prefs(c).getLong(lastCode, 0)
        if (code > previous) prefs(c).edit().putLong(lastCode, code).apply()
    }

    @Synchronized fun deliver(c: Context, release: AppRelease?) {
        val manager = c.getSystemService(NotificationManager::class.java)
        if (!enabled(c)) return
        if (release == null || release.code <= BuildConfig.VERSION_CODE) {
            banner.value = null
            manager.cancel(WORK, ID)
            return
        }
        if (!UpdatePolicy.shouldNotify(release.code, BuildConfig.VERSION_CODE.toLong(), prefs(c).getLong(lastCode, 0))) return
        manager.createNotificationChannel(NotificationChannel(WORK, c.getString(R.string.update_channel), NotificationManager.IMPORTANCE_DEFAULT))
        if (!manager.areNotificationsEnabled() ||
            manager.getNotificationChannel(WORK)?.importance == NotificationManager.IMPORTANCE_NONE ||
            (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)) {
            // The worker might run with no Activity. Count only a banner actually displayed.
            banner.value = release
            return
        }
        val intent = PendingIntent.getActivity(c, 0, Intent(c, UpdateActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notification = NotificationCompat.Builder(c, WORK)
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle(c.getString(R.string.update_available, release.name))
            .setContentText(c.getString(R.string.update_open))
            .setContentIntent(intent).setAutoCancel(true).build()
        try {
            manager.notify(WORK, ID, notification)
            banner.value = null
            displayed(c, release.code)
        } catch (_: SecurityException) {
            banner.value = release
        }
    }
}

class UpdateCheckWorker(c: Context, params: WorkerParameters) : CoroutineWorker(c, params) {
    override suspend fun doWork(): Result {
        val c = applicationContext
        if (!UpdateAlerts.enabled(c)) return Result.success()
        return try {
            val release = UpdateRepository(c).latest()
            if (!isStopped) UpdateAlerts.deliver(c, release)
            Result.success()
        } catch (e: CancellationException) {
            throw e
        } catch (_: java.io.IOException) {
            if (runAttemptCount < 2) Result.retry() else Result.success()
        } catch (_: Exception) {
            // No notification on invalid or incompatible releases. Manual checks show the error.
            Result.success()
        }
    }
}

@Composable internal fun UpdateBanner() {
    val state by LocalLifecycleOwner.current.lifecycle.currentStateFlow.collectAsState()
    if (state != Lifecycle.State.RESUMED) return
    val release = UpdateAlerts.banner.collectAsState().value ?: return
    val c = LocalContext.current
    DisposableEffect(release) {
        UpdateAlerts.displayed(c, release.code)
        onDispose { UpdateAlerts.banner.compareAndSet(release, null) }
    }
    Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        TextButton(modifier = Modifier.weight(1f), onClick = {
            UpdateAlerts.banner.value = null
            c.startActivity(Intent(c, UpdateActivity::class.java))
        }) { Text(stringResource(R.string.update_available, release.name)) }
        IconButton(onClick = { UpdateAlerts.banner.value = null }) {
            Icon(Icons.Outlined.Close, stringResource(R.string.update_dismiss))
        }
    }
}

@Composable internal fun UpdateAlertSetting() {
    val c = LocalContext.current
    var enabled by remember { mutableStateOf(UpdateAlerts.enabled(c)) }
    val state by LocalLifecycleOwner.current.lifecycle.currentStateFlow.collectAsState()
    var allowed by remember { mutableStateOf(false) }
    LaunchedEffect(state) {
        if (state == Lifecycle.State.RESUMED)
            allowed = c.getSystemService(NotificationManager::class.java).areNotificationsEnabled()
    }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        allowed = it
        if (it && enabled) UpdateAlerts.schedule(c)
    }
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(stringResource(R.string.update_alert_setting), Modifier.weight(1f))
        Switch(checked = enabled, onCheckedChange = { value ->
            enabled = value
            UpdateAlerts.setEnabled(c, value)
            if (value && Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                permission.launch(Manifest.permission.POST_NOTIFICATIONS)
        })
    }
    if (enabled && !allowed) {
        TextButton(onClick = {
            if (Build.VERSION.SDK_INT >= 33 && (c as? ComponentActivity)?.shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS) == true)
                permission.launch(Manifest.permission.POST_NOTIFICATIONS)
            else c.startActivity(Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, c.packageName))
        }) { Text(stringResource(R.string.update_notification_settings)) }
    }
}

class UpdateActivity : ComponentActivity() {
    @OptIn(ExperimentalMaterial3Api::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            MangoTheme {
                Scaffold(topBar = {
                    TopAppBar(title = { Text(stringResource(R.string.update_channel)) }, navigationIcon = {
                        IconButton(onClick = { finish() }) {
                            Icon(Icons.AutoMirrored.Outlined.ArrowBack, stringResource(R.string.update_back))
                        }
                    })
                }) { insets ->
                    Column(Modifier.padding(insets).fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
                        AppUpdates()
                    }
                }
            }
        }
    }
}
