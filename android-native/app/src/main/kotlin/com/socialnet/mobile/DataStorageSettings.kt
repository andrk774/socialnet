package com.socialnet.mobile

import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException

@Composable fun DataStorageSettings(onBack:()->Unit,onProxy:()->Unit){
 val context=LocalContext.current
 val music=remember{MusicSession.get(context)}
 var ready by remember{mutableStateOf(false)}
 var error by remember{mutableStateOf("")}
 var confirm by remember{mutableStateOf(false)}
 LaunchedEffect(Unit){try{music.activate();ready=true}catch(e:CancellationException){throw e}catch(_:Exception){error="Не удалось загрузить сведения о кэше"}}
 ConnectionSettingsPage("Данные и память",onBack){
  DeviceStorage()
  VideoDownloadSettings()
  ConnectionSettingsCard("Музыкальный кэш"){
   Text(if(ready)"%.1f МБ".format(music.cacheBytes/1048576.0) else "Загрузка…",style=MaterialTheme.typography.headlineMedium)
   Text("${music.cachedTracks.size} треков в кэше",color=MaterialTheme.colorScheme.onSurfaceVariant)
   HorizontalDivider()
   Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
    Column(Modifier.weight(1f)){Text("Кэшировать музыку",style=MaterialTheme.typography.titleMedium);Text("Сохранять прослушанные треки для повторного воспроизведения",style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)}
    Switch(music.cacheEnabled,music::changeCacheEnabled,enabled=ready)
   }
   TextButton(onClick={confirm=true},enabled=ready&&music.cacheBytes>0){Text("Очистить музыкальный кэш")}
  }
  ConnectionSettingsCard("Лимит кэша"){
   Text("${music.cacheLimitMb} МБ",style=MaterialTheme.typography.titleLarge)
   CacheLimitControl(music,ready)
   Text("При уменьшении лимита старый кэш удаляется. Скачанные вручную треки хранятся отдельно.",style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
  }
  ConnectionSettingsCard("Подключение"){
   Row(Modifier.fillMaxWidth().clickable(onClick=onProxy).padding(vertical=8.dp),verticalAlignment=Alignment.CenterVertically){Column(Modifier.weight(1f)){Text("Настройки прокси",style=MaterialTheme.typography.titleMedium);Text("SOCKS5",color=MaterialTheme.colorScheme.onSurfaceVariant)};Icon(Icons.Outlined.ChevronRight,null)}
  }
  ConnectionSettingsCard("Память устройства"){
   Text("Общий размер приложения и его данных доступен в настройках Android.",color=MaterialTheme.colorScheme.onSurfaceVariant)
   TextButton(onClick={context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+context.packageName)))}){Text("Открыть настройки Android")}
  }
  if(error.isNotEmpty())Text(error,color=MaterialTheme.colorScheme.error)
 }
 if(confirm)AlertDialog(onDismissRequest={confirm=false},title={Text("Очистить музыкальный кэш?")},text={Text("Для повторной загрузки этих треков потребуется интернет. Скачанные вручную треки останутся на устройстве.")},confirmButton={TextButton(onClick={music.clearCache();confirm=false}){Text("Очистить")}},dismissButton={TextButton(onClick={confirm=false}){Text("Отмена")}})
}
