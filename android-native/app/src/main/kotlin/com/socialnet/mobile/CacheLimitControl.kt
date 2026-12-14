package com.socialnet.mobile

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp

@Composable internal fun CacheLimitControl(music:MusicSession,enabled:Boolean=true){
 var input by rememberSaveable(music.cacheLimitMb){mutableStateOf(music.cacheLimitMb.toString())}
 var error by remember{mutableStateOf("")}
 var maximum by remember{mutableIntStateOf(music.maximumCacheLimitMb())}
 Column(verticalArrangement=Arrangement.spacedBy(10.dp)){
  Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(8.dp)){
   listOf(512,1024,2048,4096,8192).forEach{mb->FilterChip(input==mb.toString(),{input=mb.toString();error=""},enabled=enabled&&mb<=maximum,label={Text(if(mb<1024)"$mb МБ" else "${mb/1024} ГБ")})}
  }
  SocialTextField(input,{input=it.filter(Char::isDigit).take(10);error=""},modifier=Modifier.fillMaxWidth(),label={Text("Свой лимит, МБ")},singleLine=true,enabled=enabled,isError=error.isNotEmpty(),keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Number),supportingText={Text(error.ifEmpty{"Лимит от 128 МБ, доступно $maximum МБ. 256 МБ останутся свободными."})})
  Button(enabled=enabled&&input.toIntOrNull()!=null&&input.toIntOrNull()!=music.cacheLimitMb,onClick={
   maximum=music.maximumCacheLimitMb()
   try{music.setCacheLimit(input.toInt());error=""}catch(e:IllegalArgumentException){error=e.message?:"Проверьте лимит"}
  }){Text("Применить лимит")}
 }
}
