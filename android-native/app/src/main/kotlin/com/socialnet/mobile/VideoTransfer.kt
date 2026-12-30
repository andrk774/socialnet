package com.socialnet.mobile

import android.content.Context
import android.util.Base64
import androidx.work.*
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.first
import org.json.JSONObject

private fun spool(context: Context, key: UUID) =
    File(context.noBackupFilesDir, "clip-transfers/$key").apply { parentFile!!.mkdirs() }

internal suspend fun enqueueClip(
    api: SocialnetApi, file: File, key: UUID, progress: (Int) -> Unit
): String {
    val context = api.app
    val owner = api.request("/users/me", allowOffline=false).getLong("id")
    val work = WorkManager.getInstance(context)
    val name = "camera-$owner-$key"
    val target = spool(context, key)
    val prior = withContext(Dispatchers.IO) { work.getWorkInfosForUniqueWork(name).get().firstOrNull() }
    if (prior?.state == WorkInfo.State.SUCCEEDED) return checkNotNull(prior.outputData.getString("video"))
    val job = if (prior != null && !prior.state.isFinished) prior.id else {
        withContext(Dispatchers.IO) {
            if (!target.exists()) {
                val tmp = File.createTempFile("clip", ".tmp", target.parentFile)
                try {
                    file.copyTo(tmp, overwrite=true)
                    check(tmp.length() > 0 && tmp.length() == file.length())
                    check(tmp.renameTo(target))
                } finally { tmp.delete() }
            }
        }
        val task = OneTimeWorkRequestBuilder<VideoTransfer>()
            .setInputData(workDataOf("owner" to owner, "key" to key.toString(), "profile" to api.profile))
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS)
            .build()
        withContext(Dispatchers.IO) {
            work.enqueueUniqueWork(name, ExistingWorkPolicy.KEEP, task).result.get()
            work.getWorkInfosForUniqueWork(name).get().first { !it.state.isFinished || it.id == task.id }.id
        }
    }
    val done = work.getWorkInfoByIdFlow(job).first { info ->
        info?.progress?.getInt("percent", 0)?.let(progress)
        info?.state?.isFinished == true
    }
    return done?.outputData?.getString("video")
        ?: error("Не удалось отправить ролик. Проверьте соединение и повторите.")
}

class VideoTransfer(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val api = MobileSync.get(applicationContext).api
        val owner = inputData.getLong("owner", 0L)
        val key = UUID.fromString(inputData.getString("key") ?: return@withContext Result.failure())
        val file = spool(applicationContext, key)
        val marker = File(file.parentFile, "$key.id")
        var cleanup = true
        try {
            check(api.profile == inputData.getString("profile") && owner > 0 && file.isFile)
            suspend fun send(path:String, data:JSONObject?=null, method:String?=null): JSONObject {
                currentCoroutineContext().ensureActive()
                return api.videoTransferRequest(owner, "/resumable-videos$path", data, method)
            }
            var upload = if (marker.exists()) marker.readText().toLongOrNull() else null
            var state = upload?.let {
                try { send("/$it") } catch (e:ApiFailure) { if(e.status!=404)throw e else null }
            }
            if (state == null) {
                upload = send("", JSONObject().put("name","camera.mp4").put("size",file.length())
                    .put("title","Видео с камеры")).getLong("id")
                marker.writeText(upload.toString())
                state = send("/$upload")
            }
            if (!state.optBoolean("complete")) {
                val size = state.getInt("chunk_size")
                require(size in 1..(8*1024*1024))
                val parts = state.getJSONArray("parts")
                val hashes = (0 until parts.length()).associate {
                    val part = parts.getJSONObject(it)
                    part.getInt("part") to part.getString("sha256")
                }
                java.io.RandomAccessFile(file, "r").use { source ->
                    var part=0
                    while (source.filePointer < source.length()) {
                        ensureActive()
                        val bytes=ByteArray(minOf(size.toLong(),source.length()-source.filePointer).toInt())
                        source.readFully(bytes)
                        if (hashes[part]!=MessageDigest.getInstance("SHA-256").digest(bytes).toHexString()) {
                            send("/$upload/chunks/$part", JSONObject().put("data",Base64.encodeToString(bytes,Base64.NO_WRAP)), "PUT")
                        }
                        part++
                        setProgress(workDataOf("percent" to ((100L*source.filePointer)/source.length()).toInt()))
                    }
                }
            }
            val video=send("/$upload/complete",JSONObject().put("auto_captions",false)).getString("id")
            Result.success(workDataOf("video" to video))
        } catch (e:CancellationException) {
            cleanup = false
            throw e
        } catch (e:Exception) {
            val retry = e is IOException || e is ApiFailure && (e.status==429 || e.status>=500)
            if (retry && runAttemptCount<6) { cleanup=false;Result.retry() } else Result.failure()
        } finally { if (cleanup) { file.delete();marker.delete() } }
    }
}
