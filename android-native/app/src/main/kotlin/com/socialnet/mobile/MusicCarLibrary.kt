package com.socialnet.mobile

import android.content.Context
import android.net.Uri
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaLibraryService.LibraryParams
import androidx.media3.session.MediaLibraryService.MediaLibrarySession
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionError
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.MoreExecutors
import com.google.common.util.concurrent.SettableFuture
import kotlinx.coroutines.*
import org.json.JSONObject

internal fun <T> carPage(items: List<T>, page: Int, size: Int): List<T> {
    if (page < 0 || size <= 0) return emptyList()
    val start = page.toLong() * size
    if (start >= items.size) return emptyList()
    return items.subList(start.toInt(), minOf(start + size, items.size.toLong()).toInt())
}

internal fun carMatches(query: String, artist: String, title: String): Boolean {
    val text = "$artist $title"
    return query.take(128).trim().split(Regex("\\s+")).all { text.contains(it, ignoreCase = true) }
}

internal fun carTrackIndex(ids: List<String>, id: String, preferred: Int): Int {
    if (id.isBlank()) return -1
    if (ids.getOrNull(preferred) == id) return preferred
    return ids.indexOf(id)
}

internal class CarSelection(val owner: Long, val rows: List<JSONObject>, val index: Int, val source: String)

/** Only identifiers and display metadata leave the app. Resolve every selection
 * against the active user's library, never a controller-supplied URI or extras. */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
internal open class MusicCarLibrary(
    private val context: Context,
    private val music: MusicSession,
    private val scope: CoroutineScope
) : MediaLibrarySession.Callback {
    private val sync = MobileSync.get(context)
    private val folders = linkedMapOf(
        "queue" to R.string.player_queue_source,
        "offline" to R.string.player_downloads,
        "recent" to R.string.music_auto_recent
    )
    private val root = "socialnet.music"
    private var lastSearch: Pair<Long, List<JSONObject>>? = null

    private fun folder(id: String, label: Int) = MediaItem.Builder().setMediaId(id)
        .setMediaMetadata(MediaMetadata.Builder().setTitle(context.getString(label))
            .setIsBrowsable(true).setIsPlayable(false).setMediaType(MediaMetadata.MEDIA_TYPE_FOLDER_MIXED)
            .build()).build()

    private fun track(parent: String, row: JSONObject, index: Int) = MediaItem.Builder()
        .setMediaId("$parent/$index/${row.optString("id")}")
        .setMediaMetadata(MediaMetadata.Builder()
            .setTitle(row.optString("title").take(200)).setArtist(row.optString("artist").take(200))
            .setIsBrowsable(false).setIsPlayable(true).setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC)
            .build()).build()

    private suspend fun owner(): Long {
        val id = sync.cached().optJSONObject("user")?.optLong("id") ?: 0L
        if (id <= 0 || !sync.api.hasSession()) throw SecurityException()
        if (music.offline?.owner != id) music.activate()
        if (music.offline?.owner != id) throw SecurityException()
        return id
    }

    private suspend fun rows(parent: String, user: Long): List<JSONObject> {
        val tracks = when (parent) {
            "queue" -> music.queue
            "offline" -> music.downloads
            "recent" -> sync.api.request("/users/$user/music?limit=50").objectItems()
            else -> throw IllegalArgumentException()
        }
        if (user != music.offline?.owner) throw SecurityException()
        return tracks
    }

    private suspend fun search(query: String, user: Long): List<JSONObject> {
        val local = music.queue + music.downloads
        val recent = try { rows("recent", user) }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { if (local.isEmpty()) throw e else emptyList() }
        if (music.offline?.owner != user) throw SecurityException()
        return (local + recent).asSequence().distinctBy { it.optString("id") }.filter {
            carMatches(query, it.optString("artist"), it.optString("title"))
        }.take(50).toList()
    }

    private fun <T> future(block: suspend () -> T): ListenableFuture<T> {
        val result = SettableFuture.create<T>()
        val job = scope.launch {
            try { result.set(block()) }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { result.setException(e) }
        }
        job.invokeOnCompletion { if (it != null) result.cancel(false) }
        result.addListener({ if (result.isCancelled) job.cancel() }, MoreExecutors.directExecutor())
        return result
    }

    private fun <T : Any> read(block: suspend () -> LibraryResult<T>) = future<LibraryResult<T>> {
        try { block() }
        catch (e: CancellationException) { throw e }
        catch (_: SecurityException) { LibraryResult.ofError<T>(SessionError.ERROR_SESSION_AUTHENTICATION_EXPIRED) }
        catch (_: IllegalArgumentException) { LibraryResult.ofError<T>(SessionError.ERROR_BAD_VALUE) }
        catch (_: Exception) { LibraryResult.ofError<T>(SessionError.ERROR_IO) }
    }

    override fun onGetLibraryRoot(session: MediaLibrarySession, browser: MediaSession.ControllerInfo,
        params: LibraryParams?) = Futures.immediateFuture(LibraryResult.ofItem(folder(root, R.string.music_widget_name), null))

    override fun onGetChildren(session: MediaLibrarySession, browser: MediaSession.ControllerInfo,
        parentId: String, page: Int, pageSize: Int, params: LibraryParams?) = read<ImmutableList<MediaItem>> {
        val children = if (parentId == root) folders.map { folder(it.key, it.value) }
        else rows(parentId, owner()).mapIndexed { i, row -> track(parentId, row, i) }
        LibraryResult.ofItemList(carPage(children, page, pageSize), params)
    }

    override fun onSearch(session: MediaLibrarySession, browser: MediaSession.ControllerInfo,
        query: String, params: LibraryParams?) = read<Void> {
        session.notifySearchResultChanged(browser, query, search(query, owner()).size, params)
        LibraryResult.ofVoid()
    }

    override fun onGetSearchResult(session: MediaLibrarySession, browser: MediaSession.ControllerInfo,
        query: String, page: Int, pageSize: Int, params: LibraryParams?) = read<ImmutableList<MediaItem>> {
        val user = owner()
        val matches = search(query, user)
        lastSearch = user to matches
        val rows = matches.mapIndexed { i, row -> track("search", row, i) }
        LibraryResult.ofItemList(carPage(rows, page, pageSize), params)
    }

    private suspend fun resolve(id: String, query: String?): CarSelection {
        val user = owner()
        val parts = id.split('/', limit = 3)
        val parent = if (query != null) "search" else if (parts.size == 3) parts[0] else "queue"
        val list = when {
            query != null -> search(query, user)
            parent == "search" -> requireNotNull(lastSearch?.takeIf { it.first == user }?.second)
            else -> rows(parent, user)
        }
        val index = if (query != null) 0 else carTrackIndex(
            list.map { it.optString("id") }, parts.last(), parts.getOrNull(1)?.toIntOrNull() ?: -1)
        require(index in list.indices)
        return CarSelection(user, list, index, context.getString(folders[parent] ?: R.string.music_auto_search))
    }

    override fun onGetItem(session: MediaLibrarySession, browser: MediaSession.ControllerInfo,
        mediaId: String) = read<MediaItem> {
        val item = when (mediaId) {
            root -> folder(root, R.string.music_widget_name)
            in folders -> folder(mediaId, folders.getValue(mediaId))
            else -> resolve(mediaId, null).let { choice ->
                track(mediaId.substringBefore('/'), choice.rows[choice.index], choice.index)
                    .buildUpon().setMediaId(mediaId).build()
            }
        }
        LibraryResult.ofItem(item, null)
    }

    override fun onSetMediaItems(session: MediaSession, controller: MediaSession.ControllerInfo,
        mediaItems: List<MediaItem>, startIndex: Int, startPositionMs: Long) = future {
        val request = mediaItems.single()
        val choice = resolve(request.mediaId, request.requestMetadata.searchQuery)
        playable(choice, startPositionMs)
    }

    override fun onPlaybackResumption(session: MediaSession, controller: MediaSession.ControllerInfo,
        isForPlayback: Boolean) = future {
        val user = owner()
        check(music.current != null)
        playable(CarSelection(user, music.queue, music.index, music.queueTitle), music.positionMs)
    }

    private fun playable(choice: CarSelection, position: Long): MediaSession.MediaItemsWithStartPosition {
        // This tag stays within the service and is never used as a data source.
        val current = choice.rows[choice.index]
        val local = track("queue", current, choice.index).buildUpon().setMediaId(current.getString("id"))
            .setUri(Uri.EMPTY).setTag(choice).build()
        return MediaSession.MediaItemsWithStartPosition(listOf(local), 0, position)
    }
}
