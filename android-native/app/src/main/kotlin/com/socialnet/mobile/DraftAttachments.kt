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
