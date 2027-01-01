package com.socialnet.mobile

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

internal data class ChatColors(val background:Color,val bottom:Color,val glass:Color,val incoming:Color,val outgoing:Color,val ink:Color,val muted:Color,val accent:Color)
@Composable internal fun ChatPanelTheme(content:@Composable ()->Unit){
 val colors=chatColors()
 MaterialTheme(colorScheme=MaterialTheme.colorScheme.copy(primary=colors.accent,onPrimary=colors.bottom,primaryContainer=colors.outgoing,onPrimaryContainer=colors.ink,surface=colors.bottom,onSurface=colors.ink,background=colors.bottom,onBackground=colors.ink,surfaceContainer=colors.glass,surfaceContainerLow=colors.glass,surfaceVariant=colors.glass,onSurfaceVariant=colors.muted,outlineVariant=colors.muted.copy(alpha=.2f)),content=content)
}
@Composable internal fun chatColors():ChatColors = if(MaterialTheme.colorScheme.surface.luminance()<.3f)
 ChatColors(Color(0xFF233B53),Color(0xFF152B40),Color(0xED263F57),Color(0xEB304A63),Color(0xF13C6386),Color(0xFFF4F8FC),Color(0xFFC1D2E3),Color(0xFFAFD6FF))
 else ChatColors(Color(0xFFB6CFE4),Color(0xFFE1EDF5),Color(0xDDFFFFFF),Color(0xEBFFFFFF),Color(0xEBDEEFFC),Color(0xFF18324A),Color(0xFF526E87),Color(0xFF246FBA))

@Composable internal fun ChatBackdrop(modifier:Modifier=Modifier){
 val dark=MaterialTheme.colorScheme.surface.luminance()<.3f
 Box(modifier){
  Image(painter=painterResource(R.drawable.social_chat_wallpaper),contentDescription=null,contentScale=ContentScale.Crop,modifier=Modifier.matchParentSize())
  // Bundled offline wallpaper; tint only the background, never the text or messages.
  Box(Modifier.matchParentSize().background(if(dark)Color(0xFF102437).copy(alpha=.62f)else Color.White.copy(alpha=.12f)))
 }
}

@Composable internal fun ChatHeader(vm:MobileModel,onInfo:()->Unit){
 val chat=vm.selected?:return
 val colors=chatColors();val context=LocalContext.current
 var calls by remember(chat.id){mutableStateOf(false)};var menu by remember(chat.id){mutableStateOf(false)}
 Surface(color=colors.background,contentColor=colors.ink){
  Row(Modifier.statusBarsPadding().fillMaxWidth().heightIn(min=64.dp).padding(end=4.dp),verticalAlignment=Alignment.CenterVertically){
   IconButton(onClick={vm.back()}){Icon(Icons.AutoMirrored.Filled.ArrowBack,"Назад к чатам")}
   Row(Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).clickable(onClick=onInfo).padding(vertical=8.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){
    if(chat.avatar.isNotBlank()&&chat.avatar!="null")RemoteArtwork(vm.api,chat.avatar,Modifier.size(40.dp).clip(CircleShape))
    else Box(Modifier.size(40.dp).background(colors.outgoing,CircleShape),contentAlignment=Alignment.Center){Text(chat.title.take(1),fontWeight=FontWeight.SemiBold,color=colors.accent)}
    Column(Modifier.weight(1f)){
     Text(chat.title,fontSize=16.sp,fontWeight=FontWeight.SemiBold,maxLines=1,overflow=TextOverflow.Ellipsis)
     if(chat.peerId>0)AccountBadges(vm.api,chat.peerId)
     Text(if(chat.username.isNotBlank())"@${chat.username}"else if(chat.kind=="direct")"Личная переписка"else "Беседа",fontSize=12.sp,color=colors.muted,maxLines=1,overflow=TextOverflow.Ellipsis)
    }
   }
   if(chat.kind=="group")IconButton(onClick={vm.calls.roomChat=chat}){Icon(Icons.Default.VideoCall,"Комната звонка")}
   if(chat.peerId>0)Box{
    IconButton(onClick={calls=true}){Icon(Icons.Default.Call,"Звонок")}
    SocialDropdownMenu(expanded=calls,onDismissRequest={calls=false}){
     SocialDropdownMenuItem(text={Text("Аудиозвонок")},leadingIcon={Icon(Icons.Default.Call,null)},onClick={calls=false;vm.calls.dial(vm.recordingOwner,chat.toContact(),false)})
     SocialDropdownMenuItem(text={Text("Видеозвонок")},leadingIcon={Icon(Icons.Default.Videocam,null)},onClick={calls=false;vm.calls.dial(vm.recordingOwner,chat.toContact(),true)})
    }
   }
   Box{
    IconButton(onClick={menu=true}){Icon(Icons.Default.MoreHoriz,"Меню чата")}
    SocialDropdownMenu(expanded=menu,onDismissRequest={menu=false}){
     if(chat.kind=="direct"&&chat.username.isNotBlank()&&chat.username!="null"){
      SocialDropdownMenuItem(text={Text("Профиль собеседника")},leadingIcon={Icon(Icons.Default.Person,null)},onClick={menu=false;openSection(context,"u/${android.net.Uri.encode(chat.username)}")})
     }
     if(chat.kind=="group") SocialDropdownMenuItem(text={Text("Участники")},leadingIcon={Icon(Icons.Default.Groups,null)},onClick={menu=false;vm.chatPanel="members"})
     SocialDropdownMenuItem(text={Text("Фон и уведомления")},leadingIcon={Icon(Icons.Default.Palette,null)},onClick={menu=false;vm.chatPanel="preferences"})
     SocialDropdownMenuItem(text={Text("Информация и поиск")},leadingIcon={Icon(Icons.Default.Search,null)},onClick={menu=false;onInfo()})
     SocialDropdownMenuItem(text={Text("Возможности чата")},leadingIcon={Icon(Icons.Default.Apps,null)},onClick={menu=false;vm.chatPanel="Возможности чата"})
     SocialDropdownMenuItem(text={Text("Обновить сообщения")},leadingIcon={Icon(Icons.Default.Refresh,null)},enabled=!vm.busy,onClick={menu=false;vm.refresh()})
    }
   }
  }
 }
}
