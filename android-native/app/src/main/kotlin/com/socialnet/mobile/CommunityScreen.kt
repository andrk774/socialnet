package com.socialnet.mobile

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import kotlinx.coroutines.CancellationException
import org.json.JSONObject

@Composable fun CommunityScreen(api:SocialnetApi,slug:String,onBack:()->Unit){
 var c by remember(slug){mutableStateOf<JSONObject?>(null)}
 var page by remember{mutableStateOf("")}
 var name by remember{mutableStateOf("")};var description by remember{mutableStateOf("")}
 var closed by remember{mutableStateOf(false)}
 var error by remember{mutableStateOf("")};var busy by remember{mutableStateOf(false)}
 var note by remember{mutableStateOf("")};var wallet by remember{mutableStateOf<JSONObject?>(null)}
 var amount by remember{mutableStateOf("")};var confirm by remember{mutableStateOf(false)}
 var transactionKey by remember{mutableStateOf(java.util.UUID.randomUUID().toString())}
 val scope=rememberCoroutineScope();val context=LocalContext.current
 suspend fun load(){val value=api.request("/communities/by-slug/"+android.net.Uri.encode(slug));c=value;name=value.optString("name");description=value.optString("description");closed=value.optString("visibility")=="closed"}
 fun run(block:suspend()->Unit){if(busy)return;busy=true;error="";note="";scope.launch{try{block()}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message?:"Ошибка"}finally{busy=false}}}
 LaunchedEffect(slug){run{load()}}
 BackHandler{if(page.isNotEmpty())page="" else onBack()}
 val id=c?.optLong("id")?:0;val role=c?.optString("my_role");val admin=role in listOf("owner","admin")
 if(confirm)AlertDialog(onDismissRequest={confirm=false},title={Text("Поддержать сообщество?")},text={Text("Перевести $amount монет со своего кошелька?")},confirmButton={TextButton(enabled=!busy,onClick={confirm=false;run{api.request("/communities/$id/donate",JSONObject().put("amount",amount.toLong()).put("idempotency_key",transactionKey));transactionKey=java.util.UUID.randomUUID().toString();amount="";note="Пожертвование отправлено"}}){Text("Перевести")}},dismissButton={TextButton(onClick={confirm=false}){Text("Отмена")}})
 Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(16.dp)){

  Text(c?.optString("name")?:"Сообщество",style=MaterialTheme.typography.headlineSmall)
  if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
  if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
  if(note.isNotBlank())Text(note)
  if(c!=null)when(page){
   "manage"->{
    Text("Управление",style=MaterialTheme.typography.titleLarge)
    OutlinedTextField(name,{name=it.take(100)},label={Text("Название")},modifier=Modifier.fillMaxWidth())
    OutlinedTextField(description,{description=it.take(2000)},label={Text("Описание")},modifier=Modifier.fillMaxWidth())
    if(role=="owner")Row{Text("Закрытое сообщество",Modifier.weight(1f));Switch(closed,{closed=it})}
    Button(enabled=admin&&!busy&&name.isNotBlank(),onClick={run{val body=JSONObject().put("name",name.trim()).put("description",description);if(role=="owner")body.put("visibility",if(closed)"closed" else "open");api.update("/communities/$id",body,"PATCH");load();note="Настройки сохранены"}}){Text("Сохранить")}
   }
   "qr"->{
    val url=BuildConfig.SERVER_URL+"c/"+android.net.Uri.encode(slug)
    val bitmap=remember(url){val matrix=com.google.zxing.qrcode.QRCodeWriter().encode(url,com.google.zxing.BarcodeFormat.QR_CODE,600,600);android.graphics.Bitmap.createBitmap(600,600,android.graphics.Bitmap.Config.ARGB_8888).apply{for(y in 0 until 600)for(x in 0 until 600)setPixel(x,y,if(matrix[x,y])android.graphics.Color.BLACK else android.graphics.Color.WHITE)}}
    Text("QR-код сообщества")
    Image(bitmap.asImageBitmap(),"QR-код ссылки на сообщество",Modifier.fillMaxWidth().aspectRatio(1f))
    Text(url)
    if(url.contains("127.0.0.1"))Text("Локальная ссылка: на другом телефоне нужен доступ к тому же серверу.")
    TextButton(onClick={val clip=android.content.ClipData.newPlainText("Сообщество",url);(context.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager).setPrimaryClip(clip)}){Text("Скопировать ссылку")}
   }
   "money"->{
    Text("Монетизация",style=MaterialTheme.typography.titleLarge)
    Text("Поддержка сообщества внутренними монетами socialnet")
    if(admin)Text("Баланс: ${wallet?.optLong("balance")?:0} монет")
    OutlinedTextField(amount,{amount=it.filter(Char::isDigit).take(9)},label={Text("Сумма пожертвования")})
    Button(enabled=!busy&&(amount.toLongOrNull()?:0)>0,onClick={confirm=true}){Text("Поддержать")}
    val tx=wallet?.optJSONObject("transactions")?.optJSONArray("items")
    if(tx!=null)for(i in 0 until tx.length()){val t=tx.getJSONObject(i);Text("${t.optString("created_at").take(10)} · ${t.optString("direction")} · ${t.optLong("amount")} монет")}
   }
   else->{
    Text("${c!!.optInt("members_count")} участников")
    Text(description.ifBlank{"Описание пока не заполнено"})
    if(admin)OutlinedButton(onClick={page="manage"}){Text("Управление сообществом")}
    OutlinedButton(onClick={page="qr"}){Text("QR-код")}
    OutlinedButton(onClick={page="money";if(admin)run{wallet=api.request("/communities/$id/wallet")}}){Text("Монетизация")}
   }
  }
 }
}

@Composable fun NotificationPreferences(api:SocialnetApi,onBack:()->Unit){
 BackHandler(onBack=onBack)
 var settings by remember{mutableStateOf<JSONObject?>(null)};var types by remember{mutableStateOf(listOf<String>())};var muted by remember{mutableStateOf(setOf<String>())}
 var error by remember{mutableStateOf("")};var busy by remember{mutableStateOf(false)};var saved by remember{mutableStateOf(false)};val scope=rememberCoroutineScope()
 LaunchedEffect(Unit){try{val r=api.request("/users/me/notification-settings");settings=r.getJSONObject("settings");val a=r.optJSONArray("available_types");types=a?.let{(0 until it.length()).map{i->it.getString(i)}}?:emptyList();val m=settings!!.optJSONArray("muted_types");muted=m?.let{(0 until it.length()).map{i->it.getString(i)}.toSet()}?:emptySet()}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message?:"Ошибка"}}
 Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(12.dp)){
  Text("Уведомления",style=MaterialTheme.typography.headlineSmall)
  FirebasePushSetting()
  NotificationDeliveryStatus(showConfigure=false){}
  BackgroundNotificationSetting()
  settings?.let{s->ListItem(headlineContent={Text("Уведомления от сервера")},supportingContent={Text("Сообщения и события с учётом тихих часов")},trailingContent={Switch(s.optBoolean("push_enabled",true),{checked->settings=JSONObject(s.toString()).put("push_enabled",checked);saved=false})})}
  if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
  if(saved)Text("Сохранено")
  types.forEach{type->Row{Text(mapOf("admin_service" to "Служебные уведомления","admin_team" to "Сообщения команды SocialNet","like" to "Реакции","comment" to "Комментарии","friend_request" to "Заявки в друзья","friend_accepted" to "Принятые заявки в друзья","friend_accept" to "Принятые заявки в друзья","reply" to "Ответы","mention" to "Упоминания","follow" to "Новые подписчики","message" to "Сообщения")[type]?:"Другие события",Modifier.weight(1f));Switch(type !in muted,{checked->muted=if(checked)muted-type else muted+type;saved=false})}}
  Button(enabled=settings!=null&&!busy,onClick={busy=true;scope.launch{try{val body=JSONObject(settings.toString()).put("muted_types",org.json.JSONArray(muted.toList()));api.update("/users/me/notification-settings",body);saved=true;error=""}catch(e:Exception){error=e.message?:"Ошибка"}finally{busy=false}}}){Text("Сохранить")}
 }
}
