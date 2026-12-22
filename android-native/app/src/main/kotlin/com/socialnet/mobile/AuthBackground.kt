package com.socialnet.mobile

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

enum class AuthBackground(val title:String,val color:Color) {
 SYSTEM("Как на сайте",Color.Unspecified),
 WHITE("Белый",Color.White), BLUE("Голубой",Color(0xFFEAF3FF)),
 MINT("Мятный",Color(0xFFE7F5EF)), LILAC("Сиреневый",Color(0xFFF1EBFA)),
 WARM("Тёплый",Color(0xFFFFF3E3));
 companion object {
  fun read(context:Context)=entries.firstOrNull{it.name==context.getSharedPreferences("auth_appearance",Context.MODE_PRIVATE).getString("background",null)}?:SYSTEM
  fun save(context:Context,value:AuthBackground){context.getSharedPreferences("auth_appearance",Context.MODE_PRIVATE).edit().putString("background",value.name).apply()}
 }
}

/** An explicit light background also needs readable text and system bar icons. */
@Composable internal fun AuthAppearance(background:AuthBackground,content:@Composable ()->Unit){
 val parent=MaterialTheme.colorScheme
 val colors=if(background==AuthBackground.SYSTEM)darkColorScheme(
  primary=Color.White,onPrimary=Color(0xFF092972),background=Color(0xFF171961),
  surface=Color(0xFF07164C),onSurface=Color.White,onSurfaceVariant=Color(0xFFDBE9FF),
  outline=Color(0x95DEE8FF),outlineVariant=Color(0x66DEE8FF),error=Color(0xFFFFD3D1)) else lightColorScheme(
  primary=Color(0xFF1769C2),onPrimary=Color.White,background=background.color,
  surface=Color.White,onSurface=Color(0xFF1A1C20),onBackground=Color(0xFF1A1C20))
 val view=LocalView.current
 DisposableEffect(view,background){
  var context=view.context
  while(context is android.content.ContextWrapper && context !is android.app.Activity)context=context.baseContext
  val controller=(context as? android.app.Activity)?.window?.let{WindowCompat.getInsetsController(it,view)}
  controller?.isAppearanceLightStatusBars=colors.background.luminance()>0.5f
  controller?.isAppearanceLightNavigationBars=colors.background.luminance()>0.5f
  onDispose{
   controller?.isAppearanceLightStatusBars=parent.background.luminance()>0.5f
   controller?.isAppearanceLightNavigationBars=parent.background.luminance()>0.5f
  }
 }
 MaterialTheme(colorScheme=colors) {
  CompositionLocalProvider(LocalContentColor provides colors.onSurface, content = content)
 }
}

@Composable fun AuthBackgroundDialog(selected:AuthBackground,onSelect:(AuthBackground)->Unit,onDismiss:()->Unit){
 AlertDialog(onDismissRequest=onDismiss,title={Text("Фон входа и регистрации")},text={Column{
  Text("Фон экрана входа и окна регистрации в приложении. Оформление сайта не меняется.")
  AuthBackground.entries.forEach{item->
   Row(Modifier.fillMaxWidth().clickable{onSelect(item)}.padding(vertical=8.dp),verticalAlignment=Alignment.CenterVertically){
    RadioButton(selected==item,onClick={onSelect(item)})
    Box(Modifier.size(32.dp).background(if(item==AuthBackground.SYSTEM)MaterialTheme.colorScheme.surfaceVariant else item.color,RoundedCornerShape(8.dp)))
    Text(item.title,Modifier.padding(start=12.dp))
   }
  }
 }},confirmButton={TextButton(onClick=onDismiss){Text("Готово")}})
}
