package com.socialnet.mobile

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

internal fun chatTime(at: String, today: LocalDate = LocalDate.now()): String = runCatching {
    val time = Instant.parse(at).atZone(ZoneId.systemDefault())
    when (time.toLocalDate()) {
        today -> time.format(DateTimeFormatter.ofPattern("HH:mm"))
        today.minusDays(1) -> "Вчера"
        else -> time.format(DateTimeFormatter.ofPattern("dd.MM"))
    }
}.getOrDefault("")

internal fun filterChats(chats: List<Chat>, query: String, filter: Int): List<Chat> = chats.filter {
    (it.title + " " + it.preview).contains(query.trim(), ignoreCase = true) && when (filter) {
        1 -> it.kind == "direct"
        2 -> it.kind != "direct"
        3 -> it.unread > 0
        else -> true
    }
}

@Composable fun ColumnScope.ChatContent(vm: MobileModel, onAttach: () -> Unit) {
    var important by remember { mutableStateOf(false) }
    if (important) ChatMessageSearch(vm, onClose = { important = false }, important = true)
    var messageSearch by remember { mutableStateOf(false) }
    // These belong to the list, not the selected conversation: preserve them on Back.
    var query by rememberSaveable { mutableStateOf("") }
    var filter by rememberSaveable { mutableIntStateOf(0) }
    val scroll = rememberLazyListState()
    var menu by remember { mutableStateOf(false) }
    if (messageSearch) ChatMessageSearch(vm, onClose = { messageSearch = false })
    if (vm.selected != null) {
        ChatConversation(vm, onAttach)
        return
    }
    Row(Modifier.padding(start = 16.dp, end = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        SocialSearch(query, { query = it }, "Поиск чатов", Modifier.weight(1f))
        Box {
            IconButton(onClick = { menu = true }) { Icon(Icons.Outlined.MoreHoriz, "Действия со списком чатов") }
            SocialDropdownMenu(menu, { menu = false }) {
                SocialDropdownMenuItem(text = { Text(stringResource(R.string.stars_title)) }, leadingIcon = { Icon(Icons.Outlined.Star, null) }, onClick = { menu = false; important = true })
                SocialDropdownMenuItem(text = { Text("Поиск по всей переписке") }, leadingIcon = { Icon(Icons.Outlined.Search, null) }, onClick = { menu = false; messageSearch = true })
                SocialDropdownMenuItem(text = { Text("Обновить") }, leadingIcon = { Icon(Icons.Outlined.Refresh, null) }, enabled = !vm.busy && !vm.syncing, onClick = { menu = false; vm.refresh() })
            }
        }
    }
    SocialTabs(listOf("Все", "Личные", "Группы", "Непрочитанные"), filter) { filter = it }
    val shown = filterChats(vm.chats, query, filter)
    LazyColumn(state = scroll, modifier = Modifier.weight(1f).fillMaxWidth(), contentPadding = PaddingValues(bottom = 16.dp)) {
        if (shown.isEmpty() && !vm.busy) item {
            Column(Modifier.fillMaxWidth().padding(32.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(Icons.Outlined.ChatBubbleOutline, null, Modifier.size(36.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(if (query.isNotBlank()) "Ничего не найдено" else if (filter == 3) "Всё прочитано" else "Здесь пока нет чатов", style = MaterialTheme.typography.titleMedium)
                Text(if (query.isNotBlank()) "Попробуйте другое имя или текст сообщения." else "Новая беседа — по кнопке вверху.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
            }
        }
        items(shown, key = { it.id }) { chat ->
            Surface(onClick = { vm.open(chat) }, enabled = !vm.busy, color = MaterialTheme.colorScheme.surface) {
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    if (chat.avatar.isNotBlank() && chat.avatar != "null") RemoteArtwork(vm.api, chat.avatar, Modifier.size(56.dp).clip(CircleShape))
                    else Box(Modifier.size(56.dp).background(MaterialTheme.colorScheme.primaryContainer, CircleShape), contentAlignment = Alignment.Center) {
                        if (chat.kind != "direct") Icon(Icons.Outlined.Group, null, tint = MaterialTheme.colorScheme.primary)
                        else Text(chat.title.take(1).uppercase(), style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.primary)
                    }
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(chat.title, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.titleMedium)
                        Text(chat.preview.ifBlank { if (chat.at.isBlank()) "Начните общение" else "Вложение" }, maxLines = 1, overflow = TextOverflow.Ellipsis, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
                    }
                    Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(chatTime(chat.at), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        if (chat.unread > 0) Badge(containerColor = MaterialTheme.colorScheme.primary) { Text(if (chat.unread > 99) "99+" else chat.unread.toString(), Modifier.padding(horizontal = 3.dp)) }
                    }
                }
            }
            HorizontalDivider(Modifier.padding(start = 84.dp, end = 16.dp), thickness = .5.dp, color = MaterialTheme.colorScheme.outlineVariant)
        }
        if (vm.chatCursor != null) item {
            TextButton(onClick = { vm.olderChats() }, enabled = !vm.busy, modifier = Modifier.fillMaxWidth()) { Text("Ещё беседы") }
        }
    }
}
