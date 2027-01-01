package com.socialnet.mobile

import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.json.JSONObject

@Composable private fun SettingsRow(title:String,subtitle:String="",icon:ImageVector=Icons.Outlined.ChevronRight,onClick:()->Unit){
 Row(Modifier.fillMaxWidth().clickable(onClick=onClick).padding(vertical=18.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(18.dp)){
 Icon(icon,null,tint=MaterialTheme.colorScheme.primary,modifier=Modifier.size(28.dp))
 Column(Modifier.weight(1f)){Text(title,style=MaterialTheme.typography.titleMedium);if(subtitle.isNotBlank())Text(subtitle,color=MaterialTheme.colorScheme.onSurfaceVariant)}
 }
}

@Composable fun NativeSettings(api:SocialnetApi,ownerId:Long=0,onBack:()->Unit,onLogout:()->Unit,privacyOnly:Boolean=false){
 var commands by remember(ownerId){mutableStateOf(false)}
 if(commands && ownerId>0) AssistantCommands(ownerId,onClose={commands=false})
 var page by androidx.compose.runtime.saveable.rememberSaveable(privacyOnly){mutableStateOf(if(privacyOnly)"Приватность" else "Настройки")};var user by remember{mutableStateOf<JSONObject?>(null)}
 var error by remember{mutableStateOf("")};var busy by remember{mutableStateOf(false)}
 val scope=rememberCoroutineScope();val context=LocalContext.current
 var authAppearance by remember{mutableStateOf(false)}
 var authBackground by remember{mutableStateOf(AuthBackground.read(context))}
 var choice by remember{mutableStateOf<Pair<String,String>?>(null)}
 fun update(key:String,value:Any){busy=true;scope.launch{try{user=api.update("/users/me/privacy",JSONObject().put(key,value),"PATCH");error=""}catch(e:Exception){error=e.message?:"Не удалось сохранить"}finally{busy=false}}}
 LaunchedEffect(Unit){try{user=api.request("/users/me")}catch(e:Exception){error=e.message?:"Не удалось загрузить"}}
 BackHandler{if(privacyOnly||page=="Настройки")onBack()else page="Настройки"}
 if(page=="Диагностика"){DiagnosticsScreen(api){page="Настройки"};return}
 if(page=="Уведомления"){NotificationPreferences(api){page="Настройки"};return}
 if(page=="Прокси"){ProxyScreen{page="Данные и память"};return}
 if(page=="Данные и память"){DataStorageSettings(onBack={page="Настройки"},onProxy={page="Прокси"});return}
 Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)){
 Text(page,style=MaterialTheme.typography.headlineMedium,modifier=Modifier.padding(bottom=22.dp))
 if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
 if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
 when(page){
 "Подключение"->{SettingsRow("Прокси","SOCKS5 · список серверов и проверка"){page="Прокси"}}
 "Настройки"->{
 user?.let{AudiencePreference(it.optLong("id"))}
 user?.let{Text((it.optString("first_name")+" "+it.optString("last_name")).trim(),style=MaterialTheme.typography.headlineSmall);Text("@"+it.optString("username"),color=MaterialTheme.colorScheme.onSurfaceVariant)}
 SettingsRow("Уведомления",icon=Icons.Outlined.Notifications){page="Уведомления"}
 HorizontalDivider()
 SettingsRow("Аккаунт",icon=Icons.Outlined.Person){page="Аккаунт"}
 if(ownerId>0) SettingsRow("Сценарии и команды","Иду на работу · Иду спать · За рулём",Icons.Outlined.Mic){commands=true}
 SettingsRow("Приложение",icon=Icons.Outlined.Settings){page="Приложение"}
 SettingsRow("Данные и память","Экономия трафика, кэш и подключение",Icons.Outlined.Storage){page="Данные и память"}
 SettingsRow("Подключение",icon=Icons.Outlined.Settings){page="Подключение"}
 SettingsRow("Приватность",icon=Icons.Outlined.Lock){page="Приватность"}
 SettingsRow("Чёрный список",icon=Icons.Outlined.Block){page="Чёрный список"}
 HorizontalDivider()
 SettingsRow("Обновление приложения","Проверка версии и установка APK",Icons.Outlined.SystemUpdate){context.startActivity(Intent(context,UpdateActivity::class.java))}
 SettingsRow("О приложении",icon=Icons.Outlined.Info){page="О приложении"}
 SettingsRow("Диагностика","Подключение, сбои и отчёт для поддержки",Icons.Outlined.BugReport){page="Диагностика"}
 TextButton(onClick=onLogout){Text("Выйти",color=MaterialTheme.colorScheme.error)}
 }
 "Приватность"->{
 val privacy=user?.optJSONObject("privacy")
 Text("Моя страница",style=MaterialTheme.typography.titleLarge)
 listOf("profile_visibility" to "Кто видит мой профиль","friends_visibility" to "Кто видит список друзей","online_visibility" to "Кто видит, что я онлайн","message_privacy" to "Кто может писать мне сообщения").forEach{(key,title)->
 val current=privacy?.optString(key).orEmpty();val label=mapOf("everyone" to "Все пользователи","friends" to "Друзья","only_me" to "Только я","nobody" to "Никто")[current]?:"Загрузка…"
 SettingsRow(title,label){if(privacy!=null&&!busy)choice=key to title}
 }
 HorizontalDivider()
 Row(Modifier.padding(vertical=18.dp),verticalAlignment=Alignment.CenterVertically){Column(Modifier.weight(1f)){Text("Показывать в поиске");Text("Другие пользователи смогут найти профиль",color=MaterialTheme.colorScheme.onSurfaceVariant)};Switch(privacy?.optBoolean("searchable")?:false,{update("searchable",it)},enabled=privacy!=null&&!busy)}
 }
 "Аккаунт"->{user?.let{ProfileSettings(api,it){user=it}}}
 "Чёрный список"->{BlockedSettings(api)}
 "Приложение"->{
 com.socialnet.mobile.theme.AppearanceSettings()
 HorizontalDivider()
 HeaderLightsSettings()
 HorizontalDivider()
 PanelSettings()
 HorizontalDivider()
 DevicePrivacySettings()
 HorizontalDivider()
 SettingsRow("Фон входа и регистрации",authBackground.title,Icons.Outlined.Palette){authAppearance=true}
 HorizontalDivider()
 Text("Системные настройки",style=MaterialTheme.typography.titleLarge)
 SettingsRow("Разрешения приложения","Уведомления, файлы и другие разрешения",Icons.Outlined.Security){context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+context.packageName)))}
 SettingsRow("Размер шрифта","Используется размер, выбранный в Android",Icons.Outlined.TextFields){context.startActivity(Intent(Settings.ACTION_DISPLAY_SETTINGS))}
 SettingsRow("Уведомления Android",icon=Icons.Outlined.Notifications){context.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,context.packageName))}
 HorizontalDivider()
 Text("Медиа",style=MaterialTheme.typography.titleLarge,modifier=Modifier.padding(top=20.dp))
 Text("Музыка продолжает играть при сворачивании приложения. Скачанные треки доступны без сети.",Modifier.padding(vertical=16.dp))
 }
 "О приложении"->{Text("socialnet",style=MaterialTheme.typography.displaySmall);Text("Версия ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})",Modifier.padding(vertical=24.dp));Text("Нативное приложение Android");ReleaseNotes()}
 }
 }
 if(authAppearance)AuthBackgroundDialog(authBackground,{authBackground=it;AuthBackground.save(context,it)},{authAppearance=false})
 choice?.let{(key,title)->AlertDialog(onDismissRequest={choice=null},title={Text(title)},text={Column{listOf("everyone" to "Все пользователи","friends" to "Друзья",(if(key=="message_privacy")"nobody" else "only_me") to (if(key=="message_privacy")"Никто" else "Только я")).forEach{(value,label)->TextButton(onClick={choice=null;update(key,value)}){Text(label)}}}},confirmButton={TextButton(onClick={choice=null}){Text("Отмена")}})}
}

@Composable private fun ProfileSettings(api:SocialnetApi,user:JSONObject,onSaved:(JSONObject)->Unit){
 val fields=listOf("first_name" to "Имя","last_name" to "Фамилия","city" to "Город","status_text" to "Статус","about" to "О себе")
 val values=remember{mutableStateMapOf<String,String>().apply{fields.forEach{put(it.first,user.optString(it.first))}}}
 var busy by remember{mutableStateOf(false)};var message by remember{mutableStateOf("")};val scope=rememberCoroutineScope()
 fields.forEach{(key,title)->SocialTextField(values[key].orEmpty(),{values[key]=it},label={Text(title)},modifier=Modifier.fillMaxWidth().padding(bottom=12.dp),enabled=!busy)}
 Button(enabled=!busy,onClick={busy=true;scope.launch{try{val body=JSONObject();values.forEach{(k,v)->body.put(k,v)};onSaved(api.update("/users/me",body,"PATCH"));message="Сохранено"}catch(e:Exception){message=e.message?:"Ошибка сохранения"}finally{busy=false}}}){Text("Сохранить")};Text(message)
}

@Composable private fun BlockedSettings(api:SocialnetApi){
 var users by remember{mutableStateOf(listOf<JSONObject>())};var error by remember{mutableStateOf("")};var loading by remember{mutableStateOf(true)};val scope=rememberCoroutineScope()
 LaunchedEffect(Unit){try{users=api.request("/blocks").objectItems()}catch(e:Exception){error=e.message?:"Ошибка"}finally{loading=false}}
 if(loading)CircularProgressIndicator()
 if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
 if(!loading&&error.isBlank()&&users.isEmpty())Text("В чёрном списке пока никого нет.",Modifier.padding(vertical=40.dp),color=MaterialTheme.colorScheme.onSurfaceVariant)
 users.forEach{u->Row(verticalAlignment=Alignment.CenterVertically){Text(u.optString("first_name")+" "+u.optString("last_name"),Modifier.weight(1f));TextButton(onClick={scope.launch{try{api.update("/users/${u.getLong("id")}/block",JSONObject(),"DELETE");users=users.filter{it.optLong("id")!=u.optLong("id")}}catch(e:Exception){error=e.message?:"Ошибка"}}}){Text("Разблокировать")}}}
}
