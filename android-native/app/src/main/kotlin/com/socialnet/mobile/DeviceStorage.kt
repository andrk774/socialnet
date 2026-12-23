package com.socialnet.mobile

import android.content.Context
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.work.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.nio.file.Files
import java.nio.file.LinkOption
import java.util.concurrent.TimeUnit

internal data class CacheStats(val bytes: Long = 0, val removed: Long = 0, val errors: Int = 0) {
    operator fun plus(other: CacheStats) = CacheStats(bytes + other.bytes, removed + other.removed, errors + other.errors)
}

/** Only regular files in known cache locations. Never follow links or touch outgoing files, downloads or updates. */
internal fun inspectCache(directory: File, cutoff: Long? = null, include: (String) -> Boolean = { true }): CacheStats {
    if (!Files.isDirectory(directory.toPath(), LinkOption.NOFOLLOW_LINKS)) return CacheStats()
    var result = CacheStats()
    for (file in directory.listFiles() ?: return CacheStats(errors = 1)) {
        if (!Files.isRegularFile(file.toPath(), LinkOption.NOFOLLOW_LINKS) || !include(file.name)) continue
        val size = file.length()
        if (cutoff == null || file.lastModified() > cutoff) {
            result += CacheStats(bytes = size)
        } else if (file.delete()) {
            result += CacheStats(removed = size)
        } else if (file.exists()) {
            result += CacheStats(bytes = size, errors = 1)
        }
    }
    return result
}

internal fun sharedCache(root: File, cutoff: Long?) =
    inspectCache(File(root, "shared"), cutoff) + inspectCache(File(root, "story-effects"), cutoff)

private const val CLEANUP_WORK = "socialnet-temporary-cache"
internal fun Context.storageOptions() = getSharedPreferences("storage-options", Context.MODE_PRIVATE)
private fun Context.retentionDays() = storageOptions().getInt("days", 0).takeIf { it in listOf(7, 30) } ?: 0

private fun configureCleanup(context: Context, days: Int) {
    context.storageOptions().edit().putInt("days", days).apply()
    val manager = WorkManager.getInstance(context)
    if (days == 0) manager.cancelUniqueWork(CLEANUP_WORK)
    else manager.enqueueUniquePeriodicWork(CLEANUP_WORK, ExistingPeriodicWorkPolicy.KEEP,
        PeriodicWorkRequestBuilder<CacheCleanupWorker>(1, TimeUnit.DAYS).build())
}

class CacheCleanupWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val days = applicationContext.retentionDays()
        if (days > 0) {
            val cutoff = System.currentTimeMillis() - TimeUnit.DAYS.toMillis(days.toLong())
            MobileSync.get(applicationContext).api.screenCache.inspect(cutoff)
            sharedCache(applicationContext.cacheDir, cutoff)
        }
        Result.success()
    }
}

@Composable internal fun DeviceStorage() {
    val context = LocalContext.current
    val prefs = context.storageOptions()
    var saver by remember { mutableStateOf(prefs.getBoolean("save-data", false)) }
    var days by remember { mutableIntStateOf(context.retentionDays()) }
    var screens by remember { mutableStateOf<CacheStats?>(null) }
    var shared by remember { mutableStateOf<CacheStats?>(null) }
    var confirm by remember { mutableStateOf(false) }
    var cleaning by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf("") }
    fun format(bytes: Long) = android.text.format.Formatter.formatShortFileSize(context, bytes)
    LaunchedEffect(cleaning) {
        val cutoff = if (cleaning) System.currentTimeMillis() else null
        val (a, b) = withContext(Dispatchers.IO) {
            MobileSync.get(context).api.screenCache.inspect(cutoff) to sharedCache(context.cacheDir, cutoff)
        }
        screens = a
        shared = b
        if (cleaning) notice = "Освобождено ${format(a.removed + b.removed)}"
        if (a.errors + b.errors > 0) notice = "Некоторые файлы недоступны. Попробуйте ещё раз."
        cleaning = false
    }
    ConnectionSettingsCard("Мобильный интернет") {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Экономия трафика", style = MaterialTheme.typography.titleMedium)
                Text("В мобильной и других лимитных сетях видео в ленте и клипы загружаются по нажатию.",
                    style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Switch(saver, { saver = it; prefs.edit().putBoolean("save-data", it).apply() })
        }
    }
    ConnectionSettingsCard("Временные файлы") {
        Text("Кэш экранов · " + (screens?.let { format(it.bytes) } ?: "…"))
        Text("Открытые вложения и копии историй · " + (shared?.let { format(it.bytes) } ?: "…"))
        TextButton(onClick = { confirm = true }, enabled = !cleaning && (screens?.bytes ?: 0L) + (shared?.bytes ?: 0L) > 0) {
            Text("Очистить временные файлы")
        }
        if (notice.isNotEmpty()) Text(notice)
        HorizontalDivider()
        Text("Удалять старые файлы", style = MaterialTheme.typography.titleMedium)
        Text("Срок отсчитывается от последнего доступа к экрану или создания копии файла.",
            style = MaterialTheme.typography.bodySmall)
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            for (value in listOf(0, 7, 30)) FilterChip(selected = days == value,
                onClick = { configureCleanup(context, value); days = value },
                label = { Text(if (value == 0) "Нет" else "$value дн.") })
        }
    }
    if (confirm) AlertDialog(onDismissRequest = { confirm = false },
        title = { Text("Удалить временные файлы?") },
        text = { Text("Для повторного открытия понадобится интернет. Черновики, очередь отправки и скачанная музыка останутся на устройстве.") },
        confirmButton = { TextButton(onClick = { confirm = false; cleaning = true }) { Text("Удалить") } },
        dismissButton = { TextButton(onClick = { confirm = false }) { Text("Отмена") } })
}
