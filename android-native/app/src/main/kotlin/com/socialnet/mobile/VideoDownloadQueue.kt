package com.socialnet.mobile

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Intent
import android.content.Context
import android.content.pm.ServiceInfo
import android.os.Build
import android.util.AtomicFile
import androidx.core.app.NotificationCompat
import androidx.work.*
import java.io.File
import java.io.IOException
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

internal class VideoDownloadWaiting(val reason: String): IOException(reason)

/** Metadata contains no credentials. Work receives only an account ID and canonical video ID. */
internal class VideoDownloadQueue(private val context: Context, val owner: Long) {
    private val directory = File(context.noBackupFilesDir, "video-download-jobs/$owner")
    init { require(owner > 0) }
    private fun file(id: String) = AtomicFile(File(directory, requireNotNull(videoKey(id)) + ".json"))
    fun read(id: String): JSONObject? = synchronized(lock) {
        runCatching { JSONObject(String(file(id).readFully(), Charsets.UTF_8)) }.getOrNull()
    }
    fun jobs(): List<JSONObject> = synchronized(lock) {
        directory.listFiles().orEmpty().filter { it.name.endsWith(".json") }
            .mapNotNull { read(it.name.removeSuffix(".json")) }.sortedByDescending { it.optLong("updated") }
    }
    private fun write(id: String, job: JSONObject) {
        check(directory.isDirectory || directory.mkdirs()) { "Не удалось сохранить очередь загрузок" }
        val target = file(id); val out = target.startWrite()
        try { out.write(job.toString().toByteArray()); target.finishWrite(out) }
        catch (e: Exception) { target.failWrite(out); throw e }
    }
    fun update(id: String, token: String, change: (JSONObject) -> Unit): Boolean = synchronized(lock) {
        val job = read(id) ?: return@synchronized false
        if (job.optString("token") != token) return@synchronized false
        change(job); job.put("updated", System.currentTimeMillis()); write(id, job); true
    }
    internal fun prepare(video: JSONObject, exception: Boolean = false): String = synchronized(lock) {
        val id = video.getString("id")
        require(downloadableVideo(id, video.getString("mp4_url")))
        val token = UUID.randomUUID().toString()
        write(id, JSONObject().put("id", id).put("token", token).put("video", video)
            .put("state", "queued").put("progress", 0).put("exception", exception).put("updated", System.currentTimeMillis()))
        token
    }
    fun enqueue(video: JSONObject, exception: Boolean = false) = synchronized(lock) {
        val token=prepare(video,exception)
        val id=video.getString("id")
        val p = VideoDownloadPolicy.load(context)
        val work = OneTimeWorkRequestBuilder<VideoDownloadWorker>()
            .setInputData(workDataOf("owner" to owner, "id" to id, "token" to token))
            .setConstraints(Constraints.Builder().setRequiredNetworkType(if (p.mobile || exception) NetworkType.CONNECTED else NetworkType.UNMETERED)
                .setRequiresBatteryNotLow(true).setRequiresStorageNotLow(true).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS).addTag("video-owner-$owner").build()
        WorkManager.getInstance(context).enqueueUniqueWork("video-$owner-$id", ExistingWorkPolicy.REPLACE, work)
    }
    fun stop(id: String, paused: Boolean) = synchronized(lock) {
        read(id)?.let { job ->
            job.put("state", if (paused) "paused" else "cancelled").put("error", ""); write(id, job)
        }
        WorkManager.getInstance(context).cancelUniqueWork("video-$owner-$id")
    }
    fun check(id: String, token: String) {
        val job = read(id)
        check(job != null && job.optString("token") == token && job.optString("state") !in listOf("paused", "cancelled")) { "Загрузка остановлена" }
    }
    companion object { private val lock = Any() }
}

class VideoDownloadWorker(context: Context, params: WorkerParameters): CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val owner = inputData.getLong("owner", 0)
        val id = inputData.getString("id") ?: return@withContext Result.failure()
        val token = inputData.getString("token") ?: return@withContext Result.failure()
        if (owner <= 0 || videoKey(id) == null) return@withContext Result.failure()
        val queue = VideoDownloadQueue(applicationContext, owner)
        val job = queue.read(id) ?: return@withContext Result.failure()
        if (job.optString("token") != token || job.optString("state") in listOf("paused", "cancelled")) return@withContext Result.success()
        try {
            val sync = MobileSync.get(applicationContext); val api = sync.api
            check(sync.videoOwner(api) == owner) { "Для продолжения войдите в исходный аккаунт" }
            val policy = VideoDownloadPolicy.load(applicationContext)
            val exception = job.optBoolean("exception")
            policy.waiting(videoNetworkState(applicationContext), exception = exception)?.let { throw VideoDownloadWaiting(it) }
            setForeground(foreground(job.getJSONObject("video").optString("title")))
            queue.update(id, token) { it.put("state", "running").put("error", "") }
            val store = OfflineVideo.open(applicationContext, api)
            store.save(job.getJSONObject("video"), progress = { percent ->
                queue.check(id, token)
                queue.update(id, token) { it.put("progress", percent) }
            }, checkTransfer = { bytes ->
                queue.check(id, token)
                VideoDownloadPolicy.load(applicationContext).waiting(videoNetworkState(applicationContext), bytes, exception)
                    ?.let { throw VideoDownloadWaiting(it) }
            })
            check(sync.videoOwner(api) == owner) { "Аккаунт изменился" }
            queue.update(id, token) { it.put("state", "completed").put("progress", 100).put("error", "") }
            Result.success()
        } catch (e: CancellationException) {
            queue.update(id, token) { if (it.optString("state") == "running") it.put("state", "queued") }
            throw e
        } catch (e: VideoDownloadWaiting) {
            queue.update(id, token) { it.put("state", "waiting").put("error", e.reason) }
            Result.retry()
        } catch (e: Exception) {
            val retry = e is IOException && runAttemptCount < 5
            queue.update(id, token) {
                if (it.optString("state") !in listOf("paused", "cancelled"))
                    it.put("state", if (retry) "waiting" else "failed").put("error", mobileOperationError(e))
            }
            if (retry) Result.retry() else Result.failure()
        }
    }
    private fun foreground(title: String): ForegroundInfo {
        val manager = applicationContext.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel("video-downloads", "Загрузка видео", NotificationManager.IMPORTANCE_LOW))
        val notification = NotificationCompat.Builder(applicationContext, "video-downloads")
            .setSmallIcon(android.R.drawable.stat_sys_download).setContentTitle(title.ifBlank { "Видео SocialNet" })
            .setContentText("Сохраняется для просмотра без сети").setOngoing(true)
            .setProgress(0, 0, true)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Пауза", PendingIntent.getBroadcast(applicationContext, id.hashCode(),
                Intent(applicationContext, VideoDownloadPauseReceiver::class.java).putExtra("owner", inputData.getLong("owner",0)).putExtra("video",inputData.getString("id")),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
            .build()
        return if (Build.VERSION.SDK_INT >= 29) ForegroundInfo(id.hashCode(), notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        else ForegroundInfo(id.hashCode(), notification)
    }
}

class VideoDownloadPauseReceiver: BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val owner=intent.getLongExtra("owner",0);val id=intent.getStringExtra("video")?:return
        if(owner>0 && videoKey(id)!=null) VideoDownloadQueue(context.applicationContext,owner).stop(id,true)
    }
}
