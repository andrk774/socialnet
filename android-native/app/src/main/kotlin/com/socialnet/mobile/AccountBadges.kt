package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Verified
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import kotlinx.coroutines.Dispatchers
import org.json.JSONObject

@Composable fun AccountBadges(api:SocialnetApi,id:Long) {
 var label by remember(api,id){mutableStateOf<JSONObject?>(null)}
 LaunchedEffect(api,id){if(id<=0)return@LaunchedEffect;while(true){
  label=try{withContext(Dispatchers.IO){api.request("/account-labels?ids=$id").optJSONArray("items")?.optJSONObject(0)}}catch(e:CancellationException){throw e}catch(_:Exception){null}
  delay(31000)
 }}
 val kind=label?.optString("kind").orEmpty();val bot=label?.optBoolean("is_bot")==true
 if(kind !in listOf("team","service")&&!bot)return
 Row(horizontalArrangement=Arrangement.spacedBy(6.dp),verticalAlignment=Alignment.CenterVertically){
  if(kind in listOf("team","service"))Surface(color=MaterialTheme.colorScheme.primaryContainer,contentColor=MaterialTheme.colorScheme.onPrimaryContainer,shape=RoundedCornerShape(20.dp)){Row(Modifier.padding(horizontal=8.dp,vertical=4.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(4.dp)){
   Icon(Icons.Outlined.Verified,null,Modifier.size(14.dp));Text(if(kind=="team")"Команда SocialNet"else "Сервис SocialNet",style=MaterialTheme.typography.labelSmall)
  }}
  if(bot)Surface(color=MaterialTheme.colorScheme.surfaceContainerHigh,shape=RoundedCornerShape(20.dp)){Text("Бот",Modifier.padding(horizontal=8.dp,vertical=4.dp),style=MaterialTheme.typography.labelSmall)}
 }
 if(kind=="service")Text("Сервисные уведомления",style=MaterialTheme.typography.labelSmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
}
