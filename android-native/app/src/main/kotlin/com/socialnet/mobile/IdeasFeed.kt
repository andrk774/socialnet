package com.socialnet.mobile

import java.net.URLEncoder

internal enum class IdeaMode(val value: String, val label: String) {
    TODAY("day", "Сегодня"), TRENDING("trending", "В тренде"), PERSONAL("personal", "Для вас")
}

internal fun limitIdeaSearch(text: String): String {
    val value = if (text.codePointCount(0, text.length) <= 64) text else text.substring(0, text.offsetByCodePoints(0, 64))
    return value.replace(Regex("[\\p{Cc}]"), " ")
}

internal data class IdeaFilter(
    val mode: IdeaMode = IdeaMode.TODAY, val topic: String = "", val query: String = ""
) {
    fun path(cursor: String? = null): String {
        fun encode(value: String) = URLEncoder.encode(value, "UTF-8")
        return buildString {
            append("/feed/ideas?mode=").append(mode.value).append("&limit=24")
            if (topic.isNotBlank()) append("&topic=").append(encode(topic))
            if (query.isNotBlank()) append("&q=").append(encode(limitIdeaSearch(query.trim())))
            if (!cursor.isNullOrBlank()) append("&before=").append(encode(cursor))
        }
    }
}

internal data class IdeaTopic(val id: String, val title: String)

internal data class IdeaPost(
    val id: Long, val title: String, val author: String, val preview: String,
    val video: Boolean, val reason: String
)

internal data class IdeaPage(val posts: List<IdeaPost> = emptyList(), val next: String? = null) {
    // Keep the server's ordering and opaque cursor even if posts overlap across pages.
    fun append(page: IdeaPage): IdeaPage {
        check(next != null && next != page.next)
        return IdeaPage((posts + page.posts).distinctBy { it.id }, page.next)
    }
}

internal data class IdeaCollection(val id: Long, val posts: Set<Long>) {
    init {
        require(id > 0 || (id == 0L && posts.isEmpty()))
    }

    fun confirmed(postId: Long, collectionId: Long, saved: Boolean): IdeaCollection {
        // A newly recreated private collection must not inherit the old membership.
        val current = if (collectionId == id) posts else emptySet()
        return IdeaCollection(collectionId, if (saved) current + postId else current - postId)
    }
}
