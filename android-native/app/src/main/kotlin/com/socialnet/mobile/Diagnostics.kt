package com.socialnet.mobile

import android.app.Application
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.os.PowerManager
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.app.NotificationManagerCompat
import kotlinx.coroutines.*
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.time.Instant
import java.util.UUID

class SocialnetApplication : Application() {
    override fun onCreate() { super.onCreate(); Diagnostics.install(this) }
}

internal object Diagnostics {
    private const val RETENTION = 7 * 24 * 60 * 60 * 1000L
    private fun prefs(c: Context) = c.getSharedPreferences("diagnostics", Context.MODE_PRIVATE)
    private fun crashFile(c: Context) = File(c.noBackupFilesDir, "last-crash.enc")
    private val binding get() = (BuildConfig.APPLICATION_ID + ":diagnostics:v1").toByteArray()
    private fun cipher() = LocalStorageCipher("socialnet_diagnostics_v1")
    fun enabled(c: Context) = prefs(c).getBoolean("capture", false)
    fun enable(c: Context, value: Boolean) {
        prefs(c).edit().putBoolean("capture", value).commit()
        if (!value) { AutoDiagnostics.enable(c, false); clear(c) }
    }
    fun clear(c: Context) { crashFile(c).delete(); AutoDiagnostics.clear(c) }
    fun lastCrash(c: Context): String = runCatching {
        val file = crashFile(c)
        if (!file.isFile) return@runCatching ""
        if (System.currentTimeMillis() - file.lastModified() > RETENTION || file.length() > 16000) { clear(c); return@runCatching "" }
        String(cipher().decrypt(file.readBytes(), binding))
    }.getOrDefault("")
    fun install(c: Context) {
        // Local crash capture also requires consent. Remove legacy reports
        // created by the old implicit opt-in before starting any upload worker.
        if (!enabled(c)) {
            if (AutoDiagnostics.enabled(c)) AutoDiagnostics.enable(c, false)
            clear(c)
        } else lastCrash(c)
        AutoDiagnostics.install(c)
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            try {
                if (enabled(c)) {
                    AutoDiagnostics.capture(c,error)
                    val text = "Время сбоя: ${Instant.now()}\n" + DiagnosticText.crash(error)
                    crashFile(c).writeBytes(cipher().encrypt(text.toByteArray(), binding))
                }
            } catch (_: Throwable) { /* Reporting must never replace Android crash handling. */ }
            finally {
                if (previous != null) previous.uncaughtException(thread, error)
                else { android.os.Process.killProcess(android.os.Process.myPid()); kotlin.system.exitProcess(10) }
            }
        }
    }
    suspend fun report(c: Context, api: SocialnetApi): String = withContext(Dispatchers.IO) {
        val started = System.nanoTime()
        val server = try {
            val client = api.networkClient().newBuilder().callTimeout(java.time.Duration.ofSeconds(8)).build()
            client.newCall(Request.Builder().url(BuildConfig.SERVER_URL.trimEnd('/') + "/health").header("Cache-Control", "no-cache").build()).execute().use {
                "HTTP ${it.code}, ${(System.nanoTime()-started)/1000000} мс"
            }
        } catch (e: Exception) { "Нет ответа (${DiagnosticText.safe(e.javaClass.simpleName)})" }
        ensureActive()
        val network = runCatching {
            val manager = c.getSystemService(ConnectivityManager::class.java)
            val caps = manager.getNetworkCapabilities(manager.activeNetwork)
            when {
                caps == null -> "нет подключения"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN) -> "VPN"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "Wi-Fi"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "мобильная сеть"
                else -> "другая сеть"
            }
        }.getOrDefault("не определена")
        val power = c.getSystemService(PowerManager::class.java)
        buildString {
            appendLine("SocialNet · диагностика v1")
            appendLine("Отчёт: ${UUID.randomUUID()}")
            appendLine("Время: ${Instant.now()}")
            appendLine("Приложение: ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE}), ${if(BuildConfig.DEBUG) "debug" else "release"}")
            appendLine("Android: ${DiagnosticText.safe(Build.VERSION.RELEASE)}, API ${Build.VERSION.SDK_INT}")
            appendLine("Устройство: ${DiagnosticText.safe(Build.MANUFACTURER,40)} ${DiagnosticText.safe(Build.MODEL,60)}")
            appendLine("Сеть: $network; прокси приложения: ${if(api.connectionKey().isBlank()) "выключен" else "включён"}")
            appendLine("Сервер: $server")
            appendLine("Уведомления Android: ${NotificationManagerCompat.from(c).areNotificationsEnabled()}")
            appendLine("Google Play Services: ${FirebasePush.available(c)}; FCM включён: ${FirebasePush.enabled(c)}")
            appendLine("Энергосбережение: ${power.isPowerSaveMode}; без оптимизации батареи: ${power.isIgnoringBatteryOptimizations(c.packageName)}")
            appendLine("Сбор сбоев: ${enabled(c)}")
            val crash = lastCrash(c)
            appendLine(if(crash.isBlank()) "Сохранённых сбоев нет." else "Последний сбой Kotlin/Java:\n$crash")
        }.take(4200)
    }
}

@Composable fun DiagnosticsScreen(api: SocialnetApi, onBack: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var capture by remember { mutableStateOf(Diagnostics.enabled(context)) }
    var automatic by remember { mutableStateOf(AutoDiagnostics.enabled(context)) }
    var report by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var consent by remember { mutableStateOf(false) }
    var attempted by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf("") }
    var ticket by remember { mutableStateOf<Long?>(null) }
    fun buildReport() { busy=true; consent=false; message=""; scope.launch {
        try { report=Diagnostics.report(context,api); attempted=false; ticket=null }
        catch(e:CancellationException){throw e}
        catch(_:Exception){message="Не удалось собрать отчёт. Попробуйте ещё раз."}
        finally {busy=false}
    } }
    BackHandler(onBack=onBack)
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),verticalArrangement=Arrangement.spacedBy(16.dp)) {
        Text("Диагностика",style=MaterialTheme.typography.headlineMedium)
    if (BuildConfig.DEBUG) PerformanceSummary()
        Text("Проверьте подключение и подготовьте отчёт для поддержки.",color=MaterialTheme.colorScheme.onSurfaceVariant)
        Card(Modifier.fillMaxWidth()) { Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)) {
            Row { Column(Modifier.weight(1f)) { Text("Сохранять сбои",style=MaterialTheme.typography.titleMedium); Text("Один зашифрованный отчёт Kotlin/Java на устройстве, до 7 дней.",style=MaterialTheme.typography.bodySmall) }
                Switch(capture,{capture=it;Diagnostics.enable(context,it);if(!it)automatic=false;report="";consent=false},enabled=!busy) }
            if (automatic) {
                var health by remember { mutableStateOf(AutoDiagnostics.healthEnabled(context)) }
                Row {
                    Column(Modifier.weight(1f)) {
                        Text("Стабильность обновлений", style = MaterialTheme.typography.titleMedium)
                        Text("Передавать версию и канал приложения при запуске и отправке отчёта о сбое. Данные привязаны к аккаунту.", style = MaterialTheme.typography.bodySmall)
                    }
                    Switch(health, { AutoDiagnostics.enableHealth(context, it); health = AutoDiagnostics.healthEnabled(context) }, enabled = capture && !busy)
                }
            }
            Row { Column(Modifier.weight(1f)){Text("Отправлять автоматически",style=MaterialTheme.typography.titleMedium);Text("Разрешить отправку сведений о сбое в поддержку от моего имени. Не чаще раза в сутки. При выходе из аккаунта разрешение сбрасывается.",style=MaterialTheme.typography.bodySmall)};Switch(automatic,{AutoDiagnostics.enable(context,it);automatic=AutoDiagnostics.enabled(context)},enabled=capture&&!busy) }
            Text("Сохраняются тип ошибки и точки в коде. Текст сообщений об ошибках, переписка, пароли, токены, адреса файлов и история действий не собираются.",style=MaterialTheme.typography.bodySmall)
            TextButton(onClick={Diagnostics.clear(context);report="";consent=false;message="Сохранённый сбой удалён."},enabled=!busy){Text("Удалить сохранённый сбой")}
        } }
        Button(onClick={buildReport()},enabled=!busy,modifier=Modifier.fillMaxWidth()){Text(if(busy) "Проверяем…" else "Проверить и собрать отчёт")}
        if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
        if(report.isNotBlank()) {
            Text("Содержимое отчёта",style=MaterialTheme.typography.titleMedium)
            Card(Modifier.fillMaxWidth()) { SelectionContainer { Text(report,Modifier.padding(16.dp),style=MaterialTheme.typography.bodySmall) } }
            Row { Checkbox(consent,{consent=it},enabled=!busy&&!attempted);Text("Отправить показанные сведения в поддержку SocialNet. Обращение будет связано с моим аккаунтом.",Modifier.padding(top=12.dp),style=MaterialTheme.typography.bodySmall) }
            Button(modifier=Modifier.fillMaxWidth(),enabled=consent&&!busy&&!attempted&&api.hasSession(),onClick={
                attempted=true;busy=true;scope.launch {
                    try {val response=api.request("/tickets",JSONObject().put("subject","Диагностика Android ${BuildConfig.VERSION_NAME}").put("message",report));ticket=response.getLong("id");message="Отчёт отправлен. Обращение №$ticket."}
                    catch(e:CancellationException){throw e}
                    catch(e:ApiFailure){message="Сервер не принял отчёт (HTTP ${e.status})."}
                    catch(_:Exception){message="Результат отправки неизвестен. Проверьте обращения перед повторной отправкой."}
                    finally{busy=false}
                }
            }){Text(if(ticket!=null) "Отправлено" else "Отправить в поддержку")}
            if(!api.hasSession())Text("Для отправки в поддержку войдите в аккаунт.",style=MaterialTheme.typography.bodySmall)
            OutlinedButton(onClick={context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,report),"Поделиться отчётом"))},enabled=!busy,modifier=Modifier.fillMaxWidth()){Text("Поделиться отчётом…")}
        }
        if(message.isNotBlank())Text(message)
        TextButton(onClick={openSection(context,"help")},enabled=!busy){Text("Открыть поддержку и обращения")}
    }
}
