package com.socialnet.mobile

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.net.URLEncoder
import java.util.Locale
import org.json.JSONObject

internal val directoryKinds=linkedMapOf(
    "all" to "Всё", "users" to "Люди", "communities" to "Сообщества", "posts" to "Публикации",
    "clips" to "Клипы", "videos" to "Видео", "tracks" to "Музыка", "articles" to "Статьи",
    "hikes" to "Походы", "routes" to "Маршруты"
)

internal fun directoryPath(kind:String,query:String,people:PeopleFilters=PeopleFilters()):String {
    require(kind in directoryKinds)
    val value=if(kind=="users")query.trim().removePrefix("@").trim() else query.trim()
    return "/search?type=$kind&limit=50&q="+URLEncoder.encode(value,"UTF-8")+
        if(kind=="users") people.query() else ""
}

internal fun directoryTarget(kind:String,id:String):String? {
    if(!id.matches(Regex("""[a-zA-Z0-9_-]{1,128}""")))return null
    return when (kind) {
        "users" -> "u/$id"
        "communities" -> "c/$id"
        "posts","clips" -> "p/$id"
        "hikes" -> "events/$id"
        "articles" -> "articles/$id"
        "routes" -> "trails/$id"
        else -> null
    }
}

internal fun directoryGroups(kind:String,response:JSONObject):Map<String,List<JSONObject>> {
    if (kind!="all") return mapOf(kind to response.objectItems()).filterValues { it.isNotEmpty() }
    val clips=response.objectItems("clips").mapTo(hashSetOf()){it.optString("id")}
    return buildMap {
        for (key in directoryKinds.keys) {
            if (key=="all")continue
            val rows=response.objectItems(key).filterNot { key=="posts" && it.optString("id") in clips }
            if(rows.isNotEmpty())put(key,rows)
        }
    }
}

private fun JSONObject.personLabel():String =
    listOf(optString("first_name"),optString("last_name")).joinToString(" ").trim().ifBlank { optString("username") }

@Composable
internal fun DirectoryResults(
    api:SocialnetApi, kind:String, groups:Map<String,List<JSONObject>>, select:(String)->Unit, open:(String)->Unit
) {
    val context=LocalContext.current
    var video by remember { mutableStateOf<JSONObject?>(null) }
    video?.let { VideoDetail(api,it){video=null} }
    LazyColumn(Modifier.fillMaxSize()) {
        groups.forEach { (type,items) ->
            if(kind=="all") item(key="section-$type"){
                Row(Modifier.fillMaxWidth().padding(horizontal=16.dp).heightIn(min=48.dp),
                    verticalAlignment=Alignment.CenterVertically){
                    Text(directoryKinds.getValue(type),Modifier.weight(1f),style=MaterialTheme.typography.titleMedium,
                        color=MaterialTheme.colorScheme.primary)
                    if(items.size>=5)TextButton(onClick={select(type)}) { Text("Показать все") }
                }
            }
            itemsIndexed(items,key={_,hit->"$type-${hit.optString("id")}"}) { index,hit ->
                val session=if(type=="tracks")remember(context){MusicSession.get(context)} else null
                val chosen=session?.current?.optString("id")==hit.optString("id")
                val playing=chosen && session?.playing==true
                val target=directoryTarget(type,when(type){
                    "users"->hit.optString("username")
                    "communities"->hit.optString("slug")
                    else->hit.optString("id")
                })
                val author=hit.optJSONObject("community")?.optString("name") ?: hit.optJSONObject("author")?.personLabel().orEmpty()
                val title=when(type){
                    "users"->hit.personLabel()
                    "communities"->hit.optString("name")
                    "posts","clips"->hit.optString("text").trim().ifBlank { if(type=="clips")"Клип" else "Публикация" }
                    else->hit.optString("title").ifBlank { directoryKinds.getValue(type) }
                }
                val detail=when(type){
                    "users" -> "@"+hit.optString("username")
                    "communities" -> "Участников · ${hit.optInt("members_count")}"
                    "tracks" -> hit.optString("artist")
                    "hikes" -> feedDate(hit.optString("starts_at"))+" · Участников ${hit.optInt("going_count")}"
                    "routes" -> String.format(Locale.forLanguageTag("ru"),"%.1f км · Подъём %d м",hit.optInt("distance_m")/1000.0,hit.optInt("gain_m"))
                    else -> author
                }
                ListItem(headlineContent={Text(title,maxLines=3,overflow=TextOverflow.Ellipsis)},
                    supportingContent={ if(detail.isNotBlank())Text(detail,maxLines=2,overflow=TextOverflow.Ellipsis) },
                    leadingContent={
                        when(type) {
                            "users","communities"->SocialAvatar(api,hit.optString("avatar_url"),title,44.dp)
                            "tracks"->Icon(if(playing)Icons.Outlined.PauseCircleOutline else Icons.Outlined.PlayCircleOutline,
                                if(playing)"Пауза" else "Слушать",Modifier.size(40.dp),tint=MaterialTheme.colorScheme.primary)
                            "videos"->if(!hit.isNull("poster_url") && hit.optString("poster_url").isNotBlank())
                                RemoteArtwork(api,hit.optString("poster_url"),Modifier.size(62.dp,44.dp),fit=true)
                                else Icon(Icons.Outlined.OndemandVideo,null)
                            else->Icon(when(type){
                                "hikes"->Icons.Outlined.Terrain
                                "routes"->Icons.Outlined.Route
                                "articles"->Icons.Outlined.Description
                                "clips"->Icons.Outlined.PlayCircleOutline
                                else->Icons.Outlined.Subject
                            },null,tint=MaterialTheme.colorScheme.primary)
                        }
                    },
                    modifier=Modifier.clickable(enabled=target!=null || type=="tracks" || type=="videos") {
                        when {
                            session!=null -> if(chosen)session.toggle() else session.start(items,index,source="Поиск")
                            type=="videos" -> video=hit
                            target!=null -> open(target)
                        }
                    })
            }
        }
    }
}
