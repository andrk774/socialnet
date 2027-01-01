package com.socialnet.mobile
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.font.FontWeight
import kotlinx.coroutines.CancellationException

@Composable fun SocialMenu(name:String,api:SocialnetApi,onOpen:(String)->Unit,onLogout:()->Unit,onAccounts:()->Unit = {}){
 val context=androidx.compose.ui.platform.LocalContext.current
 var full by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(false) }
 fun openMenuItem(path:String) {
    val section=if(path=="feed") "" else path
    val route=section.substringBefore('?')
    if(!full || path=="trails" || isArcadePath(path) || path=="workshops" ||
        (bundledEntry("/"+route)==null && route!="wallet")) { onOpen(path);return }
    context.startActivity(android.content.Intent(context,SectionActivity::class.java)
        .putExtra("url",BuildConfig.SERVER_URL.trimEnd('/')+"/"+section).putExtra("fullClient",true))
 }
 var accountMenu by remember{mutableStateOf(false)}
 var aiSupported by remember{mutableStateOf(false)}
 LaunchedEffect(api){try{aiSupported=api.request("/ai/status").optBoolean("text")}catch(e:CancellationException){throw e}catch(_:Exception){aiSupported=false}}
 var advertisingSupported by remember{mutableStateOf(false)}
 var avatar by remember{mutableStateOf("")}
 var staff by remember(api){mutableStateOf(false)};var username by remember{mutableStateOf("")};var error by remember{mutableStateOf("")};var query by remember{mutableStateOf("")}
 LaunchedEffect(api){try{val me=api.request("/users/me",allowOffline=false);username=me.getString("username");staff=canManageSocial(me);avatar=me.optString("avatar_url")}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty()}}
 LaunchedEffect(api){try{advertisingSupported=api.request("/ads/settings").optString("mode")=="test"}catch(e:CancellationException){throw e}catch(_:Exception){advertisingSupported=false}}
 var tv by remember { mutableStateOf(false) }
 if (tv) TvOutput(null) { tv = false }
 val groups=listOf(
 "Общение" to listOf("ИИ-ассистент" to "assistant","Лента" to "feed","Мои ленты" to "feeds","Сообщения" to "im","Люди рядом" to "nearby","Звонки" to "calls","Уведомления" to "notifications","Сообщества" to "communities","Друзья" to "friends","Поиск" to "search","Знакомства" to "dating","Эфиры" to "live"),
 "Путешествия" to listOf("Карта публикаций" to "search/geo","Маршруты" to "trails","Походы" to "hikes","Записать трек" to "record","Попутчики" to "companions","Подвоз" to "rides","Статьи" to "articles","Сборы" to "fundraisers","Офлайн" to "offline"),
 "Медиатека" to listOf("Идеи" to "ideas","Мастер-классы" to "workshops","Кабинет автора" to "studio","Фото" to "photos","Музыка" to "music","Видео" to "videos","Клипы" to "clips","Закладки" to "bookmarks","Документы" to "documents","Отложенные" to "scheduled"),
 "Профиль" to listOf("Расширенная анкета" to "edit","Как видят мой профиль" to "profile-preview","Подборки" to "collections","История комментариев" to "help/comments","Обращения" to "support","Мои жалобы" to "reports/mine","Управление данными" to "data_protection"),
 "Инструменты" to listOf("Заявки" to "forms","Запись и расписание" to "booking","Согласования" to "workflows","Аналитика автора" to "studio/insights","Статистика" to "statistics","Обучение" to "learn","Подкасты и книги" to "spoken"),
 "Покупки" to listOf("Маркет" to "market","Цифровые товары" to "digital","Мои покупки" to "digital?library=1","Монеты" to "coins","Бонусы" to "loyalty"),
 "Игры" to listOf("Достижения и рекорды" to "games","Ледовый рейд · Морской бой" to "static/games/fleet/index.html","Офлайн-игры" to "static/games/index.html","Тетрис" to "static/games/tetris/index.html","Все игры" to "services?tab=game"),
 "Сервисы" to listOf("Реклама" to "ads","Сервисы" to "services","Кошелёк" to "wallet","Плюс" to "plus","Настройки" to "settings","Админка" to "admin"),
 "Информация" to listOf("Авторам" to "authors","Для сообществ" to "business","Разработчикам" to "developers","О socialnet" to "about","Правовая информация" to "legal-info","Защита данных" to "legal/privacy","Цифровой комфорт" to "safety","Помощь" to "help"))

 Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.surface).verticalScroll(rememberScrollState()).padding(horizontal=16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
 Surface(shape=RoundedCornerShape(24.dp),color=MaterialTheme.colorScheme.surface,modifier=Modifier.fillMaxWidth()){
  Column{
   ListItem(headlineContent={Text(name,style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold)},supportingContent={Text(if(username.isNotBlank())"@$username"else "Загрузка профиля…")},leadingContent={SocialAvatar(api,avatar,name,56.dp)},trailingContent={Box{
    IconButton(onClick={accountMenu=true}){Icon(Icons.Outlined.MoreHoriz,"Меню аккаунта")}
    SocialDropdownMenu(expanded=accountMenu,onDismissRequest={accountMenu=false}){
     SocialDropdownMenuItem(text={Text("Мой профиль")},leadingIcon={Icon(Icons.Outlined.Person,null)},enabled=username.isNotBlank(),onClick={accountMenu=false;onOpen("u/$username")})
     SocialDropdownMenuItem(text={Text("Сменить аккаунт")},leadingIcon={Icon(Icons.Outlined.SwitchAccount,null)},onClick={accountMenu=false;onAccounts()})
     SocialDropdownMenuItem(text={Text("Настройки")},leadingIcon={Icon(Icons.Outlined.Settings,null)},onClick={accountMenu=false;onOpen("settings")})
     SocialDropdownMenuItem(text={Text("Помощь")},leadingIcon={Icon(Icons.Outlined.HelpOutline,null)},onClick={accountMenu=false;onOpen("help")})
     HorizontalDivider()
     SocialDropdownMenuItem(text={Text("Выйти",color=MaterialTheme.colorScheme.error)},leadingIcon={Icon(Icons.Outlined.Logout,null,tint=MaterialTheme.colorScheme.error)},onClick={accountMenu=false;onLogout()})
    }
   }},modifier=Modifier.clickable(enabled=username.isNotBlank()){onOpen("u/$username")}.padding(vertical=8.dp))
   Row(Modifier.fillMaxWidth().padding(start=16.dp,end=16.dp,bottom=12.dp),horizontalArrangement=Arrangement.spacedBy(8.dp)){
    FilledTonalButton(enabled=username.isNotBlank(),onClick={onOpen("u/$username")},modifier=Modifier.weight(1f)){Text("Мой профиль")}
    OutlinedButton(onClick={onOpen("wallet")},modifier=Modifier.weight(1f)){Icon(Icons.Outlined.AccountBalanceWallet,null,Modifier.size(18.dp));Spacer(Modifier.width(6.dp));Text("Кошелёк")}
   }
  }
 }
 if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
 OutlinedButton(onClick = { tv = true }, modifier = Modifier.fillMaxWidth()) {
  TvIcon()
  Spacer(Modifier.width(10.dp))
  Text("На телевизор")
 }
 SocialSearch(query,{query=it},"Найти раздел",Modifier.fillMaxWidth())
 SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
    listOf("Приложение","Все функции сайта").forEachIndexed { index,label ->
        SegmentedButton(selected=full==(index==1),onClick={full=index==1},
            shape=SegmentedButtonDefaults.itemShape(index,2)) {Text(label)}
    }
 }
 if(full) Text("Полные версии разделов откроются внутри SocialNet. Для работы с данными нужен интернет.",
     style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
 val term = query.trim()
 val visible = groups.mapNotNull { (group, entries) ->
    val links = entries.filter { (title, path) ->
        (title.contains(term, true) || group.contains(term, true)) &&
            (path != "assistant" || aiSupported) && (path != "ads" || advertisingSupported) &&
            (path != "admin" || staff)
    }
    if (links.isEmpty()) null else group to links
 }
 if (visible.isEmpty()) {
    Text("Разделы не найдены", style = MaterialTheme.typography.titleMedium)
    TextButton(onClick = { query = "" }) { Text("Показать все разделы") }
 }
 val colors = MaterialTheme.colorScheme
 BoxWithConstraints(Modifier.fillMaxWidth()) {
    val scale = androidx.compose.ui.platform.LocalDensity.current.fontScale.coerceAtLeast(1f)
    val columns = (maxWidth.value / (164f * scale)).toInt().coerceIn(1, 4)
    Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
        visible.forEach { (group, links) ->
            val (fill, ink) = when (group) {
                "Медиатека", "Игры" -> colors.tertiaryContainer to colors.onTertiaryContainer
                "Путешествия", "Сервисы" -> colors.secondaryContainer to colors.onSecondaryContainer
                else -> colors.primaryContainer to colors.onPrimaryContainer
            }
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(group, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold)
                    Text(links.size.toString(), style = MaterialTheme.typography.labelMedium,
                        color = colors.onSurfaceVariant)
                }
                links.chunked(columns).forEach { linksInRow ->
                    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        linksInRow.forEach { (title, path) ->
                            Surface(onClick = { openMenuItem(path) }, shape = RoundedCornerShape(16.dp),
                                color = colors.surfaceContainerLow,
                                modifier = Modifier.weight(1f).fillMaxHeight()) {
                                Row(Modifier.heightIn(min = 60.dp).padding(10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                                    Box(Modifier.size(34.dp).background(fill, RoundedCornerShape(11.dp)),
                                        contentAlignment = Alignment.Center) {
                                        Icon(sectionIcon(path), null, Modifier.size(21.dp), tint = ink)
                                    }
                                    Text(title, style = MaterialTheme.typography.labelLarge)
                                }
                            }
                        }
                        repeat(columns - linksInRow.size) { Spacer(Modifier.weight(1f)) }
                    }
                }
            }
        }
    }
 }
 TextButton(onClick=onLogout,modifier=Modifier.padding(8.dp)){Icon(Icons.Outlined.Logout,null);Text("Выйти из аккаунта")}
 }
}

private fun sectionIcon(path:String)=when(path){
 "static/games/fleet/index.html","static/games/tetris/index.html","services?tab=game"->Icons.Outlined.SportsEsports
 "games","static/games/index.html" -> Icons.Outlined.SportsEsports
 "edit","profile-preview" -> Icons.Outlined.Person
 "market","digital","digital?library=1" -> Icons.Outlined.ShoppingBag
 "loyalty","coins" -> Icons.Outlined.Stars
 "support","reports/mine","help/comments" -> Icons.Outlined.Forum
 "collections","learn","spoken" -> Icons.Outlined.CollectionsBookmark
 "forms","booking","workflows" -> Icons.Outlined.EventNote
 "statistics","studio/insights" -> Icons.Outlined.BarChart
 "friends","dating" -> Icons.Outlined.People
 "live" -> Icons.Outlined.LiveTv
 "search/geo","trails" -> Icons.Outlined.Map
 "data_protection" -> Icons.Outlined.Shield
 "ideas"->Icons.Outlined.Dashboard
 "studio"->Icons.Outlined.BarChart
 "assistant"->Icons.Outlined.AutoAwesome
 "feed","feeds"->Icons.Outlined.ViewAgenda
 "im"->Icons.Outlined.ChatBubbleOutline
 "nearby"->Icons.Outlined.LocationOn
 "calls"->Icons.Outlined.Call
 "notifications"->Icons.Outlined.Notifications
 "communities","business"->Icons.Outlined.Groups
 "search","companions"->Icons.Outlined.People
 "hikes"->Icons.Outlined.Hiking
 "record"->Icons.Outlined.Route
 "rides"->Icons.Outlined.DirectionsCar
 "articles","authors"->Icons.Outlined.Article
 "fundraisers"->Icons.Outlined.VolunteerActivism
 "offline"->Icons.Outlined.OfflinePin
 "photos"->Icons.Outlined.PhotoCamera
 "music"->Icons.Outlined.MusicNote
 "videos"->Icons.Outlined.PlayCircleOutline
 "clips"->Icons.Outlined.SmartDisplay
 "bookmarks"->Icons.Outlined.BookmarkBorder
 "documents"->Icons.Outlined.FolderOpen
 "scheduled"->Icons.Outlined.Schedule
 "services"->Icons.Outlined.Apps
 "wallet"->Icons.Outlined.AccountBalanceWallet
 "plus"->Icons.Outlined.StarOutline
 "settings"->Icons.Outlined.Settings
 "admin"->Icons.Outlined.AdminPanelSettings
 "developers"->Icons.Outlined.Code
 "help"->Icons.Outlined.HelpOutline
 "legal-info","legal/privacy","safety"->Icons.Outlined.Shield
 else->Icons.Outlined.Info
}
