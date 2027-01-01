package com.socialnet.mobile

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.CancellationException
import org.json.JSONObject

@OptIn(ExperimentalMaterial3Api::class)
@Composable fun NativeDirectory(api:SocialnetApi,section:String,onCall:(JSONObject)->Unit,onOpen:(String)->Unit){
 val widgetContext=androidx.compose.ui.platform.LocalContext.current.applicationContext
 var query by remember(section){mutableStateOf("")}
 var kind by remember(section){mutableStateOf("users")}
 var managed by remember{mutableStateOf(false)}
 var alphabetical by remember{mutableStateOf(false)}
 var withPhoto by remember{mutableStateOf(false)}
 var username by remember{mutableStateOf("")}
 var filters by remember{mutableStateOf(false)}
 var people by remember(section){mutableStateOf(PeopleFilters())}
 var allPeople by remember(section){mutableStateOf(false)}
 val isPeople=section=="friends"||(section=="search"&&kind=="users")
 val searchText=if(isPeople)query.trim().removePrefix("@").trim() else query.trim()
 val searchReady=if(isPeople)people.canSearch(searchText) else searchText.codePointCount(0,searchText.length)>=2
 val contentSearch=section=="search"&&kind !in setOf("users","communities")
 var results by remember(api,section,kind,query){mutableStateOf(emptyMap<String,List<JSONObject>>())}
 val searchMode=section=="search"||(section=="friends"&&allPeople)
 var rows by remember(api,section,kind){mutableStateOf(emptyList<JSONObject>())}
 var busy by remember{mutableStateOf(false)}
 var error by remember{mutableStateOf("")}
 var revision by remember{mutableStateOf(0)}
 LaunchedEffect(api,section,query,kind,revision,people,allPeople){
  error="";busy=true;rows=emptyList();results=emptyMap()
  try{
   if(searchMode){
    if(searchReady){
     delay(350)
     val response=api.request(directoryPath(kind,searchText,people),allowOffline=false)
     if(contentSearch)results=directoryGroups(kind,response) else rows=response.objectItems()
    }
   }else{
    val filteredFriends=section=="friends"&&people.serverActive
    val path=if(filteredFriends)"/search?type=users&friends_only=true&q="+java.net.URLEncoder.encode(searchText,"UTF-8")+people.query()
     else if(section=="friends"){val me=api.request("/users/me");"/users/${me.getLong("id")}/friends"}else "/communities"
    val all=mutableListOf<JSONObject>();var cursor:Long?=null
    do{val page=api.request(path+(if(filteredFriends)"&" else "?")+"limit=50"+(cursor?.let{"&after=$it"}?:""));val a=page.optJSONArray("items");if(a!=null)for(i in 0 until a.length())all.add(a.getJSONObject(i));val next=if(page.isNull("next_cursor"))null else page.optLong("next_cursor");if(next==cursor)break;cursor=next}while(cursor!=null)
    rows=all.distinctBy{it.optLong("id")}
    if(section=="friends"&&!filteredFriends)FriendsWidget().update(widgetContext,rows.size)
   }
  }catch(e:CancellationException){throw e}catch(e:Exception){error=e.message?:"Ошибка загрузки"}finally{busy=false}
 }
 fun title(x:JSONObject)=x.optString("name").ifBlank{"${x.optString("first_name")} ${x.optString("last_name")}".trim()}
 if(filters&&isPeople)PeopleFiltersSheet(people,onClose={filters=false},onApply={people=it;filters=false})
 if(filters&&!isPeople&&!contentSearch)DirectoryFilterDialog(onClose={filters=false}){
  Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal=20.dp, vertical=16.dp),verticalArrangement=Arrangement.spacedBy(16.dp)){
   Row(verticalAlignment=Alignment.CenterVertically){Text("Фильтры",Modifier.weight(1f),style=MaterialTheme.typography.headlineMedium);IconButton(onClick={filters=false}){Icon(Icons.Outlined.Close,"Закрыть фильтры")}}
   ListItem(headlineContent={Text("По алфавиту")},trailingContent={Switch(alphabetical,{alphabetical=it})})
   ListItem(headlineContent={Text("Только с фотографией")},trailingContent={Switch(withPhoto,{withPhoto=it})})
   Text("Адрес сообщества",style=MaterialTheme.typography.labelLarge,color=MaterialTheme.colorScheme.onSurfaceVariant)
   SocialSearch(username,{username=it.take(64)},"Например, alex",Modifier.fillMaxWidth())
   Text("Для загруженных результатов",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
   Button(onClick={filters=false},modifier=Modifier.fillMaxWidth().heightIn(min=48.dp),shape=RoundedCornerShape(16.dp)){Text("Показать результаты")}
   TextButton(onClick={alphabetical=false;withPhoto=false;username=""},modifier=Modifier.fillMaxWidth()){Text("Сбросить фильтры")}
  }
 }
 Column(Modifier.fillMaxSize(),verticalArrangement=Arrangement.spacedBy(12.dp)){
  if(section!="search")Text(if(section=="friends"){if(allPeople)"Поиск людей" else "Мои друзья"} else "Мои подписки",style=MaterialTheme.typography.headlineSmall)
  SocialSearch(query,{query=it.take(it.offsetByCodePoints(0,it.codePointCount(0,it.length).coerceAtMost(64)))},
   when{section=="communities"->"Поиск подписок";contentSearch->"Название, исполнитель или тема";else->"Имя или название"},Modifier.fillMaxWidth())
  Row(verticalAlignment=Alignment.CenterVertically){
   Row(Modifier.weight(1f).horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(8.dp)){
   if(section=="search"){directoryKinds.forEach{(key,label)->
    FilterChip(kind==key,{filters=false;kind=key},label={Text(label)})
   }}
   else if(section=="friends"){FilterChip(!allPeople,{allPeople=false},label={Text("Все друзья")});FilterChip(allPeople,{allPeople=true},label={Text("Найти друзей")})}
   else if(section=="communities"){FilterChip(!managed,{managed=false},label={Text("Все")});Spacer(Modifier.width(8.dp));FilterChip(managed,{managed=true},label={Text("Управляемые")})}
   }
   if(!contentSearch)IconButton(onClick={filters=true}){Icon(Icons.Outlined.Tune,"Фильтры",tint=if(if(isPeople)people.active else alphabetical||withPhoto||username.isNotBlank())MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)}
   IconButton(onClick={revision++}){Icon(Icons.Outlined.Refresh,"Обновить")}
  }
  Box(Modifier.fillMaxWidth().height(20.dp)){
   if(busy)LinearProgressIndicator(Modifier.fillMaxWidth().align(Alignment.Center))
   else if(section=="friends"&&!allPeople&&error.isBlank())Text("Друзей в списке · ${rows.size}",style=MaterialTheme.typography.labelMedium)
  }
  if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
  if(section=="search" && !searchReady) TextButton(onClick={onOpen("search/geo")}){
   Icon(Icons.Outlined.Map,null)
   Text("Фото и записи на карте",Modifier.padding(start=6.dp))
  }
  if(contentSearch) {
   if(!busy&&results.isEmpty()&&error.isEmpty())Text(if(!searchReady)"Введите хотя бы два символа" else "Ничего не найдено")
   if(kind!="all"&&results[kind].orEmpty().size>=50)Text("Показаны первые 50 результатов. Уточните поиск.",style=MaterialTheme.typography.bodySmall)
   key(query,kind){DirectoryResults(api,kind,results,{kind=it},onOpen)}
   return@Column
  }
  val shown=rows.filter{(isPeople||((!withPhoto||(!it.isNull("avatar_url")&&it.optString("avatar_url").isNotBlank()))&&it.optString("slug").ifBlank{it.optString("username")}.contains(username.trim().removePrefix("@"),true)))&&(searchMode||(isPeople&&people.serverActive)||title(it).contains(searchText,true)||(isPeople&&it.optString("username").contains(searchText,true)))&&(section!="communities"||!managed||it.optString("my_role") in listOf("owner","admin","editor"))}.let{if(if(isPeople)people.alphabetical else alphabetical)it.sortedBy{r->title(r).lowercase()}else it}
  if(!busy&&shown.isEmpty()&&error.isEmpty())Text(if(searchMode&&!searchReady)"Введите минимум две буквы или выберите фильтры людей" else "Ничего не найдено")
  if(searchMode&&rows.size>=50)Text("Показаны первые 50 результатов. Уточните поиск.",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
  LazyColumn{items(shown,key={it.optLong("id")}){x->
   val community=section=="communities"||(section=="search"&&kind=="communities")
   Surface(onClick={onOpen(if(community)"c/"+x.optString("slug") else "u/"+x.optString("username"))}){
    if(section=="friends"&&!allPeople){
     val friend=x.toContact()
     Row(Modifier.fillMaxWidth().padding(vertical=9.dp),verticalAlignment=Alignment.CenterVertically){
      SocialAvatar(api,friend.avatar,friend.name,56.dp)
      Spacer(Modifier.width(12.dp))
      Column(Modifier.weight(1f)){
       Text(friend.name,style=MaterialTheme.typography.titleMedium,maxLines=2,overflow=androidx.compose.ui.text.style.TextOverflow.Ellipsis)
       if(friend.username.isNotBlank()&&!Regex("id_[0-9a-f]{20,}",RegexOption.IGNORE_CASE).matches(friend.username))
        Text("@${friend.username}",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant,maxLines=1,overflow=androidx.compose.ui.text.style.TextOverflow.Ellipsis)
       Row {
        IconButton(onClick={onOpen("im/u/${friend.id}")}){
         Icon(Icons.Outlined.ChatBubbleOutline,"Написать сообщение · ${friend.name}",tint=MaterialTheme.colorScheme.primary)
        }
        IconButton(onClick={onCall(x)}){
         Icon(Icons.Outlined.Call,"Позвонить · ${friend.name}",tint=MaterialTheme.colorScheme.primary)
        }
       }
      }
      Icon(Icons.Outlined.ChevronRight,null,tint=MaterialTheme.colorScheme.onSurfaceVariant)
     }
    }else Row(Modifier.fillMaxWidth().padding(vertical=14.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
     SocialAvatar(api,x.optString("avatar_url"),title(x),52.dp)
     Column(Modifier.weight(1f)){Text(title(x),style=MaterialTheme.typography.titleMedium);Text(if(community)"${x.optInt("members_count")} участников" else "@${x.optString("username")}",style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)}
    }
   }
  }}
 }
}
