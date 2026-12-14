package com.socialnet.mobile

import java.net.URI

/** Only the canonical media endpoints. Never send the app's cookies, local files or signed links. */
internal data class TvMedia(val url: String, val mime: String, val title: String, val artist: String) {
    val music get() = mime == "audio/mpeg"
}

private const val tvId = "[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}"
private val tvAudio = Regex("/audio/$tvId\\.mp3")
private val tvMp4 = Regex("/video/$tvId/(?:360p|720p)\\.mp4")
private val tvHls = Regex("/video/$tvId/master\\.m3u8")

internal fun tvMedia(server: String, value: String, title: String, artist: String = ""): TvMedia? {
    val base = runCatching { URI(server) }.getOrNull() ?: return null
    val candidate = runCatching { URI(value) }.getOrNull() ?: return null
    if (base.scheme != "https" || base.host.isNullOrBlank() || base.rawUserInfo != null ||
        candidate.rawQuery != null || candidate.rawFragment != null || candidate.rawUserInfo != null ||
        candidate.isOpaque || value.startsWith("//")) return null
    if (candidate.isAbsolute && (candidate.scheme != base.scheme || candidate.host != base.host ||
        candidate.port != base.port)) return null
    val path = candidate.rawPath ?: return null
    val mime = when {
        tvAudio.matches(path) -> "audio/mpeg"
        tvMp4.matches(path) -> "video/mp4"
        tvHls.matches(path) -> "application/vnd.apple.mpegurl"
        else -> return null
    }
    return TvMedia(base.resolve(path).toASCIIString(), mime, title.trim().take(180), artist.trim().take(120))
}

internal fun tvStart(position: Long, duration: Long): Long =
    if (position < 0 || duration > 0 && position >= duration - 250L) 0L else position

internal fun tvReturnPosition(position: Long) = position.coerceIn(0, Int.MAX_VALUE.toLong()).toInt()
