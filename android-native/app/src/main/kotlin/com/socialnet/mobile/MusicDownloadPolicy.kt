package com.socialnet.mobile

import kotlinx.coroutines.CompletableDeferred
import java.io.File

internal const val MAX_MUSIC_BYTES = 50L * 1024 * 1024

/** Only a correctly bounded suffix may be appended. A 200 replaces the entire file. */
internal fun verifiedAudioLength(start: Long, length: Long, contentRange: String?): Long {
    val match = requireNotNull(Regex("""bytes (\d+)-(\d+)/(\d+)""").matchEntire(contentRange.orEmpty()))
    val (from, last, total) = match.groupValues.drop(1).map { it.toLong() }
    require(start in 1 until total && total <= MAX_MUSIC_BYTES && from == start && last == total - 1)
    require(length == -1L || length == total - start)
    return total
}

internal fun File.musicValidator() = File(parentFile, "$name.validator")

// Bound the pool independently of WorkManager's scheduler. A priority job takes
// the next free slot, but never interrupts a file already being written.
internal class MusicSlots(private val capacity: Int = 3) {
    private class Ticket(val priority: Boolean, val ready: CompletableDeferred<Unit> = CompletableDeferred())
    private val waiting = mutableListOf<Ticket>()
    private var free = capacity

    @Synchronized private fun admit() {
        while (free > 0 && waiting.isNotEmpty()) {
            val ticket = waiting.firstOrNull { it.priority } ?: waiting.first()
            waiting.remove(ticket)
            free--
            ticket.ready.complete(Unit)
        }
    }

    suspend fun <T> withSlot(priority: Boolean, block: suspend () -> T): T {
        val ticket = Ticket(priority)
        synchronized(this) { waiting.add(ticket); admit() }
        try {
            ticket.ready.await()
            return block()
        } finally {
            synchronized(this) {
                if (!waiting.remove(ticket)) free++
                admit()
            }
        }
    }
}
