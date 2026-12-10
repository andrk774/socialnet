package com.socialnet.mobile

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.NotificationsNone
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

@OptIn(ExperimentalMaterial3Api::class)
@Composable internal fun SocialAppBar(
    tab: String,
    directory: String,
    onBack: () -> Unit,
    onSearch: () -> Unit,
    onNotifications: () -> Unit,
    onCreateChat: () -> Unit,
) {
    val home = tab == "Главная" && directory.isBlank()
    val chats = tab == "Чаты" && directory.isBlank()
    TopAppBar(
        colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.surface),
        navigationIcon = {
            if (directory.isNotBlank()) IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Назад в меню")
            }
        },
        title = {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (home) Box(
                    Modifier.size(32.dp).background(MaterialTheme.colorScheme.primary, RoundedCornerShape(10.dp)),
                    contentAlignment = Alignment.Center,
                ) { Text("S", color = MaterialTheme.colorScheme.onPrimary, fontWeight = FontWeight.Bold) }
                Text(
                    when (directory) {
                        "assistant" -> "ИИ-ассистент"
                        "nearby" -> "Люди рядом"
                        "notifications" -> "Уведомления"
                        "music" -> "Музыка"
                        "videos" -> "Видео"
                        "communities" -> "Сообщества"
                        "friends" -> "Люди"
                        else -> if (home) "Главная" else if (chats) "Сообщения" else tab
                    },
                    maxLines = 1, overflow = TextOverflow.Ellipsis,
                    style = if (directory.isBlank()) MaterialTheme.typography.headlineSmall else MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                )
            }
        },
        actions = {
            if (home) {
                IconButton(onClick = onSearch) { Icon(Icons.Outlined.Search, "Поиск") }
                IconButton(onClick = onNotifications) { Icon(Icons.Outlined.NotificationsNone, "Уведомления") }
            }
            if (chats) IconButton(onClick = onCreateChat) { Icon(Icons.Outlined.Edit, "Новая беседа") }
        },
    )
}
