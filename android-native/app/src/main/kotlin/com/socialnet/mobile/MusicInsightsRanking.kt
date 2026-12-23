package com.socialnet.mobile

/** Only catalog rows can be returned. Library and history entries are signals,
 * never a way to resurrect tracks that are no longer available. */
internal data class MusicSuggestions<T>(val forYou: List<T>, val discoveries: List<T>)

internal fun <T> musicSuggestions(
    catalog: List<T>,
    saved: List<T>,
    recent: List<T>,
    subscriptions: Set<String>,
    genres: Map<String, String>,
    hidden: Set<String>,
    seed: String,
    id: (T) -> String,
    artist: (T) -> String,
    inLibrary: (T) -> Boolean
): MusicSuggestions<T> {
    fun visible(tracks: List<T>) = tracks.asSequence()
        .filter { id(it).isNotBlank() && id(it) !in hidden }.distinctBy(id).toList()
    fun credits(track: T): List<String> = musicArtists(artist(track)).map { it.lowercase() }
    val follows = subscriptions.map { it.trim().lowercase() }.filter { it.isNotBlank() }.toSet()
    val library = visible(saved)
    val history = visible(recent)
    val savedIds = library.mapTo(hashSetOf(), id)
    val heard = history.mapTo(hashSetOf(), id)
    val byArtist = mutableMapOf<String, Int>()
    val byGenre = mutableMapOf<String, Int>()
    fun count(tracks: List<T>, weight: Int) {
        for (track in tracks) {
            for (name in credits(track)) byArtist[name] = (byArtist[name] ?: 0) + weight
            val genre = genres[id(track)]
            if (!genre.isNullOrBlank()) byGenre[genre] = (byGenre[genre] ?: 0) + weight
        }
    }
    count(library, 1)
    count(history, 3)

    // Cap repeated signals so one large saved album does not dominate.
    // The stable daily hash breaks ties without changing a visible queue.
    val ranked = visible(catalog).map { track ->
        val names = credits(track)
        val followed = artist(track).trim().lowercase() in follows || names.any { it in follows }
        val artistScore = names.maxOfOrNull { byArtist[it] ?: 0 } ?: 0
        val genreScore = genres[id(track)]?.let { byGenre[it] } ?: 0
        val score = artistScore.coerceAtMost(8) + genreScore.coerceAtMost(3) +
            (if (followed) 6 else 0) - (if (id(track) in heard) 2 else 0)
        Triple(track, score, discoveryScore(id(track), seed))
    }.sortedWith(compareByDescending<Triple<T, Int, Long>> { it.second }.thenBy { it.third })
        .map { it.first }
    val discoveries = ranked.filterNot { inLibrary(it) || id(it) in savedIds || id(it) in heard }
    return MusicSuggestions(ranked, discoveries)
}
