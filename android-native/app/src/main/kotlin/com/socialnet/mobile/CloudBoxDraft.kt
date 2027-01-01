package com.socialnet.mobile

internal const val CLOUD_BOX_ORIGIN = "https://cloud.mangoecosystem.ru"
private val cloudBoxPublicLink = Regex("""https://cloud\.mangoecosystem\.ru/s/[A-Za-z0-9_-]{16,128}""")

/** Accept only a public link copied by the user, never login or access parameters. */
internal fun cloudBoxLink(raw: String): String? = raw.trim().takeIf { cloudBoxPublicLink.matches(it) }

internal fun cloudBoxDraft(text: String, raw: String): String? {
    val url = cloudBoxLink(raw) ?: return null
    val next = if (text.isEmpty()) url else "$text\n$url"
    return next.takeIf { it.length <= 4000 }
}

/** Same one-use return protocol as the web composer, scoped to one Android dialog. */
internal class CloudBoxSelection(private val startedAt: Long) {
    private val nonce = java.util.UUID.randomUUID().toString().replace("-", "")
    val startUrl = "$CLOUD_BOX_ORIGIN/?chat=1#/chat-share/socialnet/$nonce"
    private val prefix = "https://social.mangoecosystem.ru/?cloudbox=return#$nonce/"
    private var active = true

    fun consume(url: String, now: Long): String? {
        if (!active || now - startedAt !in 0L until 30 * 60_000L || !url.startsWith(prefix)) return null
        val token = url.removePrefix(prefix)
        if (!Regex("[A-Za-z0-9_-]{16,128}").matches(token)) return null
        active = false
        return "$CLOUD_BOX_ORIGIN/s/$token"
    }

    fun cancel() { active = false }
}
