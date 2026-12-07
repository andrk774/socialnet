package com.socialnet.mobile

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.CancellationException
import org.json.JSONObject

@Composable fun NativeDirectory(api:SocialnetApi,section:String,onOpen:(String)->Unit){
 var query by remember(section){mutableStateOf("")}
 var kind by remember(section){mutableStateOf("users")}
 var managed by remember{mutableStateOf(false)}
 var alphabetical by remember{mutableStateOf(false)}
 var withPhoto by remember{mutableStateOf(false)}
 var username by remember{mutableStateOf("")}
 var filters by remember{mutableStateOf(false)}
 var rows by remember(section){mutableStateOf(emptyList<JSONObject>())}
 var busy by remember{mutableStateOf(false)}
 var error by remember{mutableStateOf("")}
 var revision by remember{mutableStateOf(0)}
 LaunchedEffect(section,query,kind,revision){
  error="";busy=true;rows=emptyList()
  try{
   if(section=="search"){
    if(query.trim().length>=2){delay(350);val r=api.request("/search?type=$kind&limit=50&q="+java.net.URLEncoder.encode(query.trim(),"UTF-8"));val a=r.optJSONArray("items");rows=a?.let{(0 until it.length()).map{i->it.getJSONObject(i)}}?:emptyList()}
   }else{
    val path=if(section=="friends"){val me=api.request("/users/me");"/users/${me.getLong("id")}/friends"}else "/communities"
    val all=mutableListOf<JSONObject>();var cursor:Long?=null
    do{val page=api.request(path+"?limit=50"+(cursor?.let{"&after=$it"}?:""));val a=page.optJSONArray("items");if(a!=null)for(i in 0 until a.length())all.add(a.getJSONObject(i));val next=if(page.isNull("next_cursor"))null else page.optLong("next_cursor");if(next==cursor)break;cursor=next}while(cursor!=null)
    rows=all.distinctBy{it.optLong("id")}
   }
  }catch(e:CancellationException){throw e}catch(e:Exception){error=e.message?:"Ошибка загрузки"}finally{busy=false}
 }
 fun title(x:JSONObject)=x.optString("name").ifBlank{"${x.optString("first_name")} ${x.optString("last_name")}".trim()}
 if(filters)AlertDialog(onDismissRequest={filters=false},title={Text("Фильтры")},text={Column{Row(verticalAlignment=Alignment.CenterVertically){Checkbox(alphabetical,{alphabetical=it});Text("По алфавиту")};Row(verticalAlignment=Alignment.CenterVertically){Checkbox(withPhoto,{withPhoto=it});Text("Только с фотографией")};OutlinedTextField(username,{username=it},label={Text("Имя пользователя")});Text("Фильтры применяются к загруженным результатам")}},confirmButton={TextButton(onClick={filters=false}){Text("Показать результаты")}})
 Column(Modifier.fillMaxSize(),verticalArrangement=Arrangement.spacedBy(12.dp)){
  if(section!="search")Text(if(section=="friends")"Мои друзья" else "Мои подписки",style=MaterialTheme.typography.headlineSmall)
  OutlinedTextField(query,{query=it.take(64)},singleLine=true,placeholder={Text(if(section=="communities")"Поиск подписок" else "Введите имя или название")},modifier=Modifier.fillMaxWidth())
  Row{
   if(section=="search"){FilterChip(kind=="users",{kind="users"},label={Text("Люди")});Spacer(Modifier.width(8.dp));FilterChip(kind=="communities",{kind="communities"},label={Text("Сообщества")})}
   else if(section=="communities"){FilterChip(!managed,{managed=false},label={Text("Все")});Spacer(Modifier.width(8.dp));FilterChip(managed,{managed=true},label={Text("Управляемые")})}
   TextButton(onClick={filters=true}){Text("Фильтры")}
   TextButton(onClick={revision++}){Text("Обновить")}
  }
  if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
  if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
  val shown=rows.filter{(!withPhoto||(!it.isNull("avatar_url")&&it.optString("avatar_url").isNotBlank()))&&it.optString("username").contains(username,true)&&(section=="search"||title(it).contains(query,true))&&(section!="communities"||!managed||it.optString("my_role") in listOf("owner","admin","editor"))}.let{if(alphabetical)it.sortedBy{r->title(r).lowercase()}else it}
  if(!busy&&shown.isEmpty()&&error.isEmpty())Text(if(section=="search"&&query.trim().length<2)"Введите минимум две буквы" else "Ничего не найдено")
  LazyColumn{items(shown,key={it.optLong("id")}){x->
   val community=section=="communities"||(section=="search"&&kind=="communities")
   Surface(onClick={onOpen(if(community)"c/"+x.optString("slug") else "u/"+x.optString("username"))}){
    Row(Modifier.fillMaxWidth().padding(vertical=14.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
     Box(Modifier.size(52.dp).background(MaterialTheme.colorScheme.primaryContainer,CircleShape),contentAlignment=Alignment.Center){Text(title(x).take(1),style=MaterialTheme.typography.titleLarge)}
     Column{Text(title(x),style=MaterialTheme.typography.titleMedium);Text(if(community)"${x.optInt("members_count")} участников" else "@${x.optString("username")}",color=MaterialTheme.colorScheme.onSurfaceVariant)}
    }
   }
  }}
 }
}
