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

// Seed stays first. Prefer shared credits and genre, then fill from the catalogue.
internal fun <T> trackMix(seed:T, candidates:List<T>, hidden:Set<String>, id:(T)->String, credit:(T)->String, genre:(T)->String):List<T>{
    val artists=musicArtists(credit(seed))
    val tag=genre(seed)
    val ranked=candidates.asSequence().filter { id(it).isNotBlank() && id(it)!=id(seed) && id(it) !in hidden }
        .distinctBy(id).map { track ->
            val sameArtist=artists.any { hasMusicArtist(credit(track),it) }
            val sameGenre=tag.isNotBlank()&&tag.equals(genre(track),ignoreCase=true)
            track to ((if(sameArtist)2 else 0)+(if(sameGenre)1 else 0))
        }.sortedByDescending { it.second }.take(29).map { it.first }.toList()
    return listOf(seed)+ranked
}

// Rotation uses a bounded history. Small libraries can cycle, but never back to
// the same recording when another is available.
internal fun <T> radioBatch(pool: List<T>, tail: List<T>, id: (T)->String,
                            artist: (T)->String): List<T> {
    val unique = pool.filter { id(it).isNotBlank() }.distinctBy(id)
    if (unique.size < 2) return emptyList()
    val recent = tail.takeLast((unique.size/2).coerceIn(1,40)).mapTo(mutableSetOf(), id)
    val candidates = unique.filterNot { id(it) in recent }.toMutableList()
    val batch = mutableListOf<T>()
    var last = tail.lastOrNull()?.let(artist)
    while (candidates.isNotEmpty() && batch.size < 16) {
        val at = candidates.indexOfFirst { artist(it) != last }.coerceAtLeast(0)
        val track = candidates.removeAt(at)
        last = artist(track)
        batch.add(track)
    }
    return batch
}
