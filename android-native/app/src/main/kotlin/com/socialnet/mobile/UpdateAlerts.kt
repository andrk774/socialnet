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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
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
    val prompt = MutableStateFlow<AppRelease?>(null)

    @Volatile var foreground = false

    @Synchronized fun later(c: Context, release: AppRelease) {
        if (release.mandatory || !prompt.compareAndSet(release, null)) return
        prefs(c).edit().putLong("later", release.code).putLong("since", System.currentTimeMillis()).apply()
        displayed(c, release.code)
        c.getSystemService(NotificationManager::class.java).cancel(WORK, ID)
    }

    @Synchronized fun setEnabled(c: Context, enabled: Boolean) {
        prefs(c).edit().putBoolean("enabled", enabled).apply()
        if (enabled) schedule(c) else {
            WorkManager.getInstance(c).apply {
                cancelUniqueWork(START)
                cancelUniqueWork(WORK)
            }
            c.getSystemService(NotificationManager::class.java).cancel(WORK, ID)
            prompt.value = null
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
            prompt.value = null
            manager.cancel(WORK, ID)
            return
        }
        val deferred = prefs(c).getLong("later", -1L) == release.code &&
            System.currentTimeMillis() - prefs(c).getLong("since", 0L) in 0L until 86_400_000L
        prompt.value = release.takeUnless { deferred && !it.mandatory }
        if (foreground || prompt.value == null) return
        if (!UpdatePolicy.shouldNotify(release.code, BuildConfig.VERSION_CODE.toLong(), prefs(c).getLong(lastCode, 0))) return
        manager.createNotificationChannel(NotificationChannel(WORK, c.getString(R.string.update_channel), NotificationManager.IMPORTANCE_DEFAULT))
        if (!manager.areNotificationsEnabled() ||
            manager.getNotificationChannel(WORK)?.importance == NotificationManager.IMPORTANCE_NONE ||
            (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)) {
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
            displayed(c, release.code)
        } catch (_: SecurityException) {
            // The in-app prompt remains available without notification permission.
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

@Composable internal fun UpdatePrompt() {
    val state by LocalLifecycleOwner.current.lifecycle.currentStateFlow.collectAsState()
    if (state != Lifecycle.State.RESUMED) return
    DisposableEffect(Unit) {
        UpdateAlerts.foreground = true
        onDispose { UpdateAlerts.foreground = false }
    }
    val pending by UpdateAlerts.prompt.collectAsState()
    val c = LocalContext.current
    val app = c.applicationContext as android.app.Application
    val model: AppUpdateModel = viewModel(key="foreground-update") { AppUpdateModel(app,autoCheck=false) }
    val active = model.release
    // A newly required release must take precedence over an older voluntary download.
    val newer = pending?.takeIf { it.mandatory && active!=null &&
        (it.code>active.code || (it.code==active.code && !active.mandatory)) }
    if(active!=null && newer==null) {
        UpdateProgress(active.mandatory, model.busy, model.ready, model.progress, model.status, model.resumable,
            cancel=model::cancel,
            dismiss={ UpdateAlerts.later(c,active); model.dismissInline() },
            retry=model::download, install={ model.install(c) })
        return
    }
    val release = pending ?: return
    LaunchedEffect(release) {
        if(newer!=null && model.busy) model.cancel()
        UpdateAlerts.displayed(c,release.code)
    }
    VersionDialog(release.name, release.notes, release.mandatory, { UpdateAlerts.later(c, release) }) {
        model.beginInline(release)
    }
}

@Composable internal fun UpdateProgress(
    mandatory:Boolean, busy:Boolean, ready:Boolean, progress:Float?, status:String, resumable:Boolean,
    cancel:()->Unit, dismiss:()->Unit, retry:()->Unit, install:()->Unit
) {
    val preparing=busy && ready
    val panel:@Composable ()->Unit = {
        Surface(Modifier.widthIn(max=480.dp).fillMaxWidth(), shape=RoundedCornerShape(18.dp),
            color=MaterialTheme.colorScheme.surfaceContainerHigh,shadowElevation=8.dp) {
            Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp),
                horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(8.dp)) {
                if(preparing) {
                    CircularProgressIndicator()
                    Text("Подготовка к установке",style=MaterialTheme.typography.titleLarge,textAlign=TextAlign.Center)
                    Text("Подтвердите установку в окне Android. После обновления снова откройте SocialNet.",
                        textAlign=TextAlign.Center,color=MaterialTheme.colorScheme.onSurfaceVariant)
                } else {
                    Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
                        Text(when {
                            busy -> "Обновление скачивается"
                            ready -> "Обновление SocialNet загружено"
                            else -> status
                        },Modifier.weight(1f),style=MaterialTheme.typography.bodyLarge)
                        if(busy) TextButton(onClick=cancel){Text("Отменить")}
                        else if(ready) TextButton(onClick=install){Text("Установить")}
                        else TextButton(onClick=retry){Text(if(resumable)stringResource(R.string.update_resume) else "Повторить")}
                    }
                    if(busy){
                        if(progress==null) LinearProgressIndicator(Modifier.fillMaxWidth())
                        else Row(verticalAlignment=Alignment.CenterVertically) {
                            LinearProgressIndicator(progress={progress},modifier=Modifier.weight(1f))
                            Text("${(progress*100).toInt()} %",Modifier.padding(start=12.dp))
                        }
                    }
                    if(ready && status.isNotBlank() && status!="Обновление проверено и готово к установке")
                        Text(status,style=MaterialTheme.typography.bodyMedium)
                    if(!mandatory && !busy) TextButton(onClick=dismiss,modifier=Modifier.align(Alignment.End)){Text("Позже")}
                }
            }
        }
    }
    if(mandatory || preparing) {
        Dialog(onDismissRequest={}, properties=DialogProperties(dismissOnClickOutside=false,dismissOnBackPress=false)){
            panel()
        }
    } else {
        Box(Modifier.fillMaxSize().navigationBarsPadding().imePadding().padding(horizontal=10.dp)
            .padding(bottom=78.dp),contentAlignment=Alignment.BottomCenter){panel()}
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
