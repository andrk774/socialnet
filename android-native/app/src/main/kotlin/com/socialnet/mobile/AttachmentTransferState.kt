package com.socialnet.mobile

import java.io.FilterOutputStream
import java.io.OutputStream

data class PendingAttachment(val id: String, val name: String, val state: String = "queued",
    val progress: Int = 0, val error: String = "", val bytes: Long = 0)

internal fun attachmentStateLabel(state: String): String = when(state) {
    "draft" -> "Выбрано"
    "uploading" -> "Загрузка"
    "uploaded" -> "Загружено · ожидает отправки сообщения"
    "failed" -> "Ошибка загрузки"
    "sent" -> "Отправлено"
    else -> "В очереди"
}

/** Reports transport progress only; 100% is reserved for server acknowledgement. */
internal class AttachmentProgressStream(output: OutputStream, private val size: Long, private val report: (Int) -> Unit): FilterOutputStream(output) {
    private var written = 0L
    private var previous = -1
    private fun advanced(n: Int) {
        written += n
        val percent = if(size > 0) (written.coerceAtMost(size) * 99 / size).toInt() else 0
        if(percent != previous) { previous = percent; report(percent) }
    }
    override fun write(b: Int) { out.write(b); advanced(1) }
    override fun write(b: ByteArray, off: Int, len: Int) { out.write(b, off, len); advanced(len) }
}
