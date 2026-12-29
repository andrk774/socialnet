package com.socialnet.mobile

import org.json.JSONObject

private fun JSONObject?.field(name: String): String =
    if (this == null || isNull(name)) "" else optString(name).trim()

internal fun ideaPost(row: JSONObject): IdeaPost? {
    val id = row.optLong("id")
    if (id <= 0) return null
    val photo = row.objectItems("photos").firstOrNull()
    val video = row.objectItems("videos").firstOrNull()
    val image = photo.field("thumb_url").ifBlank { photo.field("url") }
    if (image.isEmpty() && video == null) return null
    val author = row.optJSONObject("author")
    val name = row.optJSONObject("community").field("name").ifBlank {
        listOf(author.field("first_name"), author.field("last_name"))
            .joinToString(" ").trim().ifBlank { author.field("username") }
    }
    return IdeaPost(
        id, row.field("text").ifBlank { video.field("title") }, name,
        image.ifBlank { video.field("poster_url") }, image.isBlank(), row.field("recommendation_reason")
    )
}

internal suspend fun SocialnetApi.ideaPage(filter: IdeaFilter, cursor: String?): Pair<IdeaPage, List<IdeaTopic>> {
    val data = request(filter.path(cursor), allowOffline = false)
    val page = IdeaPage(data.objectItems().mapNotNull(::ideaPost).distinctBy { it.id }, data.pageCursor())
    val topics = data.objectItems("topics").map { IdeaTopic(it.field("id"), it.field("title")) }
        .filter { it.id.isNotEmpty() && it.title.isNotEmpty() }.distinctBy { it.id }
    return page to topics
}

private const val SAVED_IDEAS = "/feed/ideas/saved"

internal suspend fun SocialnetApi.savedIdeas(): IdeaCollection {
    val data = request(SAVED_IDEAS, allowOffline = false)
    val ids = data.getJSONArray("post_ids")
    return IdeaCollection(data.getLong("collection_id"), (0 until ids.length()).map { ids.getLong(it) }.toSet())
}

internal suspend fun SocialnetApi.saveIdea(current: IdeaCollection, postId: Long, save: Boolean): IdeaCollection {
    require(postId > 0)
    val data = update("$SAVED_IDEAS/$postId", JSONObject(), if (save) "PUT" else "DELETE")
    val saved = data.getBoolean("saved")
    check(saved == save)
    return current.confirmed(postId, data.getLong("collection_id"), saved)
}
