package com.socialnet.mobile

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

private data class StoryIdea(
    val title: String,
    val hint: String,
    val icon: ImageVector,
    val accent: Color,
    val background: Color,
)

private val storyIdeas = listOf(
    StoryIdea("Мой день", "Сохраните момент, который сделал этот день особенным.", Icons.Default.WbSunny, Color(0xFFFFD58A), Color(0xFF453625)),
    StoryIdea("Любимое место", "Покажите уголок, куда хочется возвращаться.", Icons.Default.Place, Color(0xFF99E0C3), Color(0xFF203F3D)),
    StoryIdea("Маленькая радость", "Кофе, прогулка или встреча — что подняло настроение?", Icons.Default.Favorite, Color(0xFFFFB3CB), Color(0xFF472D43)),
    StoryIdea("За кадром", "Поделитесь процессом: как рождается ваше дело или увлечение.", Icons.Default.CameraAlt, Color(0xFFAACDFF), Color(0xFF233C5B)),
    StoryIdea("Моя находка", "Книга, блюдо или новая идея, которую хочется посоветовать.", Icons.Default.AutoAwesome, Color(0xFFD5BFFF), Color(0xFF3A3056)),
    StoryIdea("Вопрос друзьям", "Добавьте фото и спросите: а что выбрали бы вы?", Icons.Default.ChatBubbleOutline, Color(0xFF9DDDEB), Color(0xFF203C48)),
)

@Composable
internal fun StoryIdeas(enabled: Boolean, onChoose: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("С чего начнём?", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, color = Color.White)
        Text("Выберите настроение для истории. Затем добавьте фото и свою подпись.", style = MaterialTheme.typography.bodyMedium, color = Color(0xFFB7C4D8))
    }
    storyIdeas.forEach { idea ->
        Card(
            onClick = { onChoose(idea.title) },
            enabled = enabled,
            shape = RoundedCornerShape(24.dp),
            colors = CardDefaults.cardColors(containerColor = idea.background, contentColor = Color.White),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                Modifier.background(Brush.horizontalGradient(listOf(idea.background, Color(0xFF182231)))).padding(18.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Surface(shape = RoundedCornerShape(16.dp), color = idea.accent.copy(alpha = .12f)) {
                    Icon(idea.icon, null, Modifier.padding(12.dp).size(26.dp), tint = idea.accent)
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Text(idea.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, color = Color.White)
                    Text(idea.hint, style = MaterialTheme.typography.bodySmall, color = Color(0xFFCAD4E3))
                    Text("Выбрать идею", style = MaterialTheme.typography.labelMedium, color = idea.accent, modifier = Modifier.padding(top = 4.dp))
                }
                Icon(Icons.Default.ChevronRight, null, Modifier.size(20.dp), tint = idea.accent)
            }
        }
    }
}
