package com.socialnet.mobile

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import org.json.JSONObject

internal enum class ChatWallpaper(val title: String, val top: Long, val bottom: Long) {
    DEFAULT("Классика", 0, 0),
    MINT("Мята", 0xFFDBF2F5, 0xFF8BCBB2),
    LILAC("Сирень", 0xFFF5DFF0, 0xFFA9ACDE),
    DUNE("Дюны", 0xFFFFEDCB, 0xFFE5A89C),
    OCEAN("Океан", 0xFFB9DEFF, 0xFF77AACF)
}

internal enum class ChatAlerts(val title: String) {
    SYSTEM("Как в приложении"), SILENT("Без звука"), OFF("Выключены")
}

internal data class ChatPreferences(
    val wallpaper: ChatWallpaper = ChatWallpaper.DEFAULT,
    val alerts: ChatAlerts = ChatAlerts.SYSTEM,
    val preview: Boolean = true,
) {
    companion object {
        private fun prefs(context: Context, owner: Long) =
            context.getSharedPreferences("chat-style-${BuildConfig.SERVER_URL.hashCode()}-$owner", Context.MODE_PRIVATE)

        fun read(context: Context, owner: Long, chat: Long): ChatPreferences {
            val values = prefs(context, owner)
            return ChatPreferences(
                ChatWallpaper.entries.find { it.name == values.getString("$chat.background", null) } ?: ChatWallpaper.DEFAULT,
                ChatAlerts.entries.find { it.name == values.getString("$chat.alerts", null) } ?: ChatAlerts.SYSTEM,
                values.getBoolean("$chat.preview", true)
            )
        }
    }

    fun save(context: Context, owner: Long, chat: Long) {
        require(owner > 0 && chat > 0)
        prefs(context, owner).edit().putString("$chat.background", wallpaper.name)
            .putString("$chat.alerts", alerts.name).putBoolean("$chat.preview", preview).apply()
    }
}

// Keep the cursor advancing even when a chat does not request a generic alert.
internal fun JSONObject.deviceNotification(context: Context, owner: Long): NotificationItem {
    val id = optLong("conversation_id")
    val suppressed = id > 0 && ChatPreferences.read(context, owner, id).alerts != ChatAlerts.SYSTEM
    return NotificationItem(getLong("id"), optBoolean("read") || suppressed, optString("type"))
}

@Composable
internal fun ChatWallpaperView(wallpaper: ChatWallpaper, modifier: Modifier) {
    if (wallpaper == ChatWallpaper.DEFAULT) {
        ChatBackdrop(modifier)
    } else {
        val dark = MaterialTheme.colorScheme.surface.luminance() < .3f
        val gradient = Brush.linearGradient(listOf(Color(wallpaper.top), Color(wallpaper.bottom)))
        Box(modifier.background(gradient)) {
            if (dark) Box(Modifier.matchParentSize().background(Color(0xB8101C30)))
        }
    }
}

@Composable
internal fun ChatPreferencesDialog(current: ChatPreferences, close: () -> Unit, save: (ChatPreferences) -> Unit) {
    var chosen by remember(current) { mutableStateOf(current) }
    AlertDialog(onDismissRequest = close, title = { Text("Фон и уведомления") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                Text("Только для этого чата на этом устройстве", color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text("Фон · ${chosen.wallpaper.title}", Modifier.padding(top = 18.dp), style = MaterialTheme.typography.titleMedium)
                Row(Modifier.fillMaxWidth().padding(vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    ChatWallpaper.entries.forEach { item ->
                        val active = chosen.wallpaper == item
                        Box(Modifier.weight(1f).height(66.dp).clip(RoundedCornerShape(12.dp))
                            .clickable { chosen = chosen.copy(wallpaper = item) }
                            .semantics { contentDescription = item.title; selected = active }, contentAlignment = Alignment.Center) {
                            ChatWallpaperView(item, Modifier.matchParentSize())
                            if (active) Icon(Icons.Default.Check, null,
                                Modifier.background(MaterialTheme.colorScheme.primary, RoundedCornerShape(18.dp)).padding(3.dp),
                                tint = MaterialTheme.colorScheme.onPrimary)
                        }
                    }
                }
                Text("Уведомления о сообщениях", style = MaterialTheme.typography.titleMedium)
                ChatAlerts.entries.forEach { option ->
                    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).clickable { chosen = chosen.copy(alerts = option) },
                        verticalAlignment = Alignment.CenterVertically) {
                        RadioButton(chosen.alerts == option, onClick = null)
                        Text(option.title, Modifier.padding(start = 12.dp))
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Показывать отправителя и текст", Modifier.weight(1f))
                    Switch(chosen.preview, { chosen = chosen.copy(preview = it) }, enabled = chosen.alerts != ChatAlerts.OFF)
                }
                Text("Общие ограничения Android и тихие часы сохраняются.", style = MaterialTheme.typography.bodySmall)
            }
        },
        confirmButton = { TextButton({ save(chosen) }) { Text("Сохранить") } },
        dismissButton = { TextButton(close) { Text("Отмена") } })
}
