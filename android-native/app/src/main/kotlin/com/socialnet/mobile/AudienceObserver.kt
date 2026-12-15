package com.socialnet.mobile

import android.os.Build
import androidx.compose.runtime.*
import androidx.compose.material3.*
import androidx.compose.foundation.layout.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import org.json.JSONObject

internal fun screenGroup(tab:String, page:String):String = when(page.ifBlank { tab }) {
    "Главная","feed" -> "feed"
    "Клипы","clips" -> "clips"
    "Поиск","search","friends" -> "search"
    "Чаты","im" -> "messages"
    "communities" -> "groups"
    "music","profile" -> page
    "videos" -> "video"
    else -> "other"
}

@Composable
internal fun AudienceObserver(api:SocialnetApi, tab:String, directory:String) {
    val owner = LocalLifecycleOwner.current
    val context = LocalContext.current.applicationContext
    val section by rememberUpdatedState(screenGroup(tab,directory))
    LaunchedEffect(owner,api) {
        val preferences = context.getSharedPreferences("audience",0)
        val sync = MobileSync.get(context)
        owner.lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            val user = sync.cached().optJSONObject("user")?.optLong("id") ?: return@repeatOnLifecycle
            if (user<=0) return@repeatOnLifecycle
            var nextSession = 0L
            while (true) {
                val now = android.os.SystemClock.elapsedRealtime()
                if(now>=nextSession) {
                    nextSession = now + 900000L
                    try { api.request("/product-events",JSONObject().put("event","session")) }
                    catch(cancelled:CancellationException){throw cancelled}
                    catch(_:Exception){}
                }
                val optedIn = preferences.getBoolean("enabled-$user",false)
                delay(60000L)
                if(!optedIn || !preferences.getBoolean("enabled-$user",false)) continue
                if (sync.cached().optJSONObject("user")?.optLong("id") != user) break
                try {
                    api.request("/users/me/screen-minute",JSONObject()
                        .put("platform","Android").put("section",section)
                        .put("model",Build.MODEL.take(48)).put("os","Android "+Build.VERSION.RELEASE)
                        .put("version",BuildConfig.VERSION_NAME))
                } catch(cancelled:CancellationException){throw cancelled}
                catch(_:Exception){}
            }
        }
    }
}

@Composable
internal fun AudiencePreference(user:Long) {
    if (user<=0) return
    val prefs = LocalContext.current.getSharedPreferences("audience",0)
    val key = "enabled-$user"
    var enabled by remember(user){mutableStateOf(prefs.getBoolean(key,false))}
    Row(Modifier.fillMaxWidth().padding(vertical=14.dp),horizontalArrangement=Arrangement.spacedBy(12.dp)){
        Column(Modifier.weight(1f)){
            Text("Статистика использования",style=MaterialTheme.typography.titleMedium)
            Text("Раз в минуту передавать раздел, модель телефона, версии Android и SocialNet. Данные связаны с аккаунтом и доступны администрации до 90 дней. Только для этого устройства.",style=MaterialTheme.typography.bodySmall)
        }
        Switch(enabled,{enabled=it;prefs.edit().putBoolean(key,it).apply()})
    }
}
