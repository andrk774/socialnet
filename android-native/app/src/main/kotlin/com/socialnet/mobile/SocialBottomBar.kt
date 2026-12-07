package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/** Keep the established five destinations in their original order and slots. */
@Composable internal fun SocialBottomBar(selected: String, unread: Int, onSelect: (String) -> Unit) {
    val tabs = listOf(
        Triple("Главная", "Home", "Главная"),
        Triple("Поиск", "Search", "Поиск бесед"),
        Triple("Чаты", "Chats", "Сообщения"),
        Triple("Клипы", "Clips", "Клипы"),
        Triple("Меню", "Menu", "Меню"),
    )
    Column {
        HorizontalDivider(thickness = .5.dp, color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = .65f))
        NavigationBar(containerColor = MaterialTheme.colorScheme.surface, tonalElevation = 0.dp) {
            tabs.forEach { (label, icon, description) ->
                val active = selected == label
                NavigationBarItem(
                    selected = active,
                    onClick = { onSelect(label) },
                    alwaysShowLabel = true,
                    colors = NavigationBarItemDefaults.colors(
                        indicatorColor = MaterialTheme.colorScheme.primaryContainer,
                        selectedIconColor = MaterialTheme.colorScheme.primary,
                        selectedTextColor = MaterialTheme.colorScheme.primary,
                        unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
                        unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant,
                    ),
                    label = { Text(label, style = MaterialTheme.typography.labelMedium, fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium, maxLines = 1) },
                    icon = {
                        BadgedBox(badge = {
                            if (label == "Чаты" && unread > 0) Badge(containerColor = MaterialTheme.colorScheme.primary, contentColor = MaterialTheme.colorScheme.onPrimary) {
                                Text(if (unread > 99) "99+" else unread.toString())
                            }
                        }) { Icon(SocialNavigationIcons.get(icon, active), description, Modifier.size(26.dp)) }
                    },
                )
            }
        }
    }
}
