package com.socialnet.mobile

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.mediarouter.media.MediaRouter
import com.google.android.gms.cast.MediaMetadata
import com.google.android.gms.cast.MediaSeekOptions
import com.google.android.gms.cast.framework.CastContext
import com.google.android.gms.cast.framework.CastState
import com.google.android.gms.cast.framework.CastSession
import com.google.android.gms.cast.framework.media.RemoteMediaClient
import com.google.android.gms.common.api.PendingResult
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private const val networkPermission = "android.permission.ACCESS_LOCAL_NETWORK"

private fun permitted(context: Context) = Build.VERSION.SDK_INT < 37 ||
    context.checkSelfPermission(networkPermission) == PackageManager.PERMISSION_GRANTED

private fun openScreenPicker(context: Context): Boolean {
    // Miracast pairing and the permission to mirror the display belong to Android or the OEM.
    for (action in listOf(Settings.ACTION_CAST_SETTINGS, "android.settings.WIFI_DISPLAY_SETTINGS")) {
        try {
            context.startActivity(Intent(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return true
        } catch (_: android.content.ActivityNotFoundException) {
            continue
        } catch (_: SecurityException) {
            continue
        }
    }
    return false
}

@Composable
internal fun TvButton(
    media: TvMedia?, modifier: Modifier = Modifier, audio: Boolean = false,
    position: () -> Long, pause: () -> Unit, resume: (Int) -> Unit,
) {
    var open by remember { mutableStateOf(false) }
    IconButton(onClick = { open = true }, modifier = modifier) {
        TvIcon()
    }
    if (open) TvOutput(media, audio, position, pause, resume) { open = false }
}

@Composable
internal fun TvIcon() {
    val connected = TvSender.state == CastState.CONNECTED
    Icon(if (connected) Icons.Default.CastConnected else Icons.Default.Cast,
        if (connected) "Управлять трансляцией" else "На телевизор")
}

@Composable
private fun DeviceOption(image: androidx.compose.ui.graphics.vector.ImageVector, name: String,
                         hint: String, enabled: Boolean = true, action: () -> Unit) {
    Surface(onClick = action, enabled = enabled, shape = RoundedCornerShape(18.dp),
        color = MaterialTheme.colorScheme.surfaceContainerHigh, modifier = Modifier.fillMaxWidth()) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Icon(image, null, tint = MaterialTheme.colorScheme.primary)
            Column(Modifier.weight(1f)) {
                Text(name, style = MaterialTheme.typography.titleMedium)
                Text(hint, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Icon(Icons.Default.ChevronRight, null)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun TvOutput(
    media: TvMedia?, audio: Boolean = false, position: () -> Long = { 0L },
    pause: () -> Unit = {}, resume: (Int) -> Unit = {}, queue: List<TvMedia> = emptyList(), index: Int = 0, onClose: () -> Unit,
) {
    val context = LocalContext.current
    val cast = TvSender.cast
    val state = TvSender.state
    var searching by remember { mutableStateOf(permitted(context)) }
    var byCode by remember { mutableStateOf(ScreenLink.key.isNotBlank()) }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf("") }
    var denied by remember { mutableStateOf(false) }
    LaunchedEffect(context) {
        if (permitted(context)) TvSender.initialize(context)
    }
    fun discover() {
        denied = false
        searching = true
        message = ""
        TvSender.initialize(context)
    }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed ->
        if (allowed) discover() else denied = true
    }
    ModalBottomSheet(onDismissRequest = { if (!busy) onClose() },
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true,
            confirmValueChange = { it != SheetValue.Hidden || !busy })) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp)
            .padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("На телевизор", Modifier.weight(1f), style = MaterialTheme.typography.headlineSmall)
                IconButton(enabled = !busy, onClick = onClose) { Icon(Icons.Default.Close, "Закрыть") }
            }
            val session = if (state == CastState.CONNECTED) TvSender.session() else null
            if (session == null) {
                DeviceOption(Icons.Default.QrCode, "SocialNet TV · по коду", "QR-код, вся очередь и караоке") { byCode = !byCode }
                if (byCode) TvCodePanel(media, queue, index, position, pause)
            }
            if (session != null) {
                key(session, media?.url) {
                    RemoteControls(session, media, queue, index, position, pause, resume, busy, { busy = it }, { message = it }, onClose)
                }
            } else if (media != null) {
                Text(media.title, maxLines = 2, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.titleMedium)
                when {
                    !searching || TvSender.failure -> DeviceOption(Icons.Default.Cast, "Chromecast",
                        if (TvSender.failure) "Не удалось запустить Google Cast. Проверьте сервисы Google Play и повторите."
                        else "Телефон и телевизор должны быть в одной сети Wi-Fi.") {
                        if (permitted(context)) discover() else permission.launch(networkPermission)
                    }
                    cast == null || state == CastState.CONNECTING -> {
                        LinearProgressIndicator(Modifier.fillMaxWidth())
                        Text(if (cast == null) "Запускаем Google Cast…" else "Подключаемся к устройству…")
                    }
                    else -> CastDevices(cast, media.music) { message = it }
                }
                if (searching && permitted(context)) DlnaPanel(context, media, pause)
                if (denied) {
                    Text("Разрешите доступ к локальной сети для поиска телевизоров.")
                    TextButton(onClick = {
                        context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            android.net.Uri.fromParts("package", context.packageName, null)))
                    }) { Text("Настройки приложения") }
                }
            } else {
                Text("Чтобы использовать Chromecast, откройте трек или видео SocialNet и нажмите значок трансляции.")
            }
            if (message.isNotBlank()) Text(message, color = MaterialTheme.colorScheme.error)
            if (session == null) {
                DeviceOption(Icons.Default.ScreenShare, "Miracast · показ экрана",
                    "На экране телевизора будет видно всё, включая уведомления. На Samsung можно выбрать Smart View в шторке.") {
                    if (openScreenPicker(context)) onClose()
                    else message = "На телефоне нет отдельного меню трансляции. Проверьте быстрые настройки и поддержку Miracast."
                }
                if (audio) DeviceOption(Icons.Default.SpeakerGroup, "Телефон и Bluetooth", "Выбрать аудиоустройство Android") {
                    onClose()
                    showMusicOutputPicker(context)
                }
            }
        }
    }
}

@Composable
private fun CastDevices(cast: CastContext, audio: Boolean, report: (String) -> Unit) {
    val context = LocalContext.current
    val router = remember(context) { MediaRouter.getInstance(context.applicationContext) }
    var devices by remember { mutableStateOf<List<MediaRouter.RouteInfo>>(emptyList()) }
    var waited by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { delay(10000); waited = true }
    val selector = cast.mergedSelector
    if (selector == null || selector.isEmpty) {
        Text("Google Cast сейчас недоступен. Проверьте сервисы Google Play или включите Miracast.")
        return
    }
    DisposableEffect(router, selector, audio) {
        fun refresh() {
            devices = router.routes.filter { it.isEnabled && !it.isDefault && it.matchesSelector(selector) &&
                (audio || it.deviceType != MediaRouter.RouteInfo.DEVICE_TYPE_SPEAKER) }
        }
        val callback = object : MediaRouter.Callback() {
            override fun onRouteAdded(router: MediaRouter, route: MediaRouter.RouteInfo) = refresh()
            override fun onRouteRemoved(router: MediaRouter, route: MediaRouter.RouteInfo) = refresh()
            override fun onRouteChanged(router: MediaRouter, route: MediaRouter.RouteInfo) = refresh()
        }
        router.addCallback(selector, callback, MediaRouter.CALLBACK_FLAG_PERFORM_ACTIVE_SCAN)
        refresh()
        onDispose { router.removeCallback(callback) }
    }
    if (devices.isEmpty()) {
        Text(if (waited) "Устройств пока нет. Проверьте Wi-Fi и включите Chromecast на телевизоре."
            else "Ищем устройства Chromecast…")
        if (!waited) LinearProgressIndicator(Modifier.fillMaxWidth())
    } else {
        Text("Устройства Chromecast", style = MaterialTheme.typography.titleMedium)
        devices.forEach { route ->
            DeviceOption(Icons.Default.Cast, route.name, "Подключиться") {
                report("")
                if (route.isEnabled && route in router.routes) route.select()
                else report("Устройство недоступно. Повторите поиск.")
            }
        }
    }
}

private data class TvStatus(val id: String?, val title: String?, val position: Long,
                            val duration: Long, val playing: Boolean, val buffering: Boolean)

private fun RemoteMediaClient.snapshot() = TvStatus(mediaInfo?.contentId,
    mediaInfo?.metadata?.getString(MediaMetadata.KEY_TITLE), approximateStreamPosition.coerceAtLeast(0),
    streamDuration.coerceAtLeast(0), isPlaying, isBuffering)

@Composable
private fun RemoteControls(
    session: CastSession, media: TvMedia?, queue: List<TvMedia>, index: Int, position: () -> Long, pause: () -> Unit, resume: (Int) -> Unit,
    busy: Boolean, pending: (Boolean) -> Unit, report: (String) -> Unit, close: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var client by remember(session) { mutableStateOf(session.remoteMediaClient) }
    LaunchedEffect(session) {
        while (session.isConnected && client == null) {
            delay(500)
            client = session.remoteMediaClient
        }
    }
    val remote = client
    val name = session.castDevice?.friendlyName ?: "Chromecast"
    var status by remember(remote) { mutableStateOf(remote?.snapshot()) }
    var drag by remember(status?.id) { mutableStateOf<Float?>(null) }
    DisposableEffect(Unit) { onDispose { pending(false) } }
    LaunchedEffect(remote) {
        while (remote != null && session.isConnected) {
            status = remote.snapshot()
            delay(600)
        }
    }
    fun send(transfer: Boolean = false, command: () -> PendingResult<RemoteMediaClient.MediaChannelResult>?) {
        if (busy) return
        pending(true)
        report("")
        scope.launch {
            try {
                if (transfer && media != null) TvSender.check(media)?.let { report(it); return@launch }
                val success = session === TvSender.session() && command()?.tvSuccess() == true
                if (success && transfer) pause()
                if (!success) report("Телевизор не принял команду. Проверьте соединение или используйте показ экрана.")
                status = remote?.snapshot()
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                report("Связь с телевизором прервана. Повторите подключение.")
            } finally { pending(false) }
        }
    }
    Text(name, style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.primary)
    if (remote == null) Text("Ожидаем готовности телевизора…")
    val current = status
    val same = media != null && current?.id == media.url
    if (remote != null && current?.id != null) {
        Text(current.title ?: "Сейчас на телевизоре", maxLines = 2, overflow = TextOverflow.Ellipsis)
        if (current.duration > 0) {
            Text(playerTime(tvReturnPosition(drag?.toLong() ?: current.position)) + " / " +
                playerTime(tvReturnPosition(current.duration)), style = MaterialTheme.typography.bodySmall)
            Slider(value = drag ?: current.position.toFloat().coerceIn(0f, current.duration.toFloat()),
                valueRange = 0f..current.duration.toFloat(), enabled = !busy, onValueChange = { drag = it },
                onValueChangeFinished = {
                    drag?.let { ms -> send { remote.seek(MediaSeekOptions.Builder().setPosition(ms.toLong()).build()) } }
                    drag = null
                })
        }
        FilledTonalButton(enabled = !busy, onClick = {
            send { if (current.playing || current.buffering) remote.pause() else remote.play() }
        }) { Text(if (current.playing || current.buffering) "Пауза на ТВ" else "Воспроизвести на ТВ") }
    }
    if (media != null && !same) {
        Button(enabled = remote != null && !busy, modifier = Modifier.fillMaxWidth(), onClick = {
            send(transfer = true) { TvSender.load(session, media, position()) }
        }) { Text("Передать на ТВ · " + media.title, maxLines = 2, overflow = TextOverflow.Ellipsis) }
    }
    if (queue.size in 2..60 && queue.getOrNull(index)?.url == media?.url) {
        OutlinedButton(enabled = remote != null && !busy, onClick = {
            send(transfer = true) { TvSender.loadQueue(session, queue, index, position()) }
        }) { Text("Передать очередь · "+queue.size) }
    } else if(queue.size>60) Text("Для большой очереди используйте SocialNet TV по коду.")
    if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
    if (same && remote != null) {
        OutlinedButton(enabled = !busy, onClick = {
            val ms = tvReturnPosition(remote.approximateStreamPosition)
            TvSender.stop()
            resume(ms)
            close()
        }) { Text("Продолжить на телефоне") }
    }
    TextButton(enabled = !busy, onClick = { TvSender.stop(); close() }) { Text("Отключить Chromecast") }
}
