package com.socialnet.mobile

/** Count audible progress, not the absolute position after a seek or restore. */
internal class ListenProgress {
    private var current = ""
    private var lastPosition = 0
    private var lastTime = 0L
    private var listened = 0L
    private var sent = false
    private var retryAfter = 0L

    fun record(id:String, position:Int, duration:Int, now:Long):Boolean {
        if (id.isBlank()) return false
        if (current != id) {
            current = id
            listened = 0
            sent = false
            retryAfter = 0
        } else {
            val wall = now - lastTime
            val delta = position.toLong() - lastPosition
            if (wall in 1..3000 && delta in 1..(wall + 250)) listened += minOf(delta, wall)
        }
        lastPosition = position
        lastTime = now
        if (sent || now < retryAfter || duration <= 0 || listened < minOf(duration/2,30000)) return false
        sent = true
        return true
    }
    fun retry(id:String) {
        if (current == id) {
            sent = false
            retryAfter = lastTime + 60000
        }
    }
}
