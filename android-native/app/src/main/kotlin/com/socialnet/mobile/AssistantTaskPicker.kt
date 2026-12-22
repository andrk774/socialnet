package com.socialnet.mobile

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun AssistantTaskPicker(selected: String, enabled: Boolean, onHealth: () -> Unit, onSelect: (String, String) -> Unit) {
    var expanded by remember { mutableStateOf(false) }
    val colors = MaterialTheme.colorScheme
    val icons = listOf(Icons.Outlined.EditNote, Icons.Outlined.PhotoCamera,
        Icons.Outlined.Assignment, Icons.Outlined.QuestionAnswer,
        Icons.Outlined.SentimentSatisfiedAlt, Icons.Outlined.Interests,
        Icons.Outlined.Edit, Icons.Outlined.Translate, Icons.Outlined.ShortText, Icons.Outlined.TableChart,
        Icons.Outlined.Event, Icons.Outlined.Code)
    val descriptions = listOf("Текст для вашей ленты", "Слова к яркому моменту",
        "Вопросы для формы", "Идеи для обсуждения", "Настроение в одной строке", "Темы для общения",
        "Грамматика и стиль", "Текст на другом языке", "Главное из текста",
        "Различия и выводы по строкам", "Этапы и сроки", "Объяснение и примеры тестов")
    ExposedDropdownMenuBox(expanded = expanded, onExpandedChange = { if (enabled) expanded = it }) {
        SocialTextField(value = selected, onValueChange = {}, readOnly = true, enabled = enabled,
            label = { Text("Задача") }, placeholder = { Text("Выберите задачу") }, singleLine = true,
            leadingIcon = { Icon(Icons.Outlined.AutoAwesome, null, tint = colors.primary) },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expanded) },
            modifier = Modifier.fillMaxWidth().menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable, enabled = enabled))
        ExposedDropdownMenu(expanded = expanded, onDismissRequest = { expanded = false },
            modifier = Modifier.heightIn(max = 420.dp), shape = RoundedCornerShape(24.dp),
            containerColor = colors.surfaceContainerHigh, tonalElevation = 0.dp, shadowElevation = 8.dp,
            border = BorderStroke(1.dp, colors.outlineVariant.copy(alpha = .5f))) {
            Text("Что подготовить", Modifier.padding(horizontal = 20.dp, vertical = 10.dp),
                style = MaterialTheme.typography.labelLarge, color = colors.onSurfaceVariant)
            DropdownMenuItem(
                modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp).clip(RoundedCornerShape(16.dp)),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
                leadingIcon = { Box(Modifier.size(40.dp).background(colors.tertiaryContainer, RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) {
                    Icon(Icons.Outlined.FavoriteBorder, null, Modifier.size(22.dp), tint = colors.onTertiaryContainer)
                } },
                text = { Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text("Здоровье и активность", style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
                    Text("Samsung Health и Google Fit", style = MaterialTheme.typography.bodySmall, color = colors.onSurfaceVariant)
                } },
                onClick = { expanded = false; onHealth() })
            HorizontalDivider(Modifier.padding(horizontal = 20.dp, vertical = 6.dp), color = colors.outlineVariant.copy(alpha = .5f))
            assistantSuggestions.forEachIndexed { index, (title, prompt) ->
                val active = title == selected
                DropdownMenuItem(
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .background(if (active) colors.primaryContainer.copy(alpha = .5f) else Color.Transparent),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
                    leadingIcon = {
                        Box(Modifier.size(40.dp).background(colors.primaryContainer, RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) {
                            Icon(icons[index], null, Modifier.size(22.dp), tint = colors.onPrimaryContainer)
                        }
                    },
                    text = {
                        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
                            Text(descriptions[index], style = MaterialTheme.typography.bodySmall, color = colors.onSurfaceVariant)
                        }
                    },
                    trailingIcon = if (active) ({ Icon(Icons.Outlined.Check, null, Modifier.size(20.dp), tint = colors.primary) }) else null,
                    onClick = { expanded = false; onSelect(title, prompt) },
                )
            }
        }
    }
}
