package com.socialnet.mobile

internal enum class MixMode { BLEND, SAVED, DISCOVER }

// Build a stable pool first. Shuffle only on play, so a recomposition cannot change the queue.
internal fun <T> mixPool(
    saved: List<T>, ranked: List<T>, hidden: Set<String>, mode: MixMode, id: (T) -> String
): List<T> {
    val savedIds = saved.mapTo(mutableSetOf(), id)
    val favorites = saved.distinctBy(id).filter { id(it).isNotBlank() && id(it) !in hidden }
    if (mode == MixMode.SAVED) return favorites
    val discoveries = ranked.asSequence().distinctBy(id)
        .filter { id(it).isNotBlank() && id(it) !in savedIds && id(it) !in hidden }
        .take(30).toList()
    return if (mode == MixMode.DISCOVER) discoveries else favorites + discoveries
}
