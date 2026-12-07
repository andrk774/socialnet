# Архитектура socialnet для Android

Нативный клиент Kotlin / Jetpack Compose, пакет com.socialnet.mobile.

- Тема: Color.kt, Theme.kt и Tokens.kt.
- LocalStorageCipher: шифрование refresh-cookie, очереди и кэша через Android Keystore.
- SocialnetApi: адаптер REST API socialnet с обновлением сессии.
- MobileSync: очередь с постоянными идентификаторами операций, подтверждением сервера, разделением аккаунтов и зашифрованным AtomicFile.
- RetryPolicy и AppError: классификация ошибок и повторные попытки с увеличивающейся задержкой.
- WorkManager: фоновая отправка очереди.
- RealtimeClient: WebSocket-интеграция в работе; проверка подключения и восстановления ещё не завершена.

Конфигурация Firebase должна относиться к отдельному проекту socialnet. Реальные push ещё не подключены.

Код распространяется по лицензии MIT. Copyright (c) 2026 andrk774. Полный текст — в LICENSE.
