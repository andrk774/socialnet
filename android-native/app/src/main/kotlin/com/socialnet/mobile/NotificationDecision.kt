package com.socialnet.mobile

internal data class NotificationItem(val id: Long, val read: Boolean, val type: String)
internal data class NotificationDecision(val newest: Long, val alert: Boolean)
internal fun notificationDecision(items: List<NotificationItem>, last: Long?, muted: Set<String>): NotificationDecision =
    NotificationDecision(maxOf(last ?: 0, items.maxOfOrNull { it.id } ?: 0),
        last != null && items.any { it.id > last && !it.read && it.type !in muted })

internal fun quietMinute(minute: Int, start: Int, end: Int): Boolean =
    if (start <= end) minute >= start && minute < end else minute >= start || minute < end
