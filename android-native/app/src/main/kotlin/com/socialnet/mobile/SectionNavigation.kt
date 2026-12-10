package com.socialnet.mobile

import android.content.Context
import android.content.Intent

internal const val OPEN_DESTINATION = "com.socialnet.mobile.OPEN_DESTINATION"
internal val mainDestinations = setOf("Главная", "Поиск", "Чаты", "Клипы", "Меню")

/** Reuse the existing activity, keeping drafts and the native navigation stack. */
internal fun openMainDestination(context: Context, destination: String) {
    require(destination in mainDestinations)
    context.startActivity(Intent(context, MainActivity::class.java)
        .setAction(OPEN_DESTINATION)
        .putExtra("destination", destination)
        .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP))
}

internal fun nativeDestination(path: String?): String? = when (path?.trimEnd('/')) {
    "", "/feed" -> "Главная"
    "/search" -> "Поиск"
    "/im" -> "Чаты"
    "/clips" -> "Клипы"
    else -> null
}
