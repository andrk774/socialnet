package com.socialnet.mobile

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant

internal const val POST_PHOTO_COUNT = 10

internal data class DraftMedia(val id: String, val title: String)

internal data class PersonalPostDraft(
    val text: String = "",
    val audience: PostAudience = PostAudience.Everyone,
    val photos: List<String> = emptyList(),
    val file: String = "",
    val fileName: String = "",
    val songs: List<DraftMedia> = emptyList(),
    val videos: List<DraftMedia> = emptyList(),
    val question: String? = null,
    val options: List<String> = listOf("", ""),
    val anonymous: Boolean = true,
    val multiple: Boolean = false,
    val scheduled: Long = 0,
    val source: String = "",
    val uploaded: Map<String, String> = emptyMap()
) {
    val message get() = listOf(text.trim(), source).filter(String::isNotBlank).joinToString("\n\n")
    val hasMedia get() = photos.isNotEmpty() || file.isNotBlank() || songs.isNotEmpty() || videos.isNotEmpty()
    val empty get() = !hasMedia && question == null && message.isBlank() && scheduled == 0L
    fun pollValid() = question == null || (question.isNotBlank() && question.postLength() <= 255 &&
        options.size in 2..10 && options.all { it.isNotBlank() && it.postLength() <= 100 } &&
        options.map { it.trim().lowercase() }.distinct().size == options.size)

    fun scheduledValid(now: Long) = scheduled == 0L || scheduled - now in 30_000L..31_536_000_000L
    fun addPhotos(uris: List<String>) = copy(photos = (photos + uris).distinct().take(POST_PHOTO_COUNT))
    fun movePhoto(index: Int, to: Int): PersonalPostDraft {
        if (index !in photos.indices || to !in photos.indices) return this
        return copy(photos = photos.toMutableList().apply { add(to, removeAt(index)) })
    }

    fun payload(): JSONObject {
        require(pollValid() && canPublishPost(message, hasMedia || question != null, false))
        require(photos.size <= POST_PHOTO_COUNT && videos.size <= 5 && songs.size <= 10)
        val photoIds = photos.map { uploaded.getValue(it) }
        require(photoIds.distinct().size == photos.size) { "Уберите одинаковые фотографии." }
        return JSONObject().put("text", message).put("audience", audience.value)
            .put("photo_ids", JSONArray(photoIds))
            .put("video_ids", JSONArray(videos.map { it.id }))
            .put("track_ids", JSONArray(songs.map { it.id }))
            .put("document_ids", JSONArray(if (file.isBlank()) emptyList<String>() else listOf(uploaded.getValue(file))))
            .apply {
                if (scheduled != 0L) put("publish_at", Instant.ofEpochMilli(scheduled).toString())
                if (question != null) put("poll", JSONObject().put("question", question.trim())
                    .put("options", JSONArray(options.map { it.trim() }))
                    .put("anonymous", anonymous).put("multiple", multiple))
            }
    }

    fun serialize() = JSONObject().put("text", text).put("audience", audience.value)
        .put("photos", JSONArray(photos)).put("file", file).put("fileName", fileName)
        .put("videos", JSONArray(videos.map { JSONObject().put("id", it.id).put("title", it.title) }))
        .put("songs", JSONArray(songs.map { JSONObject().put("id", it.id).put("title", it.title) }))
        .put("question", question).put("options", JSONArray(options))
        .put("anonymous", anonymous).put("multiple", multiple)
        .put("scheduled", scheduled).put("source", source).put("uploaded", JSONObject(uploaded)).toString()

    companion object {
        fun parse(serialized: String): PersonalPostDraft {
            val data = JSONObject(serialized)
            fun strings(key: String): List<String> {
                val array = data.getJSONArray(key)
                return List(array.length()) { array.getString(it) }
            }
            val ids = data.getJSONObject("uploaded")
            return PersonalPostDraft(
                text = data.getString("text"),
                audience = PostAudience.entries.first { it.value == data.getString("audience") },
                photos = strings("photos").distinct().take(POST_PHOTO_COUNT),
                file = data.optString("file"), fileName = data.optString("fileName"),
                videos = data.objectItems("videos").map { DraftMedia(it.getString("id"), it.getString("title")) },
                songs = data.objectItems("songs").map { DraftMedia(it.getString("id"), it.getString("title")) },
                question = if (data.isNull("question")) null else data.getString("question"),
                options = strings("options"), anonymous = data.getBoolean("anonymous"),
                multiple = data.getBoolean("multiple"), scheduled = data.optLong("scheduled"),
                source = data.optString("source"), uploaded = ids.keys().asSequence().associateWith(ids::getString)
            )
        }
    }
}

/** Only local content references and successful upload IDs are retained, never image bytes. */
internal class PersonalDraftStore(context: Context, val owner: Long) {
    private val prefs = context.getSharedPreferences("personal-post-v1", Context.MODE_PRIVATE)
    private val key = BuildConfig.SERVER_URL + "/personal-post/" + owner
    private val cipher = LocalStorageCipher()
    init { require(owner > 0) }
    private companion object { val lock = Mutex() }

    suspend fun read() = withContext(Dispatchers.IO) {
        lock.withLock {
            val value = prefs.getString(key, null) ?: return@withLock PersonalPostDraft()
            PersonalPostDraft.parse(String(cipher.decrypt(Base64.decode(value, Base64.NO_WRAP), key.toByteArray())))
        }
    }

    suspend fun write(draft: PersonalPostDraft) = withContext(Dispatchers.IO) {
        lock.withLock {
            val edit = prefs.edit()
            if (draft.empty) edit.remove(key)
            else {
                val bytes = cipher.encrypt(draft.serialize().toByteArray(), key.toByteArray())
                edit.putString(key, Base64.encodeToString(bytes, Base64.NO_WRAP))
            }
            check(edit.commit()) { "Не удалось сохранить черновик." }
        }
    }
}

internal fun retainPostUri(context: Context, uri: Uri) {
    // Some photo pickers grant temporary access only. A lost reference is
    // reported to the user rather than silently publishing without the file.
    runCatching { context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
}

internal suspend fun postFileInfo(context: Context, uri: Uri) = withContext(Dispatchers.IO) {
    val fields = arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
    context.contentResolver.query(uri, fields, null, null, null)?.use {
        if (it.moveToFirst()) (it.getString(0) ?: "document") to (if (it.isNull(1)) -1L else it.getLong(1)) else null
    } ?: ("document" to -1L)
}

internal suspend fun uploadPostDocument(api: SocialnetApi, context: Context, uri: Uri, limitMb: Int = 50): String {
    val (name, length) = postFileInfo(context, uri)
    val max = limitMb.coerceIn(1, 100).toLong() * 1024 * 1024
    require(length != 0L && length in -1L..max) { "Выберите непустой документ до $limitMb МБ." }
    return api.uploadAttachment("/documents", name, "application/octet-stream", length) { output ->
        val input = context.contentResolver.openInputStream(uri) ?: throw java.io.FileNotFoundException()
        input.use {
            var total = 0L
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val count = it.read(buffer)
                if (count < 0) break
                total += count
                require(total <= max) { "Документ больше $limitMb МБ." }
                output.write(buffer, 0, count)
            }
            check(total > 0 && (length < 0 || total == length)) { "Файл изменился. Выберите его повторно." }
        }
    }.getString("id")
}
