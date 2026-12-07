package com.socialnet.mobile

/** Offline snapshots must not turn restricted responses into executable same-origin HTML. */
internal object WebCachePolicy {
    const val VERSION = 3

    fun eligiblePath(path: String): Boolean {
        val p = path.lowercase(java.util.Locale.ROOT)
        return !p.contains("/auth/") && p != "/auth" &&
            !listOf("/api", "/admin", "/mod", "/mini-app-content", "/mini-app-files", "/mini-app-preview", "/media", "/video", "/audio").any { p == it || p.startsWith("$it/") }
    }

    fun mayStore(path: String, status: Int, mime: String, headers: Map<String, String>): Boolean {
        if (!eligiblePath(path) || status != 200) return false
        val h = headers.mapKeys { it.key.lowercase(java.util.Locale.ROOT) }
        val directives = h["cache-control"].orEmpty().split(',').map { it.trim().substringBefore('=').lowercase(java.util.Locale.ROOT) }
        if (directives.any { it == "no-store" || it == "no-cache" } || h.containsKey("set-cookie")) return false
        if (h["content-disposition"].orEmpty().isNotEmpty()) return false
        // The shell always has a server policy. Never replay legacy or unprotected HTML.
        if (mime.equals("text/html", ignoreCase = true) && h["content-security-policy"].isNullOrBlank()) return false
        return true
    }

    fun retainedHeaders(headers: Map<String, String>): Map<String, String> = headers.filterKeys {
        it.lowercase(java.util.Locale.ROOT) !in setOf("set-cookie", "set-cookie2", "connection", "transfer-encoding")
    }
}
