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
fun AuthScreen(vm: MobileModel, onMesh: () -> Unit, onAccounts: () -> Unit = {}) {
 val context=LocalContext.current
 var background by remember { mutableStateOf(AuthBackground.read(context)) }
 var registering by rememberSaveable { mutableStateOf(false) }
 AuthAppearance(background){
  androidx.compose.animation.Crossfade(registering, label = "Вход и регистрация") { signup ->
   if(signup)RegistrationScreen(vm,{vm.clearAuthMessage();registering=false})
   else AuthContent(vm,onMesh,onAccounts,background,{background=it;AuthBackground.save(context,it)},{vm.clearAuthMessage();registering=true})
  }
 }
}

@Composable
private fun AuthContent(vm:MobileModel,onMesh:()->Unit,onAccounts:()->Unit,background:AuthBackground,onBackground:(AuthBackground)->Unit,onRegister:()->Unit){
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
 var info by remember { mutableStateOf("") }
 val shape=RoundedCornerShape(16.dp)
 val blue=MaterialTheme.colorScheme.primary
 BackHandler(vm.challenge.isNotBlank()) { if(!vm.busy){vm.cancelMfa();password=""} }
 Surface(color=MaterialTheme.colorScheme.background) {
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
   SocialTextField(code,{code=it},label={Text("Код или резервный код")},singleLine=true,shape=shape,colors=fieldColors,enabled=!vm.busy,modifier=Modifier.fillMaxWidth())
  } else {
   SocialTextField(email,{email=it;vm.clearAuthMessage()},label={Text("Почта или имя пользователя")},singleLine=true,shape=shape,colors=fieldColors,keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Email,autoCorrectEnabled=false),enabled=!vm.busy,modifier=Modifier.fillMaxWidth())
   Spacer(Modifier.height(12.dp))
   SocialTextField(password,{password=it},label={Text("Пароль")},singleLine=true,shape=shape,colors=fieldColors,visualTransformation=if(showPassword) VisualTransformation.None else PasswordVisualTransformation(),keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Password),trailingIcon={IconButton(onClick={showPassword=!showPassword}){Icon(if(showPassword) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility,if(showPassword) "Скрыть пароль" else "Показать пароль")}},enabled=!vm.busy,modifier=Modifier.fillMaxWidth())
  }
  Spacer(Modifier.height(20.dp))
  Button(onClick={if(vm.challenge.isNotBlank())vm.verify(code.trim()) else vm.login(email.trim(),password)},enabled=!vm.busy && (if(vm.challenge.isNotBlank())code.isNotBlank() else password.isNotEmpty() && email.isNotBlank()),shape=shape,colors=ButtonDefaults.buttonColors(containerColor=MaterialTheme.colorScheme.primary,contentColor=MaterialTheme.colorScheme.onPrimary),modifier=Modifier.fillMaxWidth().heightIn(min=54.dp)){Text(if(vm.busy) "Подождите…" else "Войти",style=MaterialTheme.typography.titleMedium)}
  if(vm.challenge.isBlank()&&vm.mangoAvailable){
   Spacer(Modifier.height(12.dp))
   Button(onClick={mangoLogin.launch(android.content.Intent(context,MangoLoginActivity::class.java))},enabled=!vm.busy,shape=shape,colors=ButtonDefaults.buttonColors(containerColor=Color(0xFFFFCF42),contentColor=Color(0xFF24342C)),modifier=Modifier.fillMaxWidth().heightIn(min=54.dp)){Text("Войти с Mango ID",style=MaterialTheme.typography.titleMedium)}
  }
  if (vm.savedAccounts.isNotEmpty()) TextButton(onClick = onAccounts, enabled = !vm.busy) { Text("Сохранённые аккаунты") }
  if(vm.challenge.isBlank())TextButton(onClick={
   vm.clearAuthMessage()
   if(android.util.Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches())vm.forgotPassword(email.trim())
   else info="Для восстановления пароля введите электронную почту вместо имени пользователя."
  },enabled=!vm.busy){Text("Забыли пароль?")}
  if(vm.error.isNotBlank())Text(vm.error,color=MaterialTheme.colorScheme.error)
  if(vm.authNotice.isNotBlank())Text(vm.authNotice)
  Spacer(Modifier.height(20.dp))
  Spacer(Modifier.weight(1f))
  Spacer(Modifier.height(48.dp))
  if(vm.challenge.isBlank()){
   Text("Нет аккаунта?",color=MaterialTheme.colorScheme.onSurfaceVariant)
   Spacer(Modifier.height(8.dp))
   Button(onClick=onRegister,enabled=!vm.busy,shape=shape,colors=ButtonDefaults.buttonColors(containerColor=blue),modifier=Modifier.fillMaxWidth().heightIn(min=54.dp)){Text("Регистрация",style=MaterialTheme.typography.titleMedium)}
  }else TextButton(onClick={vm.cancelMfa();code=""},enabled=!vm.busy){Text("Вернуться ко входу")}

  TextButton(onClick={openSection(context,"/support")},modifier=Modifier.padding(vertical=12.dp)){Text("Обращения в службу поддержки",color=MaterialTheme.colorScheme.onSurfaceVariant)}
 }
 }
 }
 if(appearance) AuthBackgroundDialog(background,onBackground,{appearance=false})
 if(info.isNotBlank())AlertDialog(containerColor=MaterialTheme.colorScheme.surface,onDismissRequest={info=""},title={Text("socialnet")},text={Text(info)},confirmButton={TextButton(onClick={info=""}){Text("Понятно")}})
}
