package com.socialnet.mobile

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.media.MediaRouter
import android.os.Build
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Reply
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import java.util.Locale

// Use the media route, not the list of paired headsets or the call device.
internal fun mediaOutput(context: Context): String {
    val fallback=context.getString(R.string.player_phone)
    if(Build.VERSION.SDK_INT>=33){
        val attributes=AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build()
        val device=runCatching { context.getSystemService(AudioManager::class.java)
            .getAudioDevicesForAttributes(attributes).firstOrNull() }.getOrNull()
        if(device!=null){
            when(device.type){
                AudioDeviceInfo.TYPE_BUILTIN_SPEAKER, AudioDeviceInfo.TYPE_BUILTIN_EARPIECE,
                AudioDeviceInfo.TYPE_BUILTIN_SPEAKER_SAFE -> return fallback
                AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_WIRED_HEADSET ->
                    return context.getString(R.string.player_wired)
            }
            device.productName?.toString()?.trim()?.takeIf { it.isNotBlank() && it!=Build.MODEL }?.let { return it }
        }
    }
    return runCatching {
        val router=context.getSystemService(MediaRouter::class.java)
        val route=router.getSelectedRoute(MediaRouter.ROUTE_TYPE_LIVE_AUDIO)
        if(route==router.defaultRoute)fallback else route.name.toString().ifBlank { fallback }
    }.getOrDefault(fallback)
}

// Limit vertical gestures to the header and bottom tabs. The cover pager,
// scrollable controls and waveform keep their own gestures.
@Composable
internal fun Modifier.playerSwipe(up: Boolean, action: () -> Unit): Modifier {
    val currentAction by rememberUpdatedState(action)
    if(touchExplorationActive())return this
    return pointerInput(up) {
        val threshold = 32.dp.toPx()
        var distance = 0f
        detectVerticalDragGestures(
            onDragStart = { distance = 0f },
            onVerticalDrag = { _, delta -> distance += if (up) -delta else delta },
            onDragEnd = { if (distance >= threshold) currentAction() },
            onDragCancel = { distance = 0f },
        )
    }
}

@Composable
internal fun MusicPlayerHeader(session: MusicSession,onClose:()->Unit,onOutput:()->Unit,onShare:()->Unit){
    val context=LocalContext.current
    val track=session.current
    val url=track?.let { tvMedia(BuildConfig.SERVER_URL,it.optString("url"),"")?.url }
    val state=TvSender.state
    val output by produceState(mediaOutput(context),url,state,session.playing){
        while(true){
            val cast=TvSender.session()
            val remote=cast?.remoteMediaClient
            val useTV=!session.playing && url!=null && remote?.mediaInfo?.contentId==url
            val device=if(useTV)cast?.castDevice?.friendlyName?:"Chromecast" else mediaOutput(context)
            val playing=if(useTV)remote?.isPlaying==true else session.playing
            value=context.getString(if(playing) R.string.player_output_playing else R.string.player_output_idle,device)
            delay(1500)
        }
    }
    Row(Modifier.fillMaxWidth().playerSwipe(up=false,onClose).padding(horizontal=10.dp,vertical=6.dp),verticalAlignment=Alignment.CenterVertically){
        IconButton(onClick=onClose){Icon(Icons.Default.KeyboardArrowDown,stringResource(R.string.player_minimize),Modifier.size(36.dp))}
        Column(Modifier.weight(1f).clickable(onClickLabel=stringResource(R.string.player_output_choose),onClick=onOutput)
            .padding(vertical=5.dp,horizontal=3.dp),horizontalAlignment=Alignment.CenterHorizontally){
            Text(output.uppercase(Locale.getDefault()),style=MaterialTheme.typography.labelSmall,
                color=Color.White.copy(alpha=.76f),maxLines=1,overflow=TextOverflow.Ellipsis,textAlign=TextAlign.Center)
            val source=session.queueTitle.ifBlank{stringResource(R.string.player_queue_source)}
            Text(if(source==stringResource(R.string.player_saved_tracks))stringResource(R.string.player_named_playlist,source) else source,style=MaterialTheme.typography.titleMedium,
                fontWeight=FontWeight.SemiBold,color=Color.White,maxLines=1,overflow=TextOverflow.Ellipsis,textAlign=TextAlign.Center)
        }
        IconButton(onClick=onShare,enabled=track!=null){
            Icon(Icons.AutoMirrored.Outlined.Reply,stringResource(R.string.player_share_track),Modifier.size(31.dp).scale(-1f,1f))
        }
    }
}
