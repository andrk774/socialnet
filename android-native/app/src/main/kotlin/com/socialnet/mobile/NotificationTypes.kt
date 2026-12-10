package com.socialnet.mobile

internal val notificationTypeNames = mapOf(
    "admin_service" to "Служебные уведомления",
    "admin_team" to "Сообщения команды SocialNet",
    "ticket_update" to "Ответы поддержки",
    "friend_request" to "Заявки в друзья",
    "friend_accepted" to "Принятые заявки в друзья",
    "friend_accept" to "Принятые заявки в друзья",
    "like" to "Реакции",
    "comment" to "Комментарии",
    "reply" to "Ответы",
    "mention" to "Упоминания",
    "follow" to "Новые подписчики",
    "message" to "Сообщения",
    "gift" to "Подарки",
    "transfer" to "Переводы",
    "donation" to "Пожертвования",
    "video_ready" to "Видео готово к просмотру",
    "join_request" to "Заявки в сообщества",
)

internal fun notificationTypeName(type: String): String =
    notificationTypeNames[type] ?: "Событие: $type"
