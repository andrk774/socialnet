package com.socialnet.mobile

import android.content.Context
import android.content.Intent

internal const val OPEN_DESTINATION = "com.socialnet.mobile.OPEN_DESTINATION"
internal val defaultTabs = listOf("Главная", "Поиск", "Чаты", "Клипы", "Меню")
internal val fixedTabs = setOf("Главная", "Чаты", "Меню")
internal val tabDirectories = mapOf("Друзья" to "friends", "Уведомления" to "notifications", "Музыка" to "music")
internal val mainDestinations = defaultTabs.toSet() + tabDirectories.keys

// Only named navigation destinations may survive a cold launch. Never persist
// a search query, private conversation, or arbitrary deep link here.
internal fun restoredSection(stored: String?) = stored?.takeIf { it in mainDestinations } ?: "Главная"

internal fun parseTabs(stored: String): List<String> = stored.split("|").takeIf { tabs ->
    tabs.size == defaultTabs.size && tabs.distinct().size == tabs.size &&
        tabs.containsAll(fixedTabs) && mainDestinations.containsAll(tabs)
} ?: defaultTabs

internal fun railFits(widthDp: Int, heightDp: Int) = widthDp >= 600 && heightDp >= 480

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
