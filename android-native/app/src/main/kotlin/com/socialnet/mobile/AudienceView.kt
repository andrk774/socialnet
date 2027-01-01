package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import org.json.JSONObject

@Composable
internal fun AudienceView(api:SocialnetApi,onBack:()->Unit) {
    val context=LocalContext.current
    var audience by remember { mutableStateOf("guest") }
    var collection by remember { mutableLongStateOf(0) }
    var cursor by remember { mutableLongStateOf(0) }
    val path="/users/me/preview?as="+audience+
        (if(collection>0)"&collection=$collection" else "")+(if(cursor>0)"&before=$cursor" else "")
    key(path) {
        SectionForm("Видимость профиля",onBack,{api.request(path,allowOffline=false)}) { page,data ->
            FormChoice("Смотреть как",mapOf("guest" to "Гость","friend" to "Друг","subscriber" to "Подписчик"),
                audience,!page.busy){audience=it;collection=0;cursor=0}
            val profile=data.getJSONObject("profile")
            Text(profile.optString("first_name")+" "+profile.optString("last_name"),style=MaterialTheme.typography.headlineSmall)
            Text("@"+profile.optString("username")+if(data.optBoolean("searchable"))" · Видно в поиске" else " · Скрыто в поиске")
            if(profile.optBoolean("closed")) Text("Профиль закрыт") else listOf("city","about","status_text").forEach {
                if(!profile.isNull(it) && profile.optString(it).isNotBlank()) Text(profile.optString(it))
            }
            Row {
                TextButton(onClick={openSection(context,"edit")}) { Text("Изменить анкету") }
                TextButton(onClick={openSection(context,"collections")}) { Text("Подборки") }
            }
            HorizontalDivider()
            Text("Доступные подборки",style=MaterialTheme.typography.titleMedium)
            val entries=data.objectItems("collections")
            if(entries.isEmpty()) Text("Нет доступных подборок")
            entries.forEach { c ->
                val id=c.getLong("id")
                FilterChip(collection==id,{collection=if(id==collection)0 else id;cursor=0},{Text(c.getString("title"))})
            }
            if(collection!=0L) PreviewItems(data.objectItems())
            Text("Записи на стене",style=MaterialTheme.typography.titleMedium)
            PreviewItems(data.objectItems("posts"))
            if(cursor>0) TextButton(onClick={cursor=0}){Text("К началу")}
            if(data.optLong("before")>0) OutlinedButton(onClick={cursor=data.getLong("before")}){Text("Более ранние записи")}
        }
    }
}

@Composable
private fun PreviewItems(items:List<JSONObject>) {
    val kinds=mapOf("post" to "Запись","link" to "Ссылка","video" to "Видео","photo" to "Фото")
    if(items.isEmpty()) Text("Нет видимых материалов")
    items.forEach { item ->
        ListItem(headlineContent={Text(item.optString("text").ifBlank {"Без подписи"})},
            supportingContent={Text(kinds[item.optString("kind")].orEmpty())})
    }
}

@Composable
internal fun GameRankings(api:SocialnetApi,onBack:()->Unit) {
    var selected by remember { mutableLongStateOf(0) }
    val context=LocalContext.current
    val path=if(selected>0) "/games/$selected/ranking" else "/games/rankings"
    key(path) {
        SectionForm("Игры и рекорды",{if(selected>0) selected=0 else onBack()},{ api.request(path,allowOffline=false) }) { _,data ->
            FilledTonalButton(onClick={ openSection(context,arcadeRoot) }){Text("Игры без интернета")}
            if(selected==0L) {
                if(data.objectItems().isEmpty()) Text("Пока нет игр с рейтингом")
                data.objectItems().forEach { game ->
                    val id=game.getLong("id")
                    HorizontalDivider()
                    Text(game.getString("name"),style=MaterialTheme.typography.titleLarge)
                    Text(game.optString("description"))
                    Text("Рекорд ${game.optLong("my_score")} · Игроков ${game.optLong("players")} · Наград ${game.optLong("achievements")}")
                    Row {
                        Button(onClick={openSection(context,"mini-apps/$id")}){Text("Играть")}
                        TextButton(onClick={selected=id}){Text("Рейтинг и награды")}
                    }
                }
            } else {
                Text(data.optString("name"),style=MaterialTheme.typography.titleLarge)
                data.objectItems("scores").forEachIndexed { i,score ->
                    Text("${i+1}. @${score.optString("username")} · ${score.optLong("score")}")
                }
                Text("Достижения",style=MaterialTheme.typography.titleMedium)
                data.objectItems("achievements").forEach {
                    Text(it.optString("title")+" · "+if(it.optBoolean("unlocked"))"Получено" else "Нужно ${it.optLong("threshold")} очков")
                }
            }
        }
    }
}
