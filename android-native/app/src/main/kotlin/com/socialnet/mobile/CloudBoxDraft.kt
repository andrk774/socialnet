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
