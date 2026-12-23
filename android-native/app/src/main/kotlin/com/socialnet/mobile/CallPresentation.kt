package com.socialnet.mobile

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.CallReceived
import androidx.compose.material.icons.automirrored.outlined.CallMade
import androidx.compose.material.icons.automirrored.outlined.CallMissed
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

@Composable
internal fun RecentCall(
    api: SocialnetApi, call: CallRecord, owner: Long, modifier: Modifier = Modifier, dial: (Boolean) -> Unit
) {
    val incoming = call.callee == owner
    val missed = incoming && call.status == "missed"
    val title = call.peer.name
    val label = when (call.status) {
        "ringing" -> "Вызов"
        "active" -> "Разговор"
        "declined" -> "Отклонён"
        "missed" -> if (incoming) "Пропущен" else "Нет ответа"
        else -> if (incoming) "Входящий" else "Исходящий"
    }
    val colors = MaterialTheme.colorScheme
    val accent = if (missed) colors.error else colors.primary
    val stamp = chatTime(call.date)
    Row(modifier.fillMaxWidth().padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        SocialAvatar(api, call.peer.avatar, title)
        Column(Modifier.weight(1f).padding(horizontal = 10.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Icon(when {
                    missed -> Icons.AutoMirrored.Outlined.CallMissed
                    incoming -> Icons.AutoMirrored.Outlined.CallReceived
                    else -> Icons.AutoMirrored.Outlined.CallMade
                }, null, Modifier.size(16.dp), tint = accent)
                Text(label, style = MaterialTheme.typography.bodySmall,
                    color = if (missed) colors.error else colors.onSurfaceVariant)
            }
            Text(listOf(if (call.video) "Видео" else "Аудио", stamp).filter { it.isNotEmpty() }.joinToString(" · "),
                style = MaterialTheme.typography.bodySmall, color = colors.onSurfaceVariant)
        }
        IconButton(onClick = { dial(false) }) { Icon(Icons.Outlined.Call, "Позвонить · $title", tint = colors.primary) }
        IconButton(onClick = { dial(true) }) { Icon(Icons.Outlined.Videocam, "Видеозвонок · $title", tint = colors.primary) }
    }
    HorizontalDivider(Modifier.padding(start = 54.dp), thickness = .5.dp, color = colors.outlineVariant)
}

@Composable
internal fun CallStage(
    name: String, status: String, video: Boolean, interrupted: Boolean,
    controls: @Composable () -> Unit, media: @Composable BoxScope.() -> Unit
) {
    // The video stage always has light controls, even with a light app theme.
    val gradient = Brush.verticalGradient(listOf(Color(0xFF24436C), Color(0xFF152641), Color(0xFF0D1628)))
    Surface(Modifier.fillMaxSize(), color = Color(0xFF0D1628), contentColor = Color.White) {
        BoxWithConstraints(Modifier.background(gradient).safeDrawingPadding()) {
            val compact = maxHeight < 420.dp
            val pad = if (compact) 6.dp else 16.dp
            Column(Modifier.fillMaxSize().padding(horizontal = 12.dp, vertical = pad),
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(pad)) {
                Text(name, style = if (compact) MaterialTheme.typography.titleMedium else MaterialTheme.typography.headlineSmall,
                    textAlign = TextAlign.Center, maxLines = if (compact) 1 else 2, overflow = TextOverflow.Ellipsis)
                Surface(color = Color.White.copy(alpha = .1f), shape = MaterialTheme.shapes.medium, contentColor = Color.White) {
                    Row(Modifier.padding(horizontal = 14.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(if (video) Icons.Outlined.Videocam else Icons.Outlined.Call, null, Modifier.size(18.dp))
                        Text(if (interrupted) "Обновляем статус звонка…" else status,
                            style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center)
                    }
                }
                Box(Modifier.fillMaxWidth().weight(1f), contentAlignment = Alignment.Center, content = media)
                controls()
            }
        }
    }
}

@Composable
internal fun IncomingActions(reject: () -> Unit, accept: () -> Unit) {
    @Composable fun RowScope.action(answer: Boolean) {
        val label = if (answer) "Принять" else "Отклонить"
        Column(Modifier.weight(1f).clip(MaterialTheme.shapes.medium)
            .clickable(role = Role.Button, onClick = if (answer) accept else reject)
            .semantics { contentDescription = label }.padding(vertical = 4.dp),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Box(Modifier.size(60.dp).background(if (answer) Color(0xFF087957) else Color(0xFFC93644), CircleShape),
                contentAlignment = Alignment.Center) {
                Icon(if (answer) Icons.Outlined.Call else Icons.Outlined.CallEnd, null, Modifier.size(28.dp), tint = Color.White)
            }
            Text(label, Modifier.clearAndSetSemantics {}, style = MaterialTheme.typography.labelLarge, textAlign = TextAlign.Center)
        }
    }
    Row(Modifier.widthIn(max = 360.dp).fillMaxWidth(), horizontalArrangement = Arrangement.Center) {
        action(false)
        action(true)
    }
}
