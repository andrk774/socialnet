package com.socialnet.mobile

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.ui.platform.LocalContext
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextAlign
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import kotlinx.coroutines.launch

@Composable
fun AuthScreen(vm: MobileModel, onMesh: () -> Unit, onAccounts: () -> Unit = {}) {
 val context=LocalContext.current
 var background by remember { mutableStateOf(AuthBackground.read(context)) }
 var registering by rememberSaveable { mutableStateOf(false) }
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

 val startMango = { mangoLogin.launch(android.content.Intent(context, MangoLoginActivity::class.java)) }
 AuthAppearance(background) {
  androidx.compose.animation.Crossfade(registering, label = "Вход и регистрация") { signup ->
   if (signup) RegistrationScreen(vm, background, startMango) {
    vm.clearAuthMessage()
    registering = false
   } else AuthContent(vm, onMesh, onAccounts, background, {
    background = it
    AuthBackground.save(context, it)
   }, startMango) {
    vm.clearAuthMessage()
    registering = true
   }
  }
 }
}

@Composable
private fun AuthContent(
 vm: MobileModel, onMesh: () -> Unit, onAccounts: () -> Unit,
 background: AuthBackground, onBackground: (AuthBackground) -> Unit,
 onMango: () -> Unit, onRegister: () -> Unit,
) {
 val context = LocalContext.current
 var email by rememberSaveable { mutableStateOf("") }
 var password by remember { mutableStateOf("") }
 var code by remember { mutableStateOf("") }
 var appearance by remember { mutableStateOf(false) }
 var info by remember { mutableStateOf("") }
 val challenge = vm.challenge.isNotBlank()
 BackHandler(challenge) { if (!vm.busy) { vm.cancelMfa(); code = "" } }
 EntryPage(background, if (challenge) "Подтвердите вход" else "Вход в SocialNet", !challenge, actions = {
  IconButton(onClick = { appearance = true }) { Icon(Icons.Outlined.Palette, "Фон экрана входа") }
  IconButton(onClick = onMesh, enabled = !vm.busy) { Icon(Icons.Outlined.ChatBubbleOutline, "Чат рядом без интернета") }
 }) {
  if (challenge) {
   LaunchedEffect(vm.challenge) { password = ""; code = "" }
   EntryField(code, { code = it }, "Код из приложения или резервный код", "Введите код", !vm.busy,
    keyboard = KeyboardOptions(imeAction = ImeAction.Done, autoCorrectEnabled = false))
  } else {
   EntryField(email, { email = it; vm.clearAuthMessage() }, "Почта или логин", "name@example.com", !vm.busy,
    userIcon = true, keyboard = KeyboardOptions(keyboardType = KeyboardType.Email, autoCorrectEnabled = false))
   EntryField(password, { password = it; vm.clearAuthMessage() }, "Пароль", "Введите пароль", !vm.busy,
    icon = Icons.Outlined.Lock, password = true,
    keyboard = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done))
   Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
    if (vm.savedAccounts.isNotEmpty()) {
     TextButton(onClick = onAccounts, enabled = !vm.busy, modifier = Modifier.weight(1f)) {
      Text("Сохранённые аккаунты", textAlign = TextAlign.Center)
     }
    }
    TextButton(onClick = {
     vm.clearAuthMessage()
     if (android.util.Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches()) vm.forgotPassword(email.trim())
     else info = "Для восстановления пароля введите электронную почту вместо имени пользователя."
    }, enabled = !vm.busy) { Text("Забыли пароль?", textDecoration = TextDecoration.Underline) }
   }
  }
  if (vm.error.isNotBlank()) Text(vm.error, color = MaterialTheme.colorScheme.error)
  if (vm.authNotice.isNotBlank()) Text(vm.authNotice)
  val ready = if (challenge) code.isNotBlank() else password.isNotEmpty() && email.isNotBlank()
  EntryButton(if (vm.busy) "Подождите…" else "Войти", !vm.busy && ready, primary = true) {
   if (challenge) vm.verify(code.trim()) else vm.login(email.trim(), password)
  }
  if (challenge) {
   EntryButton("Вернуться ко входу", !vm.busy) { vm.cancelMfa(); code = "" }
  } else {
   EntryButton("Создать аккаунт", !vm.busy, onClick = onRegister)
   if (vm.mangoAvailable) MangoOption(false, !vm.busy, onMango)
  }
  TextButton(onClick = { openSection(context, "/support") }) {
   Text("Обращения в службу поддержки", style = MaterialTheme.typography.bodySmall,
    color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
  }
 }
 if(appearance) AuthBackgroundDialog(background,onBackground,{appearance=false})
 if(info.isNotBlank())AlertDialog(containerColor=MaterialTheme.colorScheme.surface,onDismissRequest={info=""},title={Text("socialnet")},text={Text(info)},confirmButton={TextButton(onClick={info=""}){Text("Понятно")}})
}
