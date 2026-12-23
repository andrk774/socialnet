package com.socialnet.mobile

import kotlin.math.min
import kotlin.math.pow
import kotlin.random.Random

/**
 * Политика повторных попыток для очереди исходящих операций.
 *
 * Exponential backoff с «полным джиттером»: задержка выбирается случайно
 * в диапазоне [base, exp], где exp растёт экспоненциально. Без джиттера
 * все устройства, потерявшие сеть одновременно, вернутся к серверу одной
 * волной — это создаёт пик нагрузки ровно в момент, когда сервер
 * восстанавливается.
 *
 * Классификация ошибок делегируется [AppError.isRetryable], а ограничение
 * числа попыток различается для сетевых и серверных ошибок: нет смысла
 * прекращать попытки только потому, что пользователь долго был в самолёте.
 */
data class RetryPolicy(
    val baseDelayMillis: Long = 1_000,
    val maxDelayMillis: Long = 5 * 60 * 1000,
    val maxAttemptsForServerErrors: Int = 8,
    val multiplier: Double = 2.0,
) {

    init {
        require(baseDelayMillis > 0) { "baseDelayMillis должен быть положительным" }
        require(maxDelayMillis >= baseDelayMillis) { "maxDelayMillis < baseDelayMillis" }
        require(multiplier.isFinite() && multiplier > 1.0) { "multiplier должен быть конечным и больше 1" }
        require(maxAttemptsForServerErrors >= 0) { "maxAttemptsForServerErrors не может быть отрицательным" }
    }

    /**
     * Задержка перед попыткой номер [attempt] (нумерация с нуля).
     *
     * @param random передаётся явно, чтобы тесты были детерминированными.
     */
    fun delayMillis(attempt: Int, random: Random = Random.Default): Long {
        require(attempt >= 0) { "attempt не может быть отрицательным" }

        val exponential = baseDelayMillis * multiplier.pow(attempt)
        val capped = min(exponential, maxDelayMillis.toDouble()).toLong()

        // Полный джиттер: случайная величина в [base, capped].
        if (capped <= baseDelayMillis) return baseDelayMillis
        return random.nextLong(baseDelayMillis, if (capped == Long.MAX_VALUE) capped else capped + 1)
    }

    /**
     * Нужно ли повторять операцию.
     *
     * Сетевые ошибки и таймауты повторяются неограниченно: устройство могло
     * быть офлайн сутками, и это не повод терять сообщение пользователя.
     * Серверные ошибки ограничены [maxAttemptsForServerErrors], иначе
     * битая операция будет вечно биться о 500-й код.
     */
    fun shouldRetry(error: AppError, attempt: Int): Boolean {
      require(attempt >= 0) { "attempt не может быть отрицательным" }
      return when {
        !error.isRetryable -> false
        error is AppError.Network || error is AppError.Timeout || error is AppError.RateLimited -> true
        else -> attempt < maxAttemptsForServerErrors
      }
    }

    /** Если сервер прислал Retry-After, он имеет приоритет над нашей формулой. */
    fun effectiveDelayMillis(
        error: AppError,
        attempt: Int,
        random: Random = Random.Default,
    ): Long {
        require(attempt >= 0) { "attempt не может быть отрицательным" }
        val serverHint = (error as? AppError.RateLimited)?.retryAfterSeconds?.takeIf { it > 0 }
        return if (serverHint == null) delayMillis(attempt, random)
        else if (serverHint > Long.MAX_VALUE / 1_000) Long.MAX_VALUE
        else maxOf(baseDelayMillis, serverHint * 1_000)
    }

    fun retryAt(now: Long, error: AppError, attempt: Int): Long {
        val delay = effectiveDelayMillis(error, attempt)
        return if (now > Long.MAX_VALUE - delay) Long.MAX_VALUE else now + delay
    }

    companion object {
        val Default = RetryPolicy()

        /** Для операций, где пользователь ждёт результат на экране. */
        val Interactive = RetryPolicy(
            baseDelayMillis = 500,
            maxDelayMillis = 8_000,
            maxAttemptsForServerErrors = 3,
        )
    }
}
