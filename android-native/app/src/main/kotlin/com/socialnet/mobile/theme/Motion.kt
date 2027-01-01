package com.socialnet.mobile.theme

import androidx.compose.runtime.compositionLocalOf

internal enum class MotionLevel(val key: String, val title: String, val distance: Float, private val duration: Float) {
    Still("off", "Без эффектов", 0f, 0f),
    Subtle("subtle", "Спокойные", .35f, .58f),
    Default("normal", "Обычные", 1f, 1f),
    Expressive("expressive", "Выразительные", 1.45f, 1.13f);

    fun ms(normal: Int) = (normal * duration).toInt()
    companion object {
        fun resolve(key: String, enabled: Boolean) = if (!enabled) Still else entries.find { it.key == key } ?: Default
    }
}

internal val LocalMotion = compositionLocalOf { MotionLevel.Default }
