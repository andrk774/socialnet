package com.socialnet.mobile

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONObject

@Composable
internal fun AtlasChoosePhoto(api:SocialnetApi,photo:String?,set:(String?)->Unit) {
    val action=rememberAtlasAction()
    var rows by remember{mutableStateOf<List<JSONObject>?>(null)}
    var next by remember{mutableStateOf<String?>(null)}
    fun load() {
        action.run {
            val page=api.request("/photos?limit=24"+(next?.let{"&after="+android.net.Uri.encode(it)}?:""),allowOffline=false)
            rows=rows.orEmpty()+page.objectItems().filter{!it.optBoolean("archived")&&videoKey(it.optString("id"))!=null}
            next=page.pageCursor()
        }
    }
    if(rows==null)TextButton({load()},enabled=!action.busy){Text("Выбрать из своих фото")}
    else {
        if(rows.isNullOrEmpty())Text("Фотографий нет")
        LazyRow(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
            items(rows.orEmpty()) { item ->
                val id=item.getString("id")
                val frame=if(id==photo)Modifier.border(3.dp,MaterialTheme.colorScheme.primary)else Modifier
                RemoteArtwork(api,item.optString("thumb_url").ifBlank{item.optString("url")},
                    Modifier.size(72.dp).then(frame).clickable{set(id)})
            }
            if(next!=null)item{TextButton({load()},enabled=!action.busy){Text("Ещё")}}
        }
        if(photo!=null)TextButton({set(null)}){Text("Убрать фото")}
    }
    action.Feedback()
}

@Composable
internal fun AtlasReviews(api:SocialnetApi,path:String,owner:Long,mine:Boolean) {
    val action=rememberAtlasAction()
    var rows by remember{mutableStateOf(emptyList<JSONObject>())}
    var next by remember{mutableStateOf<String?>(null)}
    var avg by remember{mutableStateOf("")}
    var stars by remember{mutableIntStateOf(0)}
    var text by remember{mutableStateOf("")}
    val url=path+"/reviews"
    suspend fun load(more:Boolean=false) {
        val page=api.request(url+if(more)"?before="+next else "",allowOffline=false)
        val rating=page.optJSONObject("rating")
        avg=if(rating==null || rating.optInt("count")==0)"Отзывов пока нет" else "★ %.1f из 5 · %d оценок".format(rating.optDouble("avg"),rating.optInt("count"))
        rows=(if(more)rows else emptyList())+page.objectItems()
        next=page.pageCursor()
    }
    LaunchedEffect(url){action.execute{load()}}
    action.Feedback()
    LazyColumn(contentPadding=PaddingValues(bottom=24.dp),verticalArrangement=Arrangement.spacedBy(10.dp)) {
        item {
            Text(avg,style=MaterialTheme.typography.titleLarge)
            if(!mine) {
                AtlasChips((1..5).map{"★ "+it},stars-1){stars=it+1}
                OutlinedTextField(text,{text=it.take(2000)},Modifier.fillMaxWidth(),label={Text("Ваш отзыв")})
                Text("Новый отзыв заменит вашу прежнюю оценку.",style=MaterialTheme.typography.bodySmall)
                Button({action.run {
                    api.request(url,JSONObject().put("rating",stars).put("text",text.trim()))
                    stars=0;text="";load()
                }},enabled=!action.busy&&stars>0){Text("Сохранить отзыв")}
            }
        }
        items(rows) { row ->
            val person=row.optJSONObject("author")
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(12.dp)) {
                    Text("@"+person?.optString("username")+" · ★ "+row.optInt("rating"))
                    Text(row.optString("text"))
                    if(owner>0 && person?.optLong("id")==owner)Row {
                        TextButton({stars=row.optInt("rating");text=row.optString("text")}){Text("Изменить")}
                        TextButton({action.run{api.update(url,JSONObject(),"DELETE");load()}},enabled=!action.busy){Text("Удалить отзыв")}
                    }
                }
            }
        }
        if(next!=null || action.failed)item{TextButton({action.run{load(next!=null)}},enabled=!action.busy){Text("Загрузить")}}
    }
}

@Composable
internal fun AtlasTeam(api:SocialnetApi,path:String) {
    val action=rememberAtlasAction()
    var team by remember{mutableStateOf(JSONObject())}
    var member by remember{mutableStateOf("")}
    var role by remember{mutableIntStateOf(0)}
    var kind by remember{mutableIntStateOf(0)}
    var report by remember{mutableStateOf("")}
    var photo by remember{mutableStateOf<String?>(null)}
    val url=path+"/team"
    suspend fun load(){team=api.request(url,allowOffline=false)}
    LaunchedEffect(url){action.execute{load()}}
    val mine=team.optString("role")=="owner"
    val states=linkedMapOf("draft" to "Черновик","approved" to "Принято","rejected" to "Отклонено")
    action.Feedback()
    LazyColumn(contentPadding=PaddingValues(bottom=24.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
        if(mine)item {
            OutlinedTextField(member,{member=it.filter{c->c.isDigit()}.take(19)},label={Text("ID пользователя")},singleLine=true)
            AtlasChips(listOf("Наблюдатель","Редактор"),role){role=it}
            Text("Участник получит доступ к треку и GPX.",style=MaterialTheme.typography.bodySmall)
            val id=member.toLongOrNull()?:0
            Button({action.run{
                api.update(url+"/members/"+id,JSONObject().put("role",if(role==0)"viewer" else "editor"))
                member="";load()
            }},enabled=id>0&&!action.busy){Text("Назначить роль")}
        }
        items(team.objectItems("members")) { row ->
            val id=row.optLong("user_id")
            Row(Modifier.horizontalScroll(rememberScrollState())) {
                Text("#"+id+if(row.optString("role")=="editor")" · редактор" else " · наблюдатель",Modifier.padding(top=12.dp))
                if(mine) {
                    TextButton({member=id.toString();role=if(row.optString("role")=="editor")1 else 0}){Text("Изменить")}
                    TextButton({action.run{api.update(url+"/members/"+id,JSONObject(),"DELETE");load()}},enabled=!action.busy){Text("Убрать")}
                }
            }
        }
        if(mine||team.optString("role")=="editor")item {
            AtlasChips(listOf("Предложение","Отчёт"),kind){kind=it}
            OutlinedTextField(report,{report=it.take(10000)},Modifier.fillMaxWidth(),label={Text("Текст для команды")})
            if(kind==1)AtlasChoosePhoto(api,photo){photo=it}
            Button({action.run{
                val body=JSONObject().put("body",report.trim()).put("kind",if(kind==0)"proposal" else "report")
                if(kind==1)body.put("photo_id",photo)
                api.request(url,body)
                photo=null;report="";load()
            }},enabled=report.isNotBlank()&&!action.busy){Text("Добавить")}
        }
        items(team.objectItems()) { row ->
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(12.dp)) {
                    Text((if(row.optString("kind")=="report")"Отчёт" else "Предложение")+" · #"+row.optLong("author_id"))
                    Text(row.optString("body"))
                    if(!row.isNull("photo_id")) Text("Фото · "+row.optString("photo_id"),style=MaterialTheme.typography.bodySmall)
                    if(mine)AtlasChips(states.values.toList(),states.keys.indexOf(row.optString("state"))){i->
                        action.run{
                            api.update(url+"/entries/"+row.getLong("id"),JSONObject().put("state",states.keys.elementAt(i)))
                            load()
                        }
                    } else Text(states[row.optString("state")].orEmpty())
                }
            }
        }
        item {TextButton({action.run{load()}},enabled=!action.busy){Text("Обновить")}}
    }
}
