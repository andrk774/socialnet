package com.socialnet.mobile

import org.json.JSONArray
import org.json.JSONObject

internal const val MAX_CHAT_ATTACHMENTS = 20
internal data class DraftAttachment(val id: String, val name: String, val size: Long)

/** Read older single-file drafts without discarding them during an app update. */
internal fun draftUploads(draft: JSONObject): List<JSONObject> =
    draft.optJSONArray("uploads")?.let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
        ?: listOfNotNull(draft.optJSONObject("upload"))

internal fun setDraftUploads(draft: JSONObject, uploads: List<JSONObject>) {
    draft.remove("upload"); draft.remove("uploads")
    if (uploads.size == 1) draft.put("upload", uploads.single())
    else if (uploads.isNotEmpty()) draft.put("uploads", JSONArray(uploads))
}

/** Reorder by stable ID. Preserve encrypted payload references and upload metadata. */
internal fun moveDraftUpload(draft: JSONObject, id: String, offset: Int): List<DraftAttachment> {
    require(offset == -1 || offset == 1)
    val files = draftUploads(draft).toMutableList()
    val from = files.indexOfFirst { it.getString("id") == id }
    require(from >= 0 && from + offset in files.indices) { "Состав вложений изменился" }
    files.add(from + offset, files.removeAt(from))
    setDraftUploads(draft, files)
    return files.map { DraftAttachment(it.getString("id"), it.optString("name"), it.optLong("file_size")) }
}

internal enum class AlbumKind { PHOTO, MEDIA, FILE }

internal fun albumOrder(line: Line): List<Pair<AlbumKind, Int>> {
    val counts = IntArray(AlbumKind.entries.size)
    val ordered = line.attachmentKinds.map {
        val kind = when (it) {
            "photo" -> AlbumKind.PHOTO
            "video", "voice", "track" -> AlbumKind.MEDIA
            else -> AlbumKind.FILE
        }
        kind to counts[kind.ordinal]++
    }
    if (counts[0] == line.photos.size && counts[1] == line.media.size && counts[2] == line.files.size) return ordered
    // Locally restored and older rows may only carry the grouped representation.
    return line.photos.indices.map { AlbumKind.PHOTO to it } +
        line.media.indices.map { AlbumKind.MEDIA to it } + line.files.indices.map { AlbumKind.FILE to it }
}
