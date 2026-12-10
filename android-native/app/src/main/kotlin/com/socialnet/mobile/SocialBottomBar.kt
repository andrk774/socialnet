package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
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
                    alwaysShowLabel = false,
                    modifier = Modifier.semantics { contentDescription = label },
                    colors = NavigationBarItemDefaults.colors(
                        indicatorColor = Color.Transparent,
                        selectedIconColor = MaterialTheme.colorScheme.onSurface,
                        selectedTextColor = MaterialTheme.colorScheme.primary,
                        unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
                        unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant,
                    ),
                    icon = {
                        BadgedBox(badge = {
                            if (label == "Чаты" && unread > 0) Badge(containerColor = Color(0xFFFF3347), contentColor = Color.White) {
                                Text(if (unread > 99) "99+" else unread.toString())
                            }
                        }) { Icon(SocialNavigationIcons.get(icon, active), null, Modifier.size(28.dp)) }
                    },
                )
            }
        }
    }
}
