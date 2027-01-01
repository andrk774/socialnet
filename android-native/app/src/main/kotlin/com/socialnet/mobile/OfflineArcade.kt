package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp

internal const val arcadeRoot="static/games/index.html"
internal val arcadeTitles=mapOf(
    "fleet" to ("Ледовый рейд" to "Морской бой против компьютера или вдвоём"),
    "tetris" to ("Тетрис" to "Классический режим, спринт и рейтинг"),
    "snake" to ("Змейка" to "Собирайте еду и обходите препятствия"),
    "merge" to ("2048" to "Объединяйте одинаковые числа"),
    "mines" to ("Сапёр" to "Найдите все мины на поле"),
    "sudoku" to ("Судоку" to "Заполните клетки без повторов")
)
internal fun isArcadePath(path:String)=path==arcadeRoot || arcadeTitles.keys.any { path=="static/games/$it/index.html" }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun OfflineArcade(onBack:()->Unit) {
    val context=LocalContext.current
    val prefs=remember { context.getSharedPreferences("arcade_device",0) }
    var favorites by remember { mutableStateOf(prefs.getStringSet("starred",emptySet()).orEmpty().toSet()) }
    var filter by rememberSaveable { mutableStateOf("") }
    val games=arcadeTitles.entries.filter { (_,g)-> g.first.contains(filter.trim(),true) || g.second.contains(filter.trim(),true) }
        .sortedByDescending { it.key in favorites }
    Scaffold(topBar={ TopAppBar(title={Text("Офлайн-игры")},navigationIcon={
        IconButton(onClick=onBack){Icon(Icons.AutoMirrored.Outlined.ArrowBack,"Назад")}
    }) }) { insets ->
        LazyColumn(Modifier.fillMaxSize().padding(insets), contentPadding=PaddingValues(16.dp),
            verticalArrangement=Arrangement.spacedBy(10.dp)) {
            item {
                Text("Игры уже на устройстве",style=MaterialTheme.typography.titleLarge)
                Text("Для облачных сохранений и рейтингов нужен интернет.",color=MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(12.dp))
                SocialSearch(filter,{filter=it},"Поиск игр",Modifier.fillMaxWidth())
            }
            items(games,key={it.key}) { (id,g) ->
                val starred=id in favorites
                ElevatedCard(onClick={openSection(context,"static/games/$id/index.html")}) {
                    ListItem(headlineContent={Text(g.first)},supportingContent={Text(g.second)},
                        leadingContent={Icon(Icons.Outlined.SportsEsports,null)},
                        trailingContent={
                            IconToggleButton(starred,{ enabled ->
                                favorites=if(enabled)favorites+id else favorites-id
                                prefs.edit().putStringSet("starred",favorites).apply()
                            }) {
                                Icon(if(starred) Icons.Outlined.Star else Icons.Outlined.StarOutline,
                                    if(starred)"Убрать из избранного" else "В избранное")
                            }
                        })
                }
            }
            if(games.isEmpty()) item { Text("Нет подходящих игр") }
        }
    }
}
