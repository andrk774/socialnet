package com.socialnet.mobile

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.webrtc.PeerConnection.PeerConnectionState
import java.util.UUID

@Composable
internal fun RoomPanel(room: NativeRoom, media: NativeRtc) {
    val me = room.mine ?: return
    var panel by remember(me.zone) { mutableStateOf(false) }
    var end by remember { mutableStateOf(false) }
    var hostActions by remember { mutableStateOf(false) }
    if (panel) key(me.zone) { RoomChat(room) { panel = false } }
    if (end) AlertDialog(onDismissRequest = { end = false },
        title = { Text("Завершить звонок для всех?") },
        text = { Text("После завершения участники не смогут вернуться в эту комнату.") },
        confirmButton = { TextButton(onClick = { end = false; room.endForAll() }) { Text("Завершить") } },
        dismissButton = { TextButton(onClick = { end = false }) { Text("Отмена") } })
    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), verticalAlignment = Alignment.CenterVertically) {
            Text("${room.zone} · ${room.people.size + 1}", Modifier.padding(end = 12.dp))
            IconButton(onClick = { panel = true }) { Icon(Icons.Outlined.ChatBubbleOutline, "Чат зала") }
            IconButton(onClick = room::raiseHand) {
                Icon(Icons.Outlined.PanTool, if (me.hand) "Опустить руку" else "Поднять руку",
                    tint = if (me.hand) Color(0xFFFFCE68) else Color.White)
            }
            if (room.host) Box {
                IconButton(onClick = { hostActions = true }) { Icon(Icons.Outlined.MoreHoriz, "Управление комнатой") }
                SocialDropdownMenu(hostActions, { hostActions = false }) {
                    SocialDropdownMenuItem(text = { Text("Выключить все микрофоны") },
                        onClick = { hostActions = false; room.muteAll() })
                    SocialDropdownMenuItem(text = { Text("Завершить для всех") },
                        onClick = { hostActions = false; end = true })
                }
            }
        }
        if (room.message.isNotBlank()) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(room.message, Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
                IconButton(onClick = { room.message = "" }) { Icon(Icons.Outlined.Close, "Скрыть") }
            }
        }
        if (room.people.isEmpty()) Text("Ожидаем других участников", style = MaterialTheme.typography.bodyMedium)
        LazyVerticalGrid(columns = GridCells.Adaptive(142.dp), modifier = Modifier.weight(1f),
            horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(room.people + me, key = { it.client }) { person ->
                val self = person.client == me.client
                val peer = room.peers[person.client]
                val connected = self || peer?.state == PeerConnectionState.CONNECTED
                val camera = if (self) media.cameraOn else person.camera && peer?.link?.hasRemote == true
                val name = if (self) "Вы" else person.name
                Column(Modifier.fillMaxWidth().background(Color(0xFF223550), RoundedCornerShape(14.dp)).padding(6.dp)) {
                    Box(Modifier.fillMaxWidth().aspectRatio(1.32f), contentAlignment = Alignment.Center) {
                        if (self && media.sharing) {
                            Icon(Icons.Outlined.ScreenShare, "Вы показываете экран", Modifier.size(36.dp))
                        } else if (camera && connected) {
                            key(peer?.key) { CallSurface(media, self, Modifier.fillMaxSize(), peer?.link?.remote) }
                        } else Text(if (connected) name.take(1).uppercase() else "Соединяем…",
                            style = if (connected) MaterialTheme.typography.headlineMedium else MaterialTheme.typography.bodySmall)
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        if (person.hand) Icon(Icons.Outlined.PanTool, "Рука поднята", Modifier.size(16.dp), tint = Color(0xFFFFCE68))
                        if (if (self) media.muted else !person.mic) Icon(Icons.Outlined.MicOff, "Без звука", Modifier.size(16.dp))
                        Text(name, Modifier.padding(start = 4.dp), maxLines = 1, overflow = TextOverflow.Ellipsis,
                            style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
    }
}

@Composable
private fun RoomChat(room: NativeRoom, onClose: () -> Unit) {
    val scope = rememberCoroutineScope()
    var draft by remember { mutableStateOf("") }
    var sending by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    val nonce = remember(draft) { UUID.randomUUID().toString() }
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(Modifier.fillMaxSize()) {
            Column(Modifier.safeDrawingPadding().imePadding().padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(room.zone, Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
                    IconButton(onClick = onClose) { Icon(Icons.Outlined.Close, "Закрыть чат") }
                }
                LazyColumn(Modifier.weight(1f), reverseLayout = true, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (room.chat.isEmpty()) item { Text("Здесь пока нет сообщений") }
                    items(room.chat.asReversed(), key = { it.id }) { message ->
                        Column {
                            Text(message.name, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                            Text(message.text)
                        }
                    }
                }
                if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SocialTextField(draft, { draft = it.withinLimit(2000) }, modifier = Modifier.weight(1f),
                        enabled = !sending, maxLines = 4, label = { Text("Сообщение участникам зала") })
                    IconButton(enabled = draft.isNotBlank() && !sending, onClick = {
                        sending = true
                        error = ""
                        scope.launch {
                            try {
                                room.send(draft, nonce)
                                draft = ""
                            } catch (e: CancellationException) {
                                throw e
                            } catch (_: Exception) {
                                error = "Не удалось отправить сообщение. Попробуйте снова."
                            } finally {
                                sending = false
                            }
                        }
                    }) { Icon(Icons.Outlined.Send, "Отправить") }
                }
            }
        }
    }
}
