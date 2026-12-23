package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.socialnet.mobile.theme.appearance
import com.socialnet.mobile.theme.appearancePreference

@Composable private fun tabs() = parseTabs(appearancePreference("tabs", ""))

@Composable private fun TabIcon(label: String, active: Boolean, unread: Int) {
    val icon = when (label) {
        "Главная" -> SocialNavigationIcons.get("Home", active)
        "Поиск" -> SocialNavigationIcons.get("Search", active)
        "Чаты" -> SocialNavigationIcons.get("Chats", active)
        "Клипы" -> SocialNavigationIcons.get("Clips", active)
        "Друзья" -> Icons.Outlined.People
        "Уведомления" -> Icons.Outlined.Notifications
        "Музыка" -> Icons.Outlined.MusicNote
        else -> SocialNavigationIcons.get("Menu", active)
    }
    val size by androidx.compose.animation.core.animateDpAsState(if (active) 26.dp else 24.dp, label = "Раздел")
    BadgedBox(badge = {
        if (label == "Чаты" && unread > 0) Badge(containerColor = Color(0xFFFF3347), contentColor = Color.White) {
            Text(if (unread > 99) "99+" else unread.toString())
        }
    }) { Icon(icon, null, Modifier.size(size)) }
}

@Composable
private fun DestinationLabel(label: String, active: Boolean) {
    val caption = if (label == "Уведомления") "Новые" else label
    Text(caption, maxLines = 1, softWrap = false,
        overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
        style = MaterialTheme.typography.labelSmall,
        fontWeight = if (active) androidx.compose.ui.text.font.FontWeight.Bold else null)
}

@Composable internal fun SocialBottomBar(selected: String, unread: Int, onSelect: (String) -> Unit) {
    Column {
        HorizontalDivider(thickness = .5.dp, color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = .65f))
        NavigationBar(containerColor = MaterialTheme.colorScheme.surface, tonalElevation = 0.dp) {
            tabs().forEach { label ->
                NavigationBarItem(
                    selected = selected == label, onClick = { onSelect(label) },
                    modifier = Modifier.semantics { contentDescription = label },
                    label = { DestinationLabel(label, selected == label) },
                    colors = NavigationBarItemDefaults.colors(
                        indicatorColor = MaterialTheme.colorScheme.primaryContainer,
                        selectedIconColor = MaterialTheme.colorScheme.onPrimaryContainer,
                        selectedTextColor = MaterialTheme.colorScheme.primary,
                        unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
                    ),
                    icon = { TabIcon(label, selected == label, unread) },
                )
            }
        }
    }
}

@Composable internal fun SocialRail(selected: String, unread: Int, onSelect: (String) -> Unit) {
    NavigationRail {
        tabs().forEach { label ->
            NavigationRailItem(
                selected = selected == label, onClick = { onSelect(label) },
                modifier = Modifier.semantics { contentDescription = label },
                icon = { TabIcon(label, selected == label, unread) },
                label = { DestinationLabel(label, selected == label) },
            )
        }
    }
}

@Composable internal fun PanelSettings() {
    val prefs = LocalContext.current.appearance()
    val items = tabs()
    fun save(next: List<String>) { prefs.edit().putString("tabs", next.joinToString("|")).apply() }
    fun swap(from: Int, to: Int) {
        if (to in items.indices) save(items.toMutableList().apply { this[from] = items[to]; this[to] = items[from] })
    }
    Text("Панель навигации", style = MaterialTheme.typography.titleLarge, modifier = Modifier.padding(top = 16.dp))
    Text("Измените порядок разделов или замените две кнопки. На большом экране панель появится слева.",
        style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    items.forEachIndexed { index, label ->
        key(label) {
            Row(Modifier.fillMaxWidth().heightIn(min = 52.dp), verticalAlignment = Alignment.CenterVertically) {
                TabIcon(label, false, 0)
                Text(label, Modifier.weight(1f).padding(start = 10.dp))
                if (label !in fixedTabs) Box {
                    var open by remember { mutableStateOf(false) }
                    IconButton(onClick = { open = true }) { Icon(Icons.Outlined.SwapHoriz, "Заменить $label") }
                    SocialDropdownMenu(expanded = open, onDismissRequest = { open = false }) {
                        (mainDestinations - items.toSet()).forEach { choice ->
                            SocialDropdownMenuItem(text = { Text(choice) }, onClick = {
                                open = false
                                save(items.toMutableList().apply { this[index] = choice })
                            })
                        }
                    }
                }
                IconButton(onClick = { swap(index, index - 1) }, enabled = index > 0) {
                    Icon(Icons.Outlined.ArrowUpward, "$label выше")
                }
                IconButton(onClick = { swap(index, index + 1) }, enabled = index < items.lastIndex) {
                    Icon(Icons.Outlined.ArrowDownward, "$label ниже")
                }
            }
        }
    }
    TextButton(onClick = { save(defaultTabs) }, enabled = items != defaultTabs) { Text("Восстановить порядок") }
}
