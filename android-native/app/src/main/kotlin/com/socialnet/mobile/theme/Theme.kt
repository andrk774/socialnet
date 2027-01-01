package com.socialnet.mobile.theme

import android.os.Build
import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat

private val LocalMangoSemanticColors = staticCompositionLocalOf<MangoSemanticColors> {
    error("MangoSemanticColors не предоставлены. Оберните UI в MangoTheme.")
}

private val LocalMangoSpacing = staticCompositionLocalOf { MangoSpacing() }

/**
 * Тема Mango Messenger.
 *
 * @param dynamicColor использовать Dynamic Color (Material You). Доступно с Android 12.
 *   Семантические цвета (пузыри сообщений, статусы задач) при этом НЕ подменяются
 *   обоями — иначе «выполнено» могло бы стать красным, а «просрочено» зелёным.
 */
@Composable
fun MangoTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    dynamicColor: Boolean = false,
    content: @Composable () -> Unit,
) {
    val context = LocalContext.current
    val useDark = when(rememberThemeMode()) { "dark" -> true; "light" -> false; else -> darkTheme }
    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            context.themeActivity()?.window?.let { window ->
                WindowCompat.getInsetsController(window, view).apply {
                    isAppearanceLightStatusBars = !useDark
                    isAppearanceLightNavigationBars = !useDark
                }
            }
        }
    }
    val accent = appearancePreference("accent", "blue")
    val colorScheme = when {
        (dynamicColor || accent == "dynamic") && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ->
            if (useDark) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
        else -> accentColors(accent, useDark)
    }

    val semanticColors = if (useDark) DarkSemanticColors else LightSemanticColors

    val motion = MotionLevel.resolve(appearancePreference("motion", "normal"), android.animation.ValueAnimator.areAnimatorsEnabled())
    CompositionLocalProvider(
        LocalMotion provides motion,
        LocalMangoSemanticColors provides semanticColors,
        LocalMangoSpacing provides MangoSpacing(),
    ) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = MangoTypography,
            shapes = MangoShapes,
            content = content,
        )
    }
}

private tailrec fun Context.themeActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> if (baseContext !== this) baseContext.themeActivity() else null
    else -> null
}

/** Доступ к теме Mango в дополнение к [MaterialTheme]. */
object MangoTheme {
    val semanticColors: MangoSemanticColors
        @Composable @ReadOnlyComposable
        get() = LocalMangoSemanticColors.current

    val spacing: MangoSpacing
        @Composable @ReadOnlyComposable
        get() = LocalMangoSpacing.current
}
