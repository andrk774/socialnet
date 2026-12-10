package com.socialnet.mobile

import android.content.Context
import android.graphics.BitmapFactory

/** Opt-in read-only check against the catalogue visible to this signed-in account. */
internal suspend fun verifyCatalogArtwork(context: Context): String {
    val api = MobileSync.get(context).api
    check(api.hasSession()) { "Sign-in required" }
    val tracks = api.request("/music/catalog", allowOffline = false).objectItems().distinctBy { it.getString("id") }
    check(tracks.isNotEmpty()) { "Empty catalogue" }
    var images = 0
    for (track in tracks) for (variant in listOf(ArtworkVariant.THUMB, ArtworkVariant.LARGE)) {
        val url = musicCoverURL(track, variant)
        check(url.isNotBlank()) { "Cover missing: ${track.getString("id")} $variant" }
        val bytes = api.download(api.mediaPath(url))
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
        check(options.outWidth > 0 && options.outHeight > 0) { "Invalid cover: ${track.getString("id")} $variant" }
        images++
    }
    return "PASS: ${tracks.size} catalogue tracks; $images thumbnail/large covers downloaded and decoded on Android. No library changes."
}