package com.socialnet.mobile

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable internal fun ConnectionSettingsPage(title:String,onBack:()->Unit,content:@Composable ColumnScope.()->Unit) {
 Scaffold(contentWindowInsets=WindowInsets(0,0,0,0),containerColor=MaterialTheme.colorScheme.surfaceContainerLow,topBar={
  CenterAlignedTopAppBar(title={Text(title,style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.SemiBold)},
   windowInsets=WindowInsets(0,0,0,0),
   colors=TopAppBarDefaults.centerAlignedTopAppBarColors(containerColor=MaterialTheme.colorScheme.surfaceContainerLow))
 }) {padding->Column(Modifier.fillMaxSize().padding(padding).verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(16.dp),content=content)}
}

@Composable internal fun ConnectionSettingsCard(title:String?=null,content:@Composable ColumnScope.()->Unit) {
 Surface(Modifier.fillMaxWidth(),shape=RoundedCornerShape(26.dp),color=MaterialTheme.colorScheme.surface) {
  Column(Modifier.padding(20.dp),verticalArrangement=Arrangement.spacedBy(14.dp)) {
   if(title!=null)Text(title,color=MaterialTheme.colorScheme.primary,style=MaterialTheme.typography.titleMedium,fontWeight=FontWeight.SemiBold)
   content()
  }
 }
}

@Composable fun ProxyScreen(onBack:()->Unit){
 val context=LocalContext.current
 val store=remember{ProxySettings(context)}
 val scope=rememberCoroutineScope()
 var servers by remember{mutableStateOf(store.servers())}
 var selected by remember{mutableStateOf(store.selectedId())}
 var lastSelected by rememberSaveable{mutableStateOf(selected)}
 var editing by rememberSaveable{mutableStateOf(false)}
 var name by rememberSaveable{mutableStateOf("")}
 var host by rememberSaveable{mutableStateOf("")}
 var port by rememberSaveable{mutableStateOf("1080")}
 var note by remember{mutableStateOf("")}
 var formError by remember{mutableStateOf("")}
 var checking by remember{mutableStateOf<String?>(null)}
 var removal by remember{mutableStateOf<SocksServer?>(null)}
 fun back(){if(editing)editing=false else onBack()}
 fun select(id:String){store.select(id);selected=id;if(id.isNotEmpty())lastSelected=id;note=if(id.isEmpty())"Прямое подключение включено" else "Прокси выбран для новых запросов"}
 BackHandler(onBack=::back)
 ConnectionSettingsPage(if(editing)"Добавить прокси" else "Настройки прокси",::back){
  if(editing){
   ConnectionSettingsCard("Тип подключения"){
    Row(verticalAlignment=Alignment.CenterVertically){Text("SOCKS5",Modifier.weight(1f),style=MaterialTheme.typography.titleMedium);RadioButton(selected=true,onClick=null)}
    Text("Сервер без логина и пароля",color=MaterialTheme.colorScheme.onSurfaceVariant)
   }
   ConnectionSettingsCard("Сервер"){
    OutlinedTextField(host,{host=it;formError=""},label={Text("Адрес сервера")},placeholder={Text("proxy.example.com")},singleLine=true,modifier=Modifier.fillMaxWidth(),shape=RoundedCornerShape(14.dp),keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Uri))
    OutlinedTextField(port,{port=it.filter(Char::isDigit).take(5);formError=""},label={Text("Порт")},singleLine=true,modifier=Modifier.fillMaxWidth(),shape=RoundedCornerShape(14.dp),keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Number))
    OutlinedTextField(name,{name=it.take(80)},label={Text("Название, необязательно")},singleLine=true,modifier=Modifier.fillMaxWidth(),shape=RoundedCornerShape(14.dp))
    if(formError.isNotEmpty())Text(formError,color=MaterialTheme.colorScheme.error)
    Button(modifier=Modifier.fillMaxWidth().heightIn(min=48.dp),enabled=host.isNotBlank()&&(port.toIntOrNull()?:0) in 1..65535,onClick={
     try{store.save(SocksServer(java.util.UUID.randomUUID().toString(),name.trim(),host.trim(),port.toInt()));servers=store.servers();editing=false;host="";name="";port="1080";note="Сервер сохранён. Проверьте его и выберите для подключения."}
     catch(e:Exception){formError=e.message?:"Не удалось сохранить сервер"}
    }){Text("Сохранить сервер")}
   }
  }else{
   ConnectionSettingsCard{
    Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
     Column(Modifier.weight(1f)){Text("Использовать прокси",style=MaterialTheme.typography.titleMedium);Text(if(selected.isEmpty())"Выключено" else "SOCKS5",color=MaterialTheme.colorScheme.onSurfaceVariant)}
     Switch(checked=selected.isNotEmpty(),onCheckedChange={enabled->
      if(!enabled)select("") else {
       val server=servers.firstOrNull{it.id==lastSelected}?:servers.firstOrNull()
       if(server==null){editing=true;formError=""}else select(server.id)
      }
     })
    }
   }
   ConnectionSettingsCard("Подключения"){
    if(servers.isEmpty())Text("Добавьте свой сервер SOCKS5",color=MaterialTheme.colorScheme.onSurfaceVariant)
    servers.forEach{s->
     Column{
      Row(Modifier.fillMaxWidth().clickable{select(s.id)}.padding(vertical=6.dp),verticalAlignment=Alignment.CenterVertically){
       Column(Modifier.weight(1f)){Text(s.name.ifBlank{s.host},fontWeight=FontWeight.Medium);Text("${s.host}:${s.port}",style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)}
       RadioButton(selected=selected==s.id,onClick={select(s.id)})
      }
      Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){
       TextButton(enabled=checking==null,onClick={checking=s.id;scope.launch{try{note="${s.name.ifBlank{s.host}}: доступен, ${store.check(s)} мс до SocialNet"}catch(e:CancellationException){throw e}catch(e:Exception){note="Проверка не пройдена: ${e.message}"}finally{checking=null}}}){Text(if(checking==s.id)"Проверяем…" else "Проверить")}
       TextButton(onClick={removal=s}){Text("Удалить",color=MaterialTheme.colorScheme.error)}
      }
     }
     HorizontalDivider(color=MaterialTheme.colorScheme.outlineVariant)
    }
    Row(Modifier.fillMaxWidth().clickable{formError="";editing=true}.padding(vertical=10.dp),verticalAlignment=Alignment.CenterVertically){Icon(Icons.Outlined.Add,null,tint=MaterialTheme.colorScheme.primary);Text("Добавить прокси",Modifier.weight(1f).padding(horizontal=12.dp),color=MaterialTheme.colorScheme.primary);Icon(Icons.Outlined.ChevronRight,null)}
   }
   if(checking!=null)LinearProgressIndicator(Modifier.fillMaxWidth())
   if(note.isNotEmpty())Text(note,Modifier.padding(horizontal=8.dp),color=MaterialTheme.colorScheme.onSurfaceVariant)
  }
  Text("Прокси используется для API и сообщений. При ошибке прямое подключение автоматически не включается.",Modifier.padding(horizontal=8.dp),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
  ConnectionSettingsCard("Звонки и медиа"){
   Text("Звонки используют отдельное подключение WebRTC. Веб-разделы, музыка и видео также могут подключаться напрямую. SOCKS5 не заменяет VPN для всего приложения.",style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
  }
 }
 removal?.let{s->AlertDialog(onDismissRequest={removal=null},title={Text("Удалить прокси?")},text={Text(if(selected==s.id)"${s.name.ifBlank{s.host}} будет удалён. Включится прямое подключение." else s.name.ifBlank{s.host})},confirmButton={TextButton(onClick={store.remove(s.id);servers=store.servers();selected=store.selectedId();removal=null;note="Сервер удалён"}){Text("Удалить")}},dismissButton={TextButton(onClick={removal=null}){Text("Отмена")}})}
}
