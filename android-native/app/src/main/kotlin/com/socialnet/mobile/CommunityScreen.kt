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
 val scope=rememberCoroutineScope();val context=LocalContext.current
 suspend fun load(){val value=api.request("/communities/by-slug/"+android.net.Uri.encode(slug));c=value;name=value.optString("name");description=value.optString("description");closed=value.optString("visibility")=="closed"}
 fun run(block:suspend()->Unit){if(busy)return;busy=true;error="";note="";scope.launch{try{block()}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message?:"Ошибка"}finally{busy=false}}}
 LaunchedEffect(slug){run{load()}}
 BackHandler{if(page.isNotEmpty())page="" else onBack()}
 val id=c?.optLong("id")?:0;val role=c?.optString("my_role");val admin=role in listOf("owner","admin")
 Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(16.dp)){

  Text(c?.optString("name")?:"Сообщество",style=MaterialTheme.typography.headlineSmall)
  if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
  if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
  if(note.isNotBlank())Text(note)
  if(c!=null)when(page){
   "manage"->{
    Text("Управление",style=MaterialTheme.typography.titleLarge)
    SocialTextField(name,{name=it.take(100)},label={Text("Название")},modifier=Modifier.fillMaxWidth())
    SocialTextField(description,{description=it.take(2000)},label={Text("Описание")},modifier=Modifier.fillMaxWidth())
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
    if(!admin) CommunityMaterials(api, id, slug)
    if(admin)Text("Баланс: ${wallet?.optLong("balance")?:0} монет")
    CoinActionButton(api,CoinAction.Club(id,slug),enabled=!busy){
     if(admin)run{wallet=api.request("/communities/$id/wallet", allowOffline=false)}
    }
    if(role=="owner")CoinActionButton(api,CoinAction.Payout(id,slug),enabled=!busy){
     run{wallet=api.request("/communities/$id/wallet",allowOffline=false)}
    }
    val tx=wallet?.optJSONObject("transactions")?.optJSONArray("items")
    if(tx!=null)for(i in 0 until tx.length()){val t=tx.getJSONObject(i);Text("${t.optString("created_at").take(10)} · ${t.optString("direction")} · ${t.optLong("amount")} монет")}
   }
   else->{
    Text("${c!!.optInt("members_count")} участников")
    Text(description.ifBlank{"Описание пока не заполнено"})
    if(admin)OutlinedButton(onClick={page="manage"}){Text("Управление сообществом")}
    OutlinedButton(onClick={page="qr"}){Text("QR-код")}
    OutlinedButton(onClick={page="money";if(admin)run{wallet=api.request("/communities/$id/wallet",allowOffline=false)}}){Text("Монетизация")}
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
  NotificationSoundSetting()
  FirebasePushSetting()
  NotificationDeliveryStatus(showConfigure=false){}
  BackgroundNotificationSetting()
  settings?.let{s->ListItem(headlineContent={Text("Уведомления от сервера")},supportingContent={Text("Сообщения и события с учётом тихих часов")},trailingContent={Switch(s.optBoolean("push_enabled",true),{checked->settings=JSONObject(s.toString()).put("push_enabled",checked);saved=false})})}
  if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
  if(saved)Text("Сохранено")
  Text("Какие события получать",style=MaterialTheme.typography.titleMedium)
  Text("Выберите события, о которых хотите получать уведомления.",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
  types.distinct().forEach{type->ListItem(headlineContent={Text(notificationTypeName(type))},trailingContent={Switch(type !in muted,{checked->muted=if(checked)muted-type else muted+type;saved=false})})}
  Button(enabled=settings!=null&&!busy,onClick={busy=true;scope.launch{try{val body=JSONObject(settings.toString()).put("muted_types",org.json.JSONArray(muted.toList()));api.update("/users/me/notification-settings",body);saved=true;error=""}catch(e:Exception){error=e.message?:"Ошибка"}finally{busy=false}}}){Text("Сохранить")}
 }
}

@Composable
private fun CommunityMaterials(api: SocialnetApi, id: Long, slug: String) {
    var version by remember(api, id) { mutableIntStateOf(0) }
    var result by remember(api, id, version) { mutableStateOf<JSONObject?>(null) }
    var failed by remember(api, id, version) { mutableStateOf(false) }
    LaunchedEffect(api, id, version) {
        try { result = api.fresh("/studio?panel=1&community=$id") }
        catch (e: CancellationException) { throw e }
        catch (_: Exception) { failed = true }
    }
    if (failed) TextButton({ version++ }) { Text("Загрузить материалы ещё раз") }
    val panel = result ?: return
    val price = panel.optLong("price")
    when {
        !panel.isNull("until") -> Text("Доступ к материалам до ${coinDate(panel.getString("until"))}")
        price > 0L && panel.optBoolean("member") -> {
            Text("Материалы сообщества · $price монет за 30 дней без автопродления")
            CoinActionButton(api, CoinAction.Pass(id, slug, price)) { version++ }
        }
        price > 0L -> Text("Для подписки на материалы вступите в сообщество.")
    }
    panel.objectItems("notes").forEach { note ->
        Text(coinDate(note.getString("created_at")), style = MaterialTheme.typography.bodySmall)
        Text(note.getString("body"))
    }
}

@Composable
internal fun PayoutRecipients(api: SocialnetApi, id: Long, owner: Long, selected: String, enabled: Boolean, pick: (String) -> Unit) {
    var after by remember { mutableLongStateOf(0L) }
    var retry by remember { mutableIntStateOf(0) }
    var page by remember(after, retry) { mutableStateOf<JSONObject?>(null) }
    var expanded by remember { mutableStateOf(false) }
    var failed by remember(after, retry) { mutableStateOf(false) }
    LaunchedEffect(api, id, after, retry) {
        try { page = api.fresh("/communities/$id/members?limit=50&after=$after") }
        catch (e: CancellationException) { throw e }
        catch (_: Exception) { failed = true }
    }
    val options = page?.objectItems().orEmpty().filter { it.optLong("id") > 0 && it.optLong("id") != owner }
    if (failed) TextButton({ retry++ }) { Text("Повторить загрузку участников") }
    else if (page == null) LinearProgressIndicator(Modifier.fillMaxWidth())
    else if (options.isEmpty()) Text("На этой странице других участников нет.")
    Box {
        OutlinedButton({ expanded = true }, enabled = enabled && options.isNotEmpty()) {
            Text(if (selected.isBlank()) "Выбрать участника" else "@$selected")
        }
        DropdownMenu(expanded, { expanded = false }) {
            options.forEach { user ->
                DropdownMenuItem(text = { Text("${user.optString("first_name")} ${user.optString("last_name")} · @${user.optString("username")}") },
                    onClick = { expanded = false; pick(user.getString("username")) })
            }
        }
    }
    val next = page?.optLong("next_cursor")?.takeIf { it > 0 && it != after }
    Row {
        if (after > 0) TextButton({ after = 0L; pick("") }, enabled = enabled) { Text("В начало") }
        if (next != null) TextButton({ after = next; pick("") }, enabled = enabled) { Text("Следующие") }
    }
}
