package com.socialnet.mobile

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import kotlinx.coroutines.launch

@Composable
fun AuthScreen(vm: MobileModel, onMesh: () -> Unit) {
 var email by rememberSaveable { mutableStateOf("") }
 var password by remember { mutableStateOf("") }
 var code by remember { mutableStateOf("") }
 var showPassword by remember { mutableStateOf(false) }
 var appearance by remember { mutableStateOf(false) }
 val context=LocalContext.current
 val lifecycleOwner=LocalLifecycleOwner.current
 val scope=rememberCoroutineScope()
 LaunchedEffect(vm){vm.checkMangoIntegration()}
 DisposableEffect(lifecycleOwner,vm){
  val observer=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_RESUME)scope.launch{vm.checkMangoIntegration()}}
  lifecycleOwner.lifecycle.addObserver(observer)
  onDispose{lifecycleOwner.lifecycle.removeObserver(observer)}
 }
 val mangoLogin=androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult()) { result ->
  if(result.resultCode==android.app.Activity.RESULT_OK) {
   val code=result.data?.getStringExtra("code").orEmpty();val verifier=result.data?.getStringExtra("verifier").orEmpty()
   if(code.isNotBlank()&&verifier.isNotBlank())vm.mangoLogin(code,verifier)
  } else { vm.browserError(result.data?.getStringExtra("error").orEmpty()) }
 }
 var background by remember { mutableStateOf(AuthBackground.read(context)) }
 var info by remember { mutableStateOf("") }
 fun registration(){try{context.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW,android.net.Uri.parse(BuildConfig.SERVER_URL+"?mode=register")))}catch(_:android.content.ActivityNotFoundException){info="Не удалось открыть браузер. Откройте ${BuildConfig.SERVER_URL} и нажмите «Зарегистрироваться»."}}
 val shape=RoundedCornerShape(16.dp)
 val blue=MaterialTheme.colorScheme.primary
 val dark=MaterialTheme.colorScheme.surface.luminance()<0.5f
 BackHandler(vm.challenge.isNotBlank()) { if(!vm.busy){vm.cancelMfa();password=""} }
 Surface(color=if(dark)MaterialTheme.colorScheme.background else background.color) {
 BoxWithConstraints(Modifier.fillMaxSize().systemBarsPadding().imePadding()) {
 val pageHeight=maxHeight
 Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).heightIn(min=pageHeight).padding(horizontal=16.dp),horizontalAlignment=Alignment.CenterHorizontally) {
  Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
   Spacer(Modifier.weight(1f))
   IconButton(onClick={appearance=true}){Icon(Icons.Outlined.Palette,"Фон экрана входа",tint=blue)}
   IconButton(onClick=onMesh,enabled=!vm.busy){Icon(Icons.Outlined.ChatBubbleOutline,"Чат рядом без интернета",tint=blue)}
  }
  Spacer(Modifier.height(36.dp))
  Surface(color=blue,shape=RoundedCornerShape(20.dp),modifier=Modifier.size(64.dp)){Box(contentAlignment=Alignment.Center){Text("s",style=MaterialTheme.typography.displayMedium,color=MaterialTheme.colorScheme.onPrimary)}}
  Spacer(Modifier.height(16.dp))
  Text(if(vm.challenge.isBlank()) "Вход в socialnet" else "Подтвердите вход",style=MaterialTheme.typography.headlineSmall,color=MaterialTheme.colorScheme.onSurface)
  Spacer(Modifier.height(28.dp))
  val fieldColors=OutlinedTextFieldDefaults.colors(unfocusedContainerColor=MaterialTheme.colorScheme.surfaceContainerLow,focusedContainerColor=MaterialTheme.colorScheme.surfaceContainerLow,unfocusedBorderColor=MaterialTheme.colorScheme.outlineVariant,focusedBorderColor=blue)
  if(vm.challenge.isNotBlank()) {
   LaunchedEffect(vm.challenge){password="";code=""}
   OutlinedTextField(code,{code=it},label={Text("Код или резервный код")},singleLine=true,shape=shape,colors=fieldColors,enabled=!vm.busy,modifier=Modifier.fillMaxWidth())
  } else {
   OutlinedTextField(email,{email=it},label={Text("Электронная почта")},singleLine=true,shape=shape,colors=fieldColors,keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Email),enabled=!vm.busy,modifier=Modifier.fillMaxWidth())
   Spacer(Modifier.height(12.dp))
   OutlinedTextField(password,{password=it},label={Text("Пароль")},singleLine=true,shape=shape,colors=fieldColors,visualTransformation=if(showPassword) VisualTransformation.None else PasswordVisualTransformation(),keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Password),trailingIcon={IconButton(onClick={showPassword=!showPassword}){Icon(if(showPassword) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility,if(showPassword) "Скрыть пароль" else "Показать пароль")}},enabled=!vm.busy,modifier=Modifier.fillMaxWidth())
  }
  Spacer(Modifier.height(20.dp))
  Button(onClick={if(vm.challenge.isNotBlank())vm.verify(code.trim()) else vm.login(email.trim(),password)},enabled=!vm.busy && (if(vm.challenge.isNotBlank())code.isNotBlank() else password.isNotEmpty() && email.isNotBlank()),shape=shape,colors=ButtonDefaults.buttonColors(containerColor=MaterialTheme.colorScheme.primary,contentColor=MaterialTheme.colorScheme.onPrimary),modifier=Modifier.fillMaxWidth().heightIn(min=54.dp)){Text(if(vm.busy) "Подождите…" else "Войти",style=MaterialTheme.typography.titleMedium)}
  if(vm.challenge.isBlank()&&vm.mangoAvailable){
   Spacer(Modifier.height(12.dp))
   Button(onClick={mangoLogin.launch(android.content.Intent(context,MangoLoginActivity::class.java))},enabled=!vm.busy,shape=shape,colors=ButtonDefaults.buttonColors(containerColor=Color(0xFFFFCF42),contentColor=Color(0xFF24342C)),modifier=Modifier.fillMaxWidth().heightIn(min=54.dp)){Text("Войти с Mango ID",style=MaterialTheme.typography.titleMedium)}
  }
  if(vm.challenge.isBlank())TextButton(onClick={vm.forgotPassword(email.trim())},enabled=!vm.busy){Text("Забыли пароль?")}
  if(vm.error.isNotBlank())Text(vm.error,color=MaterialTheme.colorScheme.error)
  if(vm.authNotice.isNotBlank())Text(vm.authNotice)
  Spacer(Modifier.height(20.dp))
  Spacer(Modifier.weight(1f))
  Spacer(Modifier.height(48.dp))
  TextButton(onClick={info="Для входа используйте аккаунт socialnet. Регистрация доступна на сайте вашего сервера. Вход по телефону и QR-коду в этом приложении пока не подключён."},modifier=Modifier.fillMaxWidth()){Text("Нет аккаунта?",color=blue)}
  Button(onClick=::registration,shape=shape,colors=ButtonDefaults.buttonColors(containerColor=blue),modifier=Modifier.fillMaxWidth().heightIn(min=54.dp)){Text("Регистрация на сайте",style=MaterialTheme.typography.titleMedium)}

  TextButton(onClick={info="Для входа нужен интернет и доступ к серверу socialnet. Mango ID появляется после проверки подключения на сервере. Для чата рядом включите Wi-Fi и Bluetooth."},modifier=Modifier.padding(vertical=12.dp)){Text("Помощь",color=MaterialTheme.colorScheme.onSurfaceVariant)}
 }
 }
 }
 if(appearance) AuthBackgroundDialog(background,{background=it;AuthBackground.save(context,it)},{appearance=false})
 if(info.isNotBlank())AlertDialog(containerColor=MaterialTheme.colorScheme.surface,onDismissRequest={info=""},title={Text("socialnet")},text={Text(info)},confirmButton={TextButton(onClick={info=""}){Text("Понятно")}})
}
