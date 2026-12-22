package com.socialnet.mobile

import android.os.Looper
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.common.SimpleBasePlayer
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import org.json.JSONObject

private val lineBreaks = Regex("[\\r\\n\\t\\u2028\\u2029]+")

private fun JSONObject.trackLabel(key: String): String? {
    val text = (opt(key) as? String)?.trim()?.takeIf { it.isNotEmpty() } ?: return null
    return if (lineBreaks.containsMatchIn(text)) lineBreaks.replace(text, " ") else text
}

/** SystemUI may read either the track tags or the display fields of the platform session. */
internal fun playbackMetadata(track: JSONObject): MediaMetadata.Builder {
    val title = track.trackLabel("title") ?: "Без названия"
    val artist = track.trackLabel("artist")
    return MediaMetadata.Builder()
        .setTitle(title).setDisplayTitle(title)
        .setArtist(artist).setSubtitle(artist)
        .setIsPlayable(true).setIsBrowsable(false)
        .setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC)
}

/** Exposes the existing queue/crossfade as one logical Media3 player to every controller. */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
internal class MusicSessionPlayer(private val music: MusicSession) : SimpleBasePlayer(Looper.getMainLooper()) {
    var artwork: ByteArray? = null
    fun refresh() = invalidateState()

    override fun getState(): State {
        val commands = Player.Commands.Builder().addAll(
            Player.COMMAND_PLAY_PAUSE, Player.COMMAND_PREPARE, Player.COMMAND_STOP, Player.COMMAND_SET_MEDIA_ITEM,
            Player.COMMAND_GET_CURRENT_MEDIA_ITEM, Player.COMMAND_GET_TIMELINE,
            Player.COMMAND_GET_METADATA, Player.COMMAND_GET_VOLUME, Player.COMMAND_SET_VOLUME,
            Player.COMMAND_SET_REPEAT_MODE, Player.COMMAND_SET_SHUFFLE_MODE,
            Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM, Player.COMMAND_SEEK_TO_MEDIA_ITEM,
            Player.COMMAND_SEEK_TO_NEXT, Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM,
            Player.COMMAND_SEEK_TO_PREVIOUS, Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM
        ).build()
        val occurrences = mutableMapOf<String, Int>()
        val playlist = music.queue.mapIndexed { index, track ->
            val id = track.optString("id")
            val occurrence = occurrences.getOrDefault(id, 0)
            occurrences[id] = occurrence + 1
            val metadata = playbackMetadata(track)
            if (index == music.index) artwork?.let { metadata.setArtworkData(it, MediaMetadata.PICTURE_TYPE_FRONT_COVER) }
            val duration = if (index == music.index) music.duration.toLong()
                else track.optLong("duration_sec", track.optLong("duration", 0)).coerceIn(0, 604800) * 1000
            MediaItemData.Builder("$id:$occurrence")
                .setMediaItem(MediaItem.Builder().setMediaId(id).setMediaMetadata(metadata.build()).build())
                .setDurationUs(if (duration > 0) duration * 1000 else C.TIME_UNSET)
                .setIsSeekable(duration > 0).build()
        }
        return State.Builder().setAvailableCommands(commands)
            .setPlaylist(playlist)
            .setCurrentMediaItemIndex(if (playlist.isEmpty()) C.INDEX_UNSET else music.index)
            .setPlaybackState(music.engineState)
            .setPlayWhenReady(music.playRequested, Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST)
            .setContentPositionMs { music.positionMs }
            .setContentBufferedPositionMs { music.bufferedPositionMs }
            .setTotalBufferedDurationMs { (music.bufferedPositionMs - music.positionMs).coerceAtLeast(0) }
            .setRepeatMode(when { music.repeat -> Player.REPEAT_MODE_ONE; music.repeatAll -> Player.REPEAT_MODE_ALL; else -> Player.REPEAT_MODE_OFF })
            .setShuffleModeEnabled(music.shuffle).setVolume(music.volume)
            .setPlayerError(music.playbackFailure).build()
    }

    private fun done(action: () -> Unit): ListenableFuture<*> {
        action()
        return Futures.immediateVoidFuture()
    }
    override fun handleSetPlayWhenReady(playWhenReady: Boolean) = done {
        if (playWhenReady) music.resumePlayback() else music.pausePlayback()
    }
    override fun handleSetMediaItems(mediaItems: List<MediaItem>, startIndex: Int, startPositionMs: Long) = done {
        val selection = mediaItems.singleOrNull()?.localConfiguration?.tag as? CarSelection ?: return@done
        if (selection.owner != music.offline?.owner) return@done
        music.start(selection.rows, selection.index, source = selection.source,
            resumeMs = startPositionMs.coerceIn(0, Int.MAX_VALUE.toLong()).toInt(), autoplay = music.playRequested)
    }
    override fun handlePrepare() = done { music.preparePlayback() }
    override fun handleStop() = done { music.close() }
    override fun handleRelease() = Futures.immediateVoidFuture()
    override fun handleSetVolume(volume: Float) = done { music.setLoudness(volume) }
    override fun handleSetShuffleModeEnabled(shuffleModeEnabled: Boolean) = done { music.changeShuffle(shuffleModeEnabled) }
    override fun handleSetRepeatMode(repeatMode: Int) = done { music.setRepeatMode(repeatMode) }
    override fun handleSeek(mediaItemIndex: Int, positionMs: Long, seekCommand: Int) = done {
        when (seekCommand) {
            Player.COMMAND_SEEK_TO_NEXT, Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM -> music.nextPlayback()
            Player.COMMAND_SEEK_TO_PREVIOUS, Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM -> music.previousPlayback()
            else -> music.seekPlayback(mediaItemIndex, if (positionMs == C.TIME_UNSET) 0 else positionMs)
        }
    }
}
