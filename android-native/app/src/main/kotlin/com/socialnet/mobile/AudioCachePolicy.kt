package com.socialnet.mobile

import java.io.File

internal const val CACHE_RESERVE = 256L * 1024 * 1024
internal const val MAX_CACHE_DOWNLOAD = 50L * 1024 * 1024

// Manual downloads live outside this account's cache and never count towards reclaimable space.
internal fun cacheBudget(free:Long, used:Long, limit:Long):Long =
    (free - CACHE_RESERVE + used).coerceIn(0L,limit)

internal fun pruneInterruptedAudio(dir:File, now:Long) {
    val cutoff = now - 24 * 60 * 60 * 1000L
    val uuid = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
    dir.listFiles()?.forEach { file ->
        if (!file.isFile || file.lastModified() >= cutoff || !uuid.matches(file.nameWithoutExtension)) return@forEach
        val other = when(file.extension){
            "part" -> null
            "audio" -> "json"
            "json" -> "audio"
            else -> return@forEach
        }
        if (other == null || !File(dir, file.nameWithoutExtension + "." + other).exists()) file.delete()
    }
}
