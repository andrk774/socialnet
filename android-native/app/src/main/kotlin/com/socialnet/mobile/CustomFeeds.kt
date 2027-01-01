package com.socialnet.mobile

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject

private fun JSONObject.feedWords(key: String): String {
    val words = optJSONArray(key) ?: return ""
    return (0 until words.length()).joinToString(", ") { words.optString(it) }
}

@Composable
internal fun CustomFeeds(api: SocialnetApi, refresh: Int) {
    val list = collectionPage(api,"/antennas",refresh)
    var active by rememberSaveable { mutableLongStateOf(0L) }
    var editing by remember { mutableStateOf<JSONObject?>(null) }
    var delete by remember { mutableStateOf(false) }
    var update by remember { mutableIntStateOf(0) }
    val current = list.rows.firstOrNull { it.optLong("id") == active }
    CollectionProgress(list)
    Row(Modifier.padding(horizontal=16.dp,vertical=8.dp),verticalAlignment=Alignment.CenterVertically) {
        Text("По ключевым словам",Modifier.weight(1f),style=MaterialTheme.typography.titleMedium)
        FilledTonalButton(onClick={editing=JSONObject()},enabled=!list.busy) {
            Icon(Icons.Outlined.Add,null)
            Text("Новая лента")
        }
    }
    if (list.rows.isNotEmpty()) {
        SocialTabs(list.rows.map {
            val count=it.optInt("unread")
            it.optString("name") + if (count > 0 && it.optLong("id") != active) " · " + if(count>=99)"99+" else count else ""
        },list.rows.indexOf(current)) { index -> active=list.rows[index].getLong("id");list.refresh() }
    }
    if (current != null) {
        Row(Modifier.padding(start=16.dp,end=6.dp,top=8.dp,bottom=8.dp),verticalAlignment=Alignment.CenterVertically) {
            val except=current.feedWords("excludes")
            Text(current.feedWords("keywords") + if (except.isBlank()) "" else " · кроме $except",Modifier.weight(1f),
                style=MaterialTheme.typography.bodyMedium,maxLines=3,overflow=TextOverflow.Ellipsis)
            IconButton(onClick={editing=current},enabled=!list.busy){ Icon(Icons.Outlined.Edit,"Изменить ленту") }
            IconButton(onClick={delete=true},enabled=!list.busy){ Icon(Icons.Outlined.DeleteOutline,"Удалить ленту") }
        }
        if(delete) CollectionConfirm("Удалить ленту?",current.optString("name"),"Удалить",{delete=false}) {
            val id=current.getLong("id")
            list.change { api.update("/antennas/$id",JSONObject(),"DELETE");active=0;list.fetch() }
        }
        key(active,update) {
            val page=collectionPage(api,"/antennas/$active/posts?limit=25",refresh)
            CollectionProgress(page)
            LazyColumn(Modifier.fillMaxSize()) {
                items(page.rows,key={it.getLong("id")}) { post -> CollectionPost(page,post) }
                collectionFooter(page,"Пока нет записей с этими словами.")
            }
        }
    } else if (!list.busy && list.error.isEmpty()) {
        Text(if (list.rows.isEmpty()) "Создайте ленту по любимым темам. Например, «походы, Таганай» без объявлений «продам»."
            else "Выберите ленту, чтобы посмотреть записи.",Modifier.padding(18.dp))
    }
    editing?.let { initial ->
        FeedEditor(initial,list,{editing=null}) { saved ->
            active=saved.getLong("id")
            editing=null
            update++
        }
    }
}

@Composable
private fun FeedEditor(initial: JSONObject, list: CollectionPage, close: ()->Unit, saved: (JSONObject)->Unit) {
    var name by remember(initial){ mutableStateOf(initial.optString("name")) }
    var keywords by remember(initial){ mutableStateOf(initial.feedWords("keywords")) }
    var excludes by remember(initial){ mutableStateOf(initial.feedWords("excludes")) }
    val terms=collectionTerms(keywords)
    val except=collectionTerms(excludes,optional=true)
    val id=initial.optLong("id")
    AlertDialog(onDismissRequest={if(!list.saving)close()},title={Text(if(id==0L)"Новая лента" else "Настроить ленту")},
        text={Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(10.dp)){
            SocialTextField(name,{name=it.take(50)},label={Text("Название")},singleLine=true,enabled=!list.saving)
            SocialTextField(keywords,{keywords=it.take(540)},label={Text("Ключевые слова")},enabled=!list.saving,
                isError=keywords.isNotBlank()&&terms==null)
            SocialTextField(excludes,{excludes=it.take(540)},label={Text("Исключить")},enabled=!list.saving,isError=except==null)
            Text("До 10 слов или фраз через запятую. В каждом от 2 до 50 букв, цифр, пробелов и дефисов.",style=MaterialTheme.typography.bodySmall)
            if(list.saving) LinearProgressIndicator(Modifier.fillMaxWidth())
            if(list.error.isNotBlank()) Text(list.error,color=MaterialTheme.colorScheme.error)
        }},
        confirmButton={Button(enabled=!list.busy && name.isNotBlank() && terms!=null && except!=null,onClick={
            val body=JSONObject().put("name",name.trim()).put("keywords", JSONArray(requireNotNull(terms)))
                .put("excludes", JSONArray(requireNotNull(except)))
            list.change {
                val result=if(id==0L) list.api.request("/antennas",body) else list.api.update("/antennas/$id",body)
                saved(result)
                list.fetch()
            }
        }){Text("Сохранить")}},
        dismissButton={TextButton(onClick=close,enabled=!list.saving){Text("Отмена")}})
}
