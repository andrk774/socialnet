package com.socialnet.mobile

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

enum class AuthBackground(val title:String,val color:Color) {
 WHITE("Белый",Color.White), BLUE("Голубой",Color(0xFFEAF3FF)),
 MINT("Мятный",Color(0xFFE7F5EF)), LILAC("Сиреневый",Color(0xFFF1EBFA)),
 WARM("Тёплый",Color(0xFFFFF3E3));
 companion object {
  fun read(context:Context)=entries.firstOrNull{it.name==context.getSharedPreferences("auth_appearance",Context.MODE_PRIVATE).getString("background",null)}?:WHITE
  fun save(context:Context,value:AuthBackground){context.getSharedPreferences("auth_appearance",Context.MODE_PRIVATE).edit().putString("background",value.name).apply()}
 }
}

@Composable fun AuthBackgroundDialog(selected:AuthBackground,onSelect:(AuthBackground)->Unit,onDismiss:()->Unit){
 AlertDialog(onDismissRequest=onDismiss,title={Text("Фон входа и регистрации")},text={Column{
  Text("Фон экрана входа и окна регистрации в приложении. Оформление сайта не меняется.")
  AuthBackground.entries.forEach{item->
   Row(Modifier.fillMaxWidth().clickable{onSelect(item)}.padding(vertical=8.dp),verticalAlignment=Alignment.CenterVertically){
    RadioButton(selected==item,onClick={onSelect(item)})
    Box(Modifier.size(32.dp).background(item.color,RoundedCornerShape(8.dp)))
    Text(item.title,Modifier.padding(start=12.dp))
   }
  }
 }},confirmButton={TextButton(onClick=onDismiss){Text("Готово")}})
}
