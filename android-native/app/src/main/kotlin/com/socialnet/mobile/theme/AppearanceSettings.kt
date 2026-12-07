package com.socialnet.mobile.theme

import android.content.Context
import android.content.SharedPreferences
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp

@Composable internal fun rememberThemeMode(): String {
    val context=LocalContext.current
    val prefs=remember(context){context.getSharedPreferences("appearance",Context.MODE_PRIVATE)}
    var mode by remember(prefs){mutableStateOf(prefs.getString("theme","system") ?: "system")}
    DisposableEffect(prefs) {
        val listener=SharedPreferences.OnSharedPreferenceChangeListener { _,key -> if(key=="theme")mode=prefs.getString("theme","system") ?: "system" }
        prefs.registerOnSharedPreferenceChangeListener(listener)
        onDispose {prefs.unregisterOnSharedPreferenceChangeListener(listener)}
    }
    return mode
}

@Composable fun AppearanceSettings() {
    val context=LocalContext.current
    val mode=rememberThemeMode()
    Text("Оформление",style=MaterialTheme.typography.titleLarge)
    DiamondThemePreview()
    listOf("system" to "Как в системе", "light" to "Светлая", "dark" to "Тёмная · Графит и бриллиант").forEach { (key,label) ->
        fun select(){context.getSharedPreferences("appearance",Context.MODE_PRIVATE).edit().putString("theme",key).apply()}
        Row(Modifier.fillMaxWidth().heightIn(min=56.dp).clickable(onClick=::select),verticalAlignment=Alignment.CenterVertically) {
            RadioButton(selected=mode==key,onClick=::select)
            Text(label,Modifier.weight(1f))
        }
    }
}
