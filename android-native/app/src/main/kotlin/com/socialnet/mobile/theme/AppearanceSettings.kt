package com.socialnet.mobile.theme

import android.content.Context
import android.content.SharedPreferences
import android.os.Build
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp

internal fun Context.appearance() = getSharedPreferences("appearance", Context.MODE_PRIVATE)

@Composable internal fun appearancePreference(key: String, default: String): String {
    val prefs = LocalContext.current.appearance()
    fun read() = prefs.getString(key, default) ?: default
    var value by remember(prefs, key) { mutableStateOf(read()) }
    DisposableEffect(prefs, key) {
        val listener = SharedPreferences.OnSharedPreferenceChangeListener { _, changed ->
            if (changed == key || changed == null) value = read()
        }
        prefs.registerOnSharedPreferenceChangeListener(listener)
        value = read()
        onDispose { prefs.unregisterOnSharedPreferenceChangeListener(listener) }
    }
    return value
}

@Composable internal fun rememberThemeMode() = appearancePreference("theme", "system")

internal fun accentColors(key: String, dark: Boolean): ColorScheme {
    val base = if (dark) SocialDarkColors else SocialLightColors
    val (strong, soft) = when (key) {
        "plum" -> Color(0xFF733AB1) to Color(0xFFD8BAFF)
        "jade" -> Color(0xFF006953) to Color(0xFF78DDC1)
        "amber" -> Color(0xFF885100) to Color(0xFFFFD85A)
        else -> return base
    }
    val primary = if (dark) soft else strong
    val onPrimary = if (dark) Color(0xFF181820) else Color.White
    val container = androidx.compose.ui.graphics.lerp(base.surface, primary, if (dark) .16f else .10f)
    return base.copy(
        primary = primary, onPrimary = onPrimary,
        secondary = primary, onSecondary = onPrimary,
        primaryContainer = container, onPrimaryContainer = primary,
        secondaryContainer = container, onSecondaryContainer = primary,
        inversePrimary = if (dark) strong else soft,
    )
}

@Composable internal fun ThemeChoice(key: String, value: String, label: String, selected: Boolean, color: Color? = null) {
    val prefs = LocalContext.current.appearance()
    Row(Modifier.fillMaxWidth().heightIn(min = 52.dp).selectable(selected, role = Role.RadioButton) {
        prefs.edit().putString(key, value).apply()
    }, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        RadioButton(selected, onClick = null)
        if(key=="theme") {
            val size by androidx.compose.animation.core.animateDpAsState(if(selected) 26.dp else 20.dp,label="Оформление")
            Text(when(value){"dark"->"☾";"light"->"☀";else->"◐"},modifier=Modifier.width(size),color=MaterialTheme.colorScheme.primary)
        }
        Text(label, Modifier.weight(1f))
        if (color != null) Box(Modifier.size(24.dp).background(color, CircleShape))
    }
}

@Composable fun AppearanceSettings() {
    val mode = rememberThemeMode()
    val accent = appearancePreference("accent", "blue")
    Text("Оформление", style = MaterialTheme.typography.titleLarge)
    listOf("system" to "Как в системе", "light" to "Светлая", "dark" to "Тёмная").forEach { (key, label) ->
        ThemeChoice("theme", key, label, mode == key)
    }
    Text("Цвет интерфейса", style = MaterialTheme.typography.titleMedium)
    listOf("blue" to "Синий", "plum" to "Сирень", "jade" to "Нефрит", "amber" to "Янтарь").forEach { (key, label) ->
        ThemeChoice("accent", key, label, accent == key, accentColors(key, false).primary)
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        ThemeChoice("accent", "dynamic", "Цвета из обоев Android", accent == "dynamic",
            dynamicLightColorScheme(LocalContext.current).primary)
    }
    if (accent == "amber") DiamondThemePreview()
    Text("Анимации", style = MaterialTheme.typography.titleMedium)
    Text("Переходы, значки навигации и эффекты плеера. Системное отключение анимации имеет приоритет.",
        style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    val motion = MotionLevel.resolve(appearancePreference("motion", "normal"), true)
    MotionLevel.entries.forEach { level ->
        ThemeChoice("motion", level.key, level.title, motion == level)
    }
}
