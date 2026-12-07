package com.socialnet.mobile

/** Public HTTPS servers use the host-only cookie; local HTTP development retains the legacy name. */
internal object SessionCookies {
    fun name(server: String) = if (java.net.URI(server).scheme == "https") "__Host-social_session" else "refresh_token"
    fun read(server: String, header: String?): String? = header?.split(';')?.map { it.trim() }
        ?.firstOrNull { it.substringBefore('=') == name(server) && it.contains('=') }?.substringAfter('=')?.takeIf { it.isNotEmpty() }
}
