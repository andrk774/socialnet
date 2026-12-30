package com.socialnet.mobile

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.NotificationsNone
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.*
import androidx.compose.runtime.*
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
    onCreatePost: () -> Unit,
    onNewAssistantDialog: () -> Unit = {},
    assistantCanStartNewDialog: Boolean = false,
) {
    val home = tab == "Главная" && directory.isBlank()
    val chats = tab == "Чаты" && directory.isBlank()
    val context = androidx.compose.ui.platform.LocalContext.current
    val openBots = {
        val link = android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse("https://mangoecosystem.ru/bots/chat"))
        try { context.startActivity(link) }
        catch (_: android.content.ActivityNotFoundException) {
            android.widget.Toast.makeText(context, "Установите браузер для открытия помощников", android.widget.Toast.LENGTH_SHORT).show()
        }
    }
    var assistantHelp by remember(directory) { mutableStateOf(false) }
    Box {
    TopAppBar(
        colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.surface),
        navigationIcon = {
            if (directory.isNotBlank()) IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Назад в меню")
            }
        },
        title = {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(if (directory == "assistant") 4.dp else 10.dp)) {
                if (home) Box(
                    Modifier.size(32.dp).background(MaterialTheme.colorScheme.primary, RoundedCornerShape(10.dp)),
                    contentAlignment = Alignment.Center,
                ) { Text("S", color = MaterialTheme.colorScheme.onPrimary, fontWeight = FontWeight.Bold) }
                Text(
                    when (directory) {
                        "calls" -> "Звонки"
                        "ideas" -> "Идеи"
                        "studio" -> "Кабинет автора"
                        "assistant" -> "ИИ-ассистент"
                        "nearby" -> "Люди рядом"
                        "notifications" -> "Уведомления"
                        "videos" -> "Видео"
                        "communities" -> "Сообщества"
                        "friends" -> "Люди"
                        else -> if (home) "Главная" else if (chats) "Сообщения" else tab
                    },
                    modifier = if (directory == "assistant") Modifier.weight(1f, fill = false) else Modifier,
                    maxLines = 1, overflow = TextOverflow.Ellipsis,
                    style = if (directory.isBlank()) MaterialTheme.typography.headlineSmall else MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                )
                if (directory == "assistant") IconButton(onClick = { assistantHelp = true }) {
                    Icon(Icons.Outlined.ErrorOutline, "О возможностях ассистента", tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
                }
            }
        },
        actions = {
            if (directory == "assistant") TextButton(enabled = assistantCanStartNewDialog, onClick = onNewAssistantDialog) {
                Text("Новый диалог", style = MaterialTheme.typography.labelMedium, maxLines = 1)
            }
            if (home) {
                IconButton(onClick = onCreatePost) {
                    Icon(Icons.Outlined.Add, "Создать пост", tint = MaterialTheme.colorScheme.primary)
                }
                IconButton(onClick = onSearch) { Icon(Icons.Outlined.Search, "Поиск") }
                IconButton(onClick = onNotifications) { Icon(Icons.Outlined.NotificationsNone, "Уведомления") }
            }
            if (chats) TextButton(onClick = openBots) { Text("Боты") }
            if (chats) IconButton(onClick = onCreateChat) { Icon(Icons.Outlined.Edit, "Новая беседа") }
        },
    )
    HeaderLights(Modifier.fillMaxWidth().statusBarsPadding().height(15.dp))
    }
    if (assistantHelp) AlertDialog(
        onDismissRequest = { assistantHelp = false },
        dismissButton = { TextButton(onClick = { assistantHelp = false; openBots() }) { Text("Открыть ботов в браузере") } },
        icon = { Icon(Icons.Outlined.ErrorOutline, null, tint = MaterialTheme.colorScheme.primary) },
        title = { Text("Что умеет ассистент") },
        text = { Text("Помогу написать публикацию, подобрать подпись или подготовить вопросы. Выберите задачу или напишите свой запрос.\n\nЗапрос и контекст этого диалога отправляются настроенному ИИ-провайдеру.") },
        confirmButton = { TextButton(onClick = { assistantHelp = false }) { Text("Понятно") } },
    )
}
