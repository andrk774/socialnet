package com.socialnet.mobile

import java.net.URI

private val profilePath = Regex("/u/([A-Za-z0-9_]{3,32})/?")

/** Only the main frame of this installation may switch to a native profile. */
internal fun profileUsername(base: String, url: String): String? = runCatching {
    val origin = URI(base)
    val target = URI(url)
    if (origin.host == null || target.scheme != origin.scheme ||
        !origin.host.equals(target.host, ignoreCase = true) || target.port != origin.port ||
        target.rawUserInfo != null || target.isOpaque) return null
    profilePath.matchEntire(target.path)?.groupValues?.get(1)
}.getOrNull()
