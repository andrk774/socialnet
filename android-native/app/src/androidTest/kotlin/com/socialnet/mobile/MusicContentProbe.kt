package com.socialnet.mobile

import android.content.Context
import android.graphics.BitmapFactory

/** Explicit read-only diagnostic. Prints sizes and status, never lyrics or credentials. */
internal suspend fun probeMusicContent(context: Context, id: String): String {
    require(java.util.UUID.fromString(id).toString() == id)
    val api = MobileSync.get(context).api
    check(api.hasSession()) { "A signed-in account is required" }
    val track = api.request("/tracks/$id", allowOffline = false)
    val parts = mutableListOf<String>()
    try {
        val lyrics = api.request("/tracks/$id/lyrics", allowOffline = false)
        parts.add("lyrics: characters=${lyrics.getString("text").length}, can_edit=${lyrics.getBoolean("can_edit")}")
    } catch (e: ApiFailure) { parts.add("lyrics HTTP ${e.status}") }
    for (variant in ArtworkVariant.entries) {
        val path = musicCoverURL(track, variant)
        if (path.isBlank()) { parts.add("$variant: missing"); continue }
        val bytes = api.download(api.mediaPath(path))
        val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, size)
        parts.add("$variant: ${size.outWidth}x${size.outHeight}")
    }
    return parts.joinToString("; ")
}
