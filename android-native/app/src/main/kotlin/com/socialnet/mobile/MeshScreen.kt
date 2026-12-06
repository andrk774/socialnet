package com.socialnet.mobile

import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.viewmodel.compose.viewModel

@Composable fun MeshScreen(onClose:()->Unit,vm:MeshModel=viewModel()){
 var name by remember{mutableStateOf("")};var room by remember{mutableStateOf("")};var password by remember{mutableStateOf("")};var draft by remember{mutableStateOf("")}
 val lifecycle=LocalLifecycleOwner.current.lifecycle
 DisposableEffect(lifecycle){val observer=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_STOP)vm.stop()};lifecycle.addObserver(observer);onDispose{lifecycle.removeObserver(observer);vm.clear()}}
 val permissions=rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()){result->if(result.values.all{it})vm.start(room,password,name) else vm.permissionDenied()}
 Column(Modifier.fillMaxSize().systemBarsPadding().imePadding().verticalScroll(rememberScrollState()).padding(20.dp),verticalArrangement=Arrangement.spacedBy(16.dp)){
  Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){Text("Рядом",modifier=Modifier.weight(1f),style=MaterialTheme.typography.headlineSmall);TextButton(onClick={vm.clear();onClose()}){Text("Закрыть")}}
  Card(colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.primaryContainer),shape=RoundedCornerShape(16.dp)){Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){Text("Общайтесь без интернета",style=MaterialTheme.typography.titleMedium);Text("Создайте комнату для людей поблизости. Участники знают общий пароль и могут пересылать сообщения. Псевдонимы не подтверждают личность.",style=MaterialTheme.typography.bodyMedium)}}
  if(vm.error.isNotBlank())Text(vm.error,color=MaterialTheme.colorScheme.error)
  Text(vm.status,style=MaterialTheme.typography.bodySmall)
  if(!vm.running){
   OutlinedTextField(name,{if(it.length<=48)name=it},label={Text("Псевдоним")},singleLine=true,modifier=Modifier.fillMaxWidth())
   OutlinedTextField(room,{if(it.length<=64)room=it},label={Text("Название комнаты")},singleLine=true,modifier=Modifier.fillMaxWidth())
   OutlinedTextField(password,{if(it.length<=128)password=it},label={Text("Общий пароль, от 12 символов")},singleLine=true,visualTransformation=PasswordVisualTransformation(),modifier=Modifier.fillMaxWidth())
   Text("На всех телефонах укажите одинаковые комнату и пароль. Включите Bluetooth и Wi-Fi. Интернет и вход в аккаунт не нужны. Требуются Google Play Services.",style=MaterialTheme.typography.bodySmall)
   Button(modifier=Modifier.fillMaxWidth().heightIn(min=48.dp),shape=RoundedCornerShape(12.dp),enabled=!vm.busy&&name.isNotBlank()&&room.isNotBlank()&&password.length>=12,onClick={
    val required=mutableListOf<String>()
    if(Build.VERSION.SDK_INT>=31)required.addAll(listOf(Manifest.permission.BLUETOOTH_SCAN,Manifest.permission.BLUETOOTH_CONNECT,Manifest.permission.BLUETOOTH_ADVERTISE))
    if(Build.VERSION.SDK_INT>=33)required.add(Manifest.permission.NEARBY_WIFI_DEVICES) else required.addAll(listOf(Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION))
    if(Build.VERSION.SDK_INT>=37)required.add("android.permission.ACCESS_LOCAL_NETWORK")
    permissions.launch(required.toTypedArray())
   }){Text(if(vm.busy)"Подготовка…" else "Открыть комнату")}
  }else{
   Text("Оставьте этот экран открытым. При сворачивании передача останавливается. История только в памяти, очередь — до 10 минут и 3 переходов.",style=MaterialTheme.typography.bodySmall)
   TextButton(onClick={vm.stop()}){Text("Отключиться")}
   LazyColumn(Modifier.heightIn(max=130.dp)){items(vm.discovered.filter{d->vm.neighbors.none{it.id==d.id}},key={it.id}){peer->Row{Text(peer.name,Modifier.weight(1f));TextButton(onClick={vm.connect(peer)}){Text("Соединить")}}}}
  }
  LazyColumn(Modifier.heightIn(max=320.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){items(vm.messages,key={it.id}){message->Card(Modifier.fillMaxWidth()){Column(Modifier.padding(10.dp)){Text(message.alias,style=MaterialTheme.typography.labelLarge);Text(message.text)}}}}
  if(vm.running){OutlinedTextField(draft,{if(it.toByteArray().size<=2000)draft=it},label={Text("Сообщение в комнату")},modifier=Modifier.fillMaxWidth(),maxLines=3);Button(enabled=draft.isNotBlank(),onClick={if(vm.send(draft))draft=""}){Text("Отправить")}}
 }
 vm.confirmations.firstOrNull()?.let{peer->AlertDialog(onDismissRequest={vm.confirm(peer,false)},title={Text("Сверьте код: ${peer.code}")},text={Text("На устройстве «${peer.name}» должен отображаться такой же код. Подтвердите на обоих телефонах.")},confirmButton={TextButton(onClick={vm.confirm(peer,true)}){Text("Код совпадает")}},dismissButton={TextButton(onClick={vm.confirm(peer,false)}){Text("Отклонить")}})}
}
