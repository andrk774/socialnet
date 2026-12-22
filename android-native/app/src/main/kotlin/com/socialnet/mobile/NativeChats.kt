package com.socialnet.mobile

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.flow.drop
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
    Box(Modifier.padding(horizontal = 16.dp)) {
        SocialTabs(listOf("Все", "Личные", "Группы", "Непрочитанные"), filter) { filter = it }
    }
    val chats = vm.chats
    val shown = remember(chats, query, filter) { filterChats(chats, query, filter) }
    LaunchedEffect(scroll) {
        snapshotFlow { query to filter }.drop(1).collect { scroll.scrollToItem(0) }
    }
    LazyColumn(state = scroll, modifier = Modifier.weight(1f).fillMaxWidth(), contentPadding = PaddingValues(bottom = 16.dp)) {
        if (shown.isEmpty() && !vm.busy) item {
            Column(Modifier.fillMaxWidth().padding(32.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(Icons.Outlined.ChatBubbleOutline, null, Modifier.size(36.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(if (query.isNotBlank()) "Ничего не найдено" else if (filter == 3) "Всё прочитано" else "Здесь пока нет чатов", style = MaterialTheme.typography.titleMedium)
                Text(if (query.isNotBlank()) "Попробуйте другое имя или текст сообщения." else "Новая беседа — по кнопке вверху.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
            }
        }
        items(shown, key = { it.id }) { chat ->
            ChatSummary(vm.api, chat, enabled = !vm.busy,
                modifier = Modifier.animateItem(placementSpec = null, fadeOutSpec = null)) { vm.open(chat) }
        }
        if (vm.chatCursor != null) item {
            TextButton(onClick = { vm.olderChats() }, enabled = !vm.busy, modifier = Modifier.fillMaxWidth()) { Text("Ещё беседы") }
        }
    }
}

@Composable
internal fun ChatSummary(
    api: SocialnetApi, chat: Chat, enabled: Boolean, modifier: Modifier = Modifier, onOpen: () -> Unit
) {
    val colors = MaterialTheme.colorScheme
    val unread = chat.unread > 0
    val title = chat.title.ifBlank { "Беседа" }
    Surface(onClick = onOpen, enabled = enabled, modifier = modifier.fillMaxWidth(), color = colors.surface) {
        Row(Modifier.padding(horizontal = 16.dp, vertical = 11.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            if (chat.kind == "direct" || (chat.avatar.isNotBlank() && chat.avatar != "null")) {
                SocialAvatar(api, chat.avatar, title, 50.dp, round = true)
            } else {
                Box(Modifier.size(50.dp).background(colors.primaryContainer, CircleShape), contentAlignment = Alignment.Center) {
                    Icon(Icons.Outlined.Group, null, tint = colors.onPrimaryContainer)
                }
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(title, Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis,
                        style = MaterialTheme.typography.titleMedium, fontWeight = if (unread) FontWeight.Bold else FontWeight.Medium)
                    Text(chatTime(chat.at), style = MaterialTheme.typography.labelMedium,
                        color = if (unread) colors.primary else colors.onSurfaceVariant)
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(chat.preview.ifBlank { if (chat.at.isBlank()) "Начните общение" else "Вложение" },
                        Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis,
                        color = if (unread) colors.onSurface else colors.onSurfaceVariant,
                        style = MaterialTheme.typography.bodyMedium)
                    if (unread) Badge(containerColor = colors.primary, contentColor = colors.onPrimary) {
                        Text(if (chat.unread > 99) "99+" else chat.unread.toString(), Modifier.padding(horizontal = 3.dp))
                    }
                }
            }
        }
    }
    HorizontalDivider(Modifier.padding(start = 78.dp, end = 16.dp), thickness = .5.dp, color = colors.outlineVariant)
}
