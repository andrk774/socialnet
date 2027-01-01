package com.socialnet.mobile

import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import org.json.JSONObject

private val materialTypes=mapOf("post" to "Запись","photo" to "Фото","video" to "Видео","link" to "Ссылка")
private val sharing=mapOf("private" to "Только я","public" to "Пользователи по ссылке")

internal fun collectionTarget(type:String,input:String):String? {
    val raw=input.trim()
    if(type !in materialTypes || raw.isEmpty()) return null
    if(type=="link") return runCatching {
        val url=java.net.URI(raw)
        raw.takeIf { url.scheme in setOf("https","http") && url.host!=null && url.userInfo==null }
    }.getOrNull()
    if(type=="post") {
        val post=nativeSection(BuildConfig.SERVER_URL,raw)
        if(post?.startsWith("p/")==true) return post.substringAfter('/')
        return raw.takeIf { it.toLongOrNull()?.let { id -> id>0 }==true }
    }
    return videoKey(raw.lowercase())
}

@Composable
internal fun PersonalCollections(api:SocialnetApi,section:String,onBack:()->Unit) {
    val context=LocalContext.current
    var selected by remember { mutableStateOf(section.substringAfter('/',"").toLongOrNull()) }
    val id=selected
    val path=if(id==null) "/collections" else "/collections/$id"
    fun leave() { if(id!=null && section=="collections") selected=null else onBack() }
    suspend fun read():JSONObject {
        val owner=api.request("/users/me",allowOffline=false).getLong("id")
        return api.request(path,allowOffline=false).put("viewer",owner)
    }
    key(path) {
        SectionForm("Подборки",::leave,::read) { page,data ->
            val c=data.optJSONObject("collection")
            val owner=data.getLong("viewer")
            val canEdit=id==null || c?.optLong("owner_id")==owner
            val enabled= !page.busy
            if(c!=null) {
                Text(c.getString("title"),style=MaterialTheme.typography.headlineSmall)
                if(c.optString("visibility")=="public") {
                    Text("Закрытые материалы видны только тем, у кого есть доступ.")
                    TextButton(onClick={
                        val share=Intent(Intent.ACTION_SEND).setType("text/plain")
                            .putExtra(Intent.EXTRA_TEXT,BuildConfig.SERVER_URL.trimEnd('/')+path)
                        context.startActivity(Intent.createChooser(share,"Поделиться подборкой"))
                    }) { Text("Поделиться ссылкой") }
                } else Text("Личная подборка")
            }
            if(canEdit) {
                var title by remember(owner,id) { mutableStateOf(c?.optString("title").orEmpty()) }
                var access by remember(owner,id) { mutableStateOf(c?.optString("visibility")?:"private") }
                FormInput("Название",title,enabled,100){title=it}
                FormChoice("Доступ",sharing,access,enabled){access=it}
                Button(enabled=enabled && title.isNotBlank(),onClick={page.run {
                    val body=JSONObject().put("title",title.trim()).put("visibility",access)
                    if(id==null) { api.ownerWrite(owner,path,body); title="";access="private" }
                    else api.ownerWrite(owner,path,body,"PATCH")
                    page.response=read()
                    page.notice="Подборка сохранена"
                }}) {Text(if(id==null)"Создать подборку" else "Сохранить изменения")}
                if(id!=null) {
                    var confirm by remember { mutableStateOf(false) }
                    TextButton(enabled=enabled,onClick={confirm=true}){Text("Удалить подборку",color=MaterialTheme.colorScheme.error)}
                    if(confirm) CollectionConfirm("Удалить подборку?",c?.optString("title").orEmpty(),"Удалить",{confirm=false}) {
                        page.run { api.ownerWrite(owner,path,JSONObject(),"DELETE");leave() }
                    }
                    HorizontalDivider()
                    var type by remember { mutableStateOf("post") }
                    var value by remember { mutableStateOf("") }
                    FormChoice("Материал",materialTypes,type,enabled){type=it;value=""}
                    FormInput(when(type){"post"->"Ссылка на запись или ID";"link"->"https://…";else->"ID материала"},
                        value,enabled,2048){value=it}
                    val target=collectionTarget(type,value)
                    Button(enabled=enabled && target!=null,onClick={page.run {
                        api.ownerWrite(owner,"$path/items",JSONObject().put("kind",type).put("target",target))
                        value=""
                        page.response=read()
                    }}){Text("Добавить")}
                }
            }
            HorizontalDivider()
            val rows=data.objectItems()
            if(rows.isEmpty()) Text(if(id==null)"Пока нет подборок" else "Нет доступных материалов")
            var index by remember(owner,id) { mutableIntStateOf(0) }
            val last=((rows.size-1)/12).coerceAtLeast(0)
            val current=index.coerceAtMost(last)
            if(last>0) Row {
                TextButton(onClick={index=current-1},enabled=current>0 && enabled){ Text("Назад") }
                Text("Страница ${current+1} из ${last+1}")
                TextButton(onClick={index=current+1},enabled=current<last && enabled){ Text("Далее") }
            }
            rows.drop(current*12).take(12).forEach { item -> key(item.getLong("id")) {
                if(id==null) {
                    FilledTonalButton(enabled=enabled,modifier=Modifier.fillMaxWidth(),onClick={selected=item.getLong("id")}) {
                        Text(item.getString("title")+" · "+sharing[item.optString("visibility")])
                    }
                } else {
                    val content=item.optJSONObject("content")
                    val target=item.optString("target")
                    when(item.optString("kind")) {
                        "post" -> {
                            content?.optString("text")?.takeIf { it.isNotBlank() }?.let { Text(it,maxLines=5) }
                            TextButton(onClick={openSection(context,"p/$target")}){Text("Открыть запись")}
                        }
                        "photo" -> if(content!=null) {
                            var show by remember { mutableStateOf(false) }
                            RemoteArtwork(api,content.optString("thumb_url").ifBlank { content.optString("url") },
                                Modifier.fillMaxWidth().height(190.dp),fit=true)
                            TextButton(onClick={show=true}) {Text("Смотреть фото")}
                            if(show) PhotoViewer(api,listOf(content),0){show=false}
                        }
                        "video" -> if(content!=null) CollectionVideo(api,content)
                        "link" -> TextButton(onClick={openCheckedLink(context,target)}) {Text(target)}
                    }
                    if(canEdit) TextButton(enabled=enabled,onClick={page.run {
                        api.ownerWrite(owner,"$path/items/${item.getLong("id")}",JSONObject(),"DELETE")
                        page.response=read()
                    }}) {Text("Убрать из подборки")}
                    HorizontalDivider()
                }
            } }
            if(current<last) OutlinedButton(onClick={index=current+1},enabled=enabled){ Text("Следующая страница") }
        }
    }
}
