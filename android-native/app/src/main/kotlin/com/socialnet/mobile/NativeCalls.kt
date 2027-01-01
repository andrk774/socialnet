package com.socialnet.mobile

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.SystemClock
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject
import org.webrtc.RendererCommon
import org.webrtc.SurfaceViewRenderer

@Composable
internal fun NativeCalls(vm: MobileModel) {
    val context = LocalContext.current
    var tab by rememberSaveable { mutableIntStateOf(0) }
    var query by rememberSaveable { mutableStateOf("") }
    var newCall by rememberSaveable { mutableStateOf(false) }
    var rooms by rememberSaveable { mutableStateOf(false) }
    val calls = vm.calls
    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(newCall, { newCall = !newCall; rooms = false }, label = { Text("Позвонить") },
                leadingIcon = { Icon(Icons.Outlined.Call, null) })
            FilterChip(rooms, { rooms = !rooms; newCall = false }, label = { Text("Комнаты") },
                leadingIcon = { Icon(Icons.Outlined.Groups, null) })
            IconButton(onClick = { openSection(context, "calls") }) { Icon(Icons.Outlined.OpenInNew, "Открыть веб-версию звонков") }
        }
        when {
            rooms -> {
                SocialSearch(query, { query = it }, "Название чата", Modifier.fillMaxWidth())
                LazyColumn {
                    items(vm.chats.filter { it.title.contains(query.trim(), true) }, key = { it.id }) { chat ->
                        ListItem(headlineContent = { Text(chat.title) },
                            leadingContent = { SocialAvatar(vm.api, chat.avatar, chat.title) },
                            trailingContent = { Icon(Icons.Outlined.VideoCall, "Комнаты звонков") },
                            modifier = Modifier.clickable { calls.roomChat = chat })
                    }
                    if (vm.chatCursor != null) item {
                        TextButton(onClick = { vm.olderChats() }, enabled = !vm.busy) { Text("Ещё беседы") }
                    }
                    if (vm.chats.isEmpty()) item { Text("Для комнаты нужна беседа с участниками") }
                }
            }
            newCall -> {
                CallFriendPicker(vm)
            }
            else -> {
                SocialTabs(listOf("Все", "Пропущенные", "Активные"), tab) { tab = it }
                CallHistory(vm, tab)
            }
        }
    }
}

@Composable
private fun ColumnScope.CallFriendPicker(vm: MobileModel) {
    val owner = vm.recordingOwner
    val focus = LocalFocusManager.current
    var expanded by remember(owner) { mutableStateOf(true) }
    var query by remember(owner) { mutableStateOf("") }
    var selected by remember(owner) { mutableStateOf<ChatContact?>(null) }
    fun close() {
        focus.clearFocus()
        expanded = false
    }
    androidx.activity.compose.BackHandler(enabled = expanded) { close() }
    OutlinedTextField(
        value = query, singleLine = true,
        onValueChange = { query = it.withinLimit(64); selected = null; expanded = true },
        label = { Text("Кому позвонить?") },
        placeholder = { Text("Имя или логин") },
        leadingIcon = { Icon(Icons.Outlined.Search, null) },
        trailingIcon = {
            IconButton(onClick = { if (expanded) close() else expanded = true }) {
                Icon(if (expanded) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
                    if (expanded) "Скрыть список" else "Показать друзей")
            }
        },
        shape = RoundedCornerShape(16.dp),
        modifier = Modifier.fillMaxWidth().onFocusChanged { if (it.isFocused) expanded = true }
    )
    if (expanded) {
        Surface(shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceContainerLow,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
            modifier = Modifier.fillMaxWidth().weight(1f, fill = false)) {
            Column(Modifier.padding(12.dp)) {
                ContactResults(vm, query, friendsFirst = true) { person ->
                    CallRow(vm, person, "@${person.username}", Modifier.clickable {
                        selected = person
                        query = ""
                        close()
                    })
                }
            }
        }
    } else selected?.let { person -> CallRow(vm, person, "@${person.username}") }
}

@Composable
private fun CallRow(vm: MobileModel, person: ChatContact, detail: String, modifier: Modifier = Modifier) {
    Row(modifier.fillMaxWidth().padding(vertical = 9.dp), verticalAlignment = Alignment.CenterVertically) {
        ContactLabel(vm.api, person, detail)
        IconButton(onClick = { vm.calls.dial(vm.recordingOwner, person, false) }) {
            Icon(Icons.Outlined.Call, "Позвонить · ${person.name}", tint = MaterialTheme.colorScheme.primary)
        }
        IconButton(onClick = { vm.calls.dial(vm.recordingOwner, person, true) }) {
            Icon(Icons.Outlined.Videocam, "Видеозвонок · ${person.name}", tint = MaterialTheme.colorScheme.primary)
        }
    }
}

@Composable
private fun CallHistory(vm: MobileModel, tab: Int) {
    var page by remember { mutableStateOf(emptyList<CallRecord>()) }
    var cursor by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var clear by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var refresh by remember { mutableIntStateOf(0) }
    val scope = rememberCoroutineScope()
    val owner = vm.recordingOwner
    suspend fun load(before: String? = null, delete: Boolean = false) {
        busy = true
        error = ""
        try {
            if (delete) {
                vm.api.update("/calls/history", JSONObject(), "DELETE")
                page = page.filter { it.visible(owner, 2) }
            }
            val data = vm.api.request("/calls" + (before?.let { "?before=$it" } ?: ""), allowOffline = false)
            val records = data.objectItems().map { it.callRecord() }
            page = if (before == null) records else (page + records).distinctBy { it.id }
            cursor = data.pageCursor()?.takeIf { it.toLongOrNull() != null && it != before }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = mobileOperationError(e)
        } finally {
            busy = false
        }
    }
    LaunchedEffect(vm.calls.revision, refresh) { if (vm.calls.current == null) load() }
    if (clear) AlertDialog(onDismissRequest = { clear = false }, title = { Text("Очистить историю?") },
        text = { Text("Завершённые звонки исчезнут только у вас.") },
        confirmButton = { TextButton(onClick = { clear = false; scope.launch { load(delete = true) } }) { Text("Очистить") } },
        dismissButton = { TextButton(onClick = { clear = false }) { Text("Отмена") } })
    val shown = remember(page, owner, tab) { page.filter { it.visible(owner, tab) } }
    LazyColumn(Modifier.fillMaxSize()) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("История", Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
                IconButton(onClick = { refresh++ }, enabled = !busy) { Icon(Icons.Outlined.Refresh, "Обновить") }
                IconButton(onClick = { clear = true }, enabled = !busy && page.isNotEmpty()) { Icon(Icons.Outlined.DeleteOutline, "Очистить историю") }
            }
            if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
            else if (!busy && shown.isEmpty()) Text("Звонков пока нет", Modifier.padding(vertical = 20.dp))
        }
        items(shown, key = { it.id }) { call ->
            RecentCall(vm.api, call, owner, Modifier.animateItem(placementSpec = null, fadeOutSpec = null)) { video ->
                vm.calls.dial(owner, call.peer, video)
            }
        }
        if (cursor != null) item {
            TextButton(onClick = { scope.launch { load(cursor) } }, enabled = !busy) { Text("Показать ещё") }
        }
    }
}

@Composable
private fun CallRooms(vm: MobileModel, chat: Chat) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val close = { vm.calls.roomChat = null }
    var rooms by remember { mutableStateOf(emptyList<JSONObject>()) }
    var title by rememberSaveable { mutableStateOf(chat.title.withinLimit(120)) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    suspend fun load(create: Boolean) {
        busy = true
        error = ""
        try {
            if (create) {
                val body = JSONObject().put("conversation_id", chat.id).put("title", title.trim())
                val result = vm.api.request("/call-rooms", body, allowOffline = false)
                rooms = listOf(result.put("title", title.trim())) + rooms
            } else rooms = vm.api.request("/call-rooms?conversation_id=${chat.id}", allowOffline = false).objectItems()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = mobileOperationError(e)
        } finally {
            busy = false
        }
    }
    LaunchedEffect(chat.id) { load(false) }
    Dialog(onDismissRequest = { if (!busy) close() }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(Modifier.fillMaxSize()) {
            LazyColumn(Modifier.safeDrawingPadding().imePadding().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                item {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Комнаты звонков", Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
                        IconButton(onClick = close, enabled = !busy) { Icon(Icons.Outlined.Close, "Закрыть") }
                    }
                    Text(chat.title, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("Войти могут только участники беседы. Ссылка действует 24 часа.", style = MaterialTheme.typography.bodySmall)
                }
                item {
                    SocialTextField(title, { title = it.withinLimit(120) }, Modifier.fillMaxWidth(), label = { Text("Название комнаты") }, singleLine = true)
                    Button(onClick = { scope.launch { load(true) } }, enabled = title.isNotBlank() && !busy) { Text("Создать комнату") }
                    if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                    if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
                }
                item {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Открытые комнаты", Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
                        IconButton(onClick = { scope.launch { load(false) } }, enabled = !busy) { Icon(Icons.Outlined.Refresh, "Обновить") }
                    }
                    if (rooms.isEmpty() && !busy && error.isBlank()) Text("Пока нет комнат")
                    if (rooms.isNotEmpty()) Text("Для показа экрана войдите с видео. Запись и эфир доступны в веб-версии.",
                        style = MaterialTheme.typography.bodySmall)
                }
                items(rooms, key = { it.getString("id") }) { room ->
                    val id = room.getString("id")
                    val path = "calls/room/$id"
                    val name = room.getString("title")
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(12.dp)) {
                            Text(name, style = MaterialTheme.typography.titleMedium)
                            Row(Modifier.horizontalScroll(rememberScrollState()), verticalAlignment = Alignment.CenterVertically) {
                                TextButton(onClick = { vm.calls.join(vm.recordingOwner, id, name, false) }) {
                                    Icon(Icons.Outlined.Call, null)
                                    Text("Аудио")
                                }
                                TextButton(onClick = { vm.calls.join(vm.recordingOwner, id, name, true) }) {
                                    Icon(Icons.Outlined.Videocam, null)
                                    Text("Видео")
                                }
                                IconButton(onClick = { openSection(context, path) }) {
                                    Icon(Icons.Outlined.OpenInNew, "Войти через веб-версию")
                                }
                                IconButton(onClick = {
                                    val clipboard = context.getSystemService(android.content.ClipboardManager::class.java)
                                    clipboard?.setPrimaryClip(android.content.ClipData.newPlainText("Ссылка на звонок", BuildConfig.SERVER_URL + path))
                                }) { Icon(Icons.Outlined.ContentCopy, "Скопировать ссылку") }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
internal fun CallOverlay(vm: MobileModel) {
    val calls = vm.calls
    val context = LocalContext.current
    calls.roomChat?.let { key(it.id) { CallRooms(vm, it) } }
    if (calls.error.isNotBlank()) AlertDialog(onDismissRequest = { calls.error = "" },
        title = { Text("Звонок завершён") }, text = { Text(calls.error) },
        confirmButton = { TextButton(onClick = { calls.error = "" }) { Text("Закрыть") } },
        dismissButton = { TextButton(onClick = { calls.error = ""; openSection(context, calls.fallback) }) { Text("Веб-версия") } })
    calls.current?.let { call ->
        key(call.key) {
            val needed = if (call.video) arrayOf(Manifest.permission.RECORD_AUDIO, Manifest.permission.CAMERA)
                else arrayOf(Manifest.permission.RECORD_AUDIO)
            fun granted() = needed.all { context.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }
            val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
                calls.permission(call, granted())
            }
            LaunchedEffect(call.step) {
                if (call.step == CallStep.Permission && !call.permissionLaunched) {
                    call.permissionLaunched = true
                    if (granted()) calls.permission(call, true) else launcher.launch(needed)
                }
            }
            Dialog(onDismissRequest = { calls.finish(call) },
                properties = DialogProperties(usePlatformDefaultWidth = false, dismissOnClickOutside = false)) {
                ActiveCall(vm, call)
            }
        }
    }
}

@Composable
internal fun CallSurface(media: NativeRtc, preview: Boolean, modifier: Modifier, target: CallVideo? = null) {
    val egl = media.eglContext ?: return
    val sink = target ?: if (preview) media.preview else media.remote
    AndroidView(modifier = modifier, factory = { context ->
        SurfaceViewRenderer(context).apply {
            setZOrderMediaOverlay(preview)
            init(egl, null)
            setScalingType(RendererCommon.ScalingType.SCALE_ASPECT_FIT)
            sink.attach(this)
        }
    }, update = { it.setMirror(preview && media.front) }, onRelease = {
        sink.detach(it)
        it.release()
    })
}

@Composable
private fun CallButton(icon: ImageVector, name: String, color: Color = Color(0xFF35465F), action: () -> Unit) {
    FilledIconButton(onClick = action, modifier = Modifier.size(52.dp),
        colors = IconButtonDefaults.filledIconButtonColors(containerColor = color, contentColor = Color.White)) {
        Icon(icon, name)
    }
}

@Composable
private fun ActiveCall(vm: MobileModel, call: CallSession) {
    val media = call.media
    val room = call.room
    val incoming = call.step == CallStep.Incoming
    val context = LocalContext.current
    var grantFor by rememberSaveable { mutableStateOf<String?>(null) }
    var explainShare by remember(call.key) { mutableStateOf(false) }
    fun projectionTarget() = "${call.key}:${room?.presentationEpoch ?: -1L}"
    val capture = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val requested = grantFor
        grantFor = null
        val data = result.data
        if (result.resultCode == android.app.Activity.RESULT_OK && data != null &&
            vm.calls.current === call && call.step == CallStep.Connected && call.video &&
            media != null && call.media === media && call.room === room) {
            if (requested != projectionTarget() || call.interrupted) {
                android.widget.Toast.makeText(context, "Условия звонка изменились. Повторите показ экрана.", android.widget.Toast.LENGTH_SHORT).show()
            } else if (media.shareScreen(call.key, data) { room?.updateMedia() }) {
                room?.updateMedia()
            } else {
                android.widget.Toast.makeText(context, "Не удалось начать показ экрана", android.widget.Toast.LENGTH_SHORT).show()
            }
        }
    }
    if (explainShare) AlertDialog(onDismissRequest = { explainShare = false },
        title = { Text("Показать экран?") },
        text = {
            Text(if (room != null) "Экран увидят участники этого зала, включая тех, кто подключится позже. Скройте личные данные. Камера будет выключена."
                else "Собеседник увидит выбранное окно или экран. Скройте личные данные. Камера будет выключена.")
        },
        confirmButton = {
            TextButton({
                explainShare = false
                if (grantFor == null && vm.calls.current === call && call.step == CallStep.Connected && !call.interrupted) {
                    grantFor = projectionTarget()
                    try {
                        val projection = context.getSystemService(android.media.projection.MediaProjectionManager::class.java)
                        capture.launch(checkNotNull(projection).createScreenCaptureIntent())
                    } catch (_: Exception) {
                        grantFor = null
                        android.widget.Toast.makeText(context, "Показ экрана недоступен", android.widget.Toast.LENGTH_SHORT).show()
                    }
                }
            }, enabled = !call.interrupted && call.step == CallStep.Connected) { Text("Продолжить") }
        },
        dismissButton = { TextButton({ explainShare = false }) { Text("Отмена") } })
    var elapsed by remember { mutableLongStateOf(0) }
    LaunchedEffect(call.connectedAt) {
        if (call.connectedAt > 0) while (true) {
            elapsed = (SystemClock.elapsedRealtime() - call.connectedAt) / 1000
            delay(1000)
        }
    }
    val status = when (call.step) {
        CallStep.Incoming -> if (call.video) "Входящий видеозвонок" else "Входящий аудиозвонок"
        CallStep.Permission -> "Ожидаем разрешения"
        CallStep.Preparing -> "Подготовка звонка…"
        CallStep.Ringing -> "Ожидание ответа…"
        CallStep.Connecting -> "Устанавливаем соединение…"
        CallStep.Reconnecting -> "Восстанавливаем связь…"
        CallStep.Connected -> "%02d:%02d".format(elapsed / 60, elapsed % 60)
    }
    val red = Color(0xFFC93644)
    CallStage(call.contact.name, if (media?.sharing == true) "Показ экрана · $status" else status, call.video, call.interrupted, controls = {
        if (incoming) {
            IncomingActions(reject = { vm.calls.finish(call) }, accept = { vm.calls.accept(call) })
        } else {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly, verticalAlignment = Alignment.CenterVertically) {
                Row(Modifier.weight(1f, fill = false).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (media != null) {
                        fun control(block: () -> Unit) {
                            if (vm.calls.current !== call) return
                            try { block() } catch (_: Exception) { vm.calls.finish(call, "Не удалось переключить устройство") }
                        }
                        CallButton(if (media.muted) Icons.Outlined.MicOff else Icons.Outlined.Mic,
                            if (media.muted) "Включить микрофон" else "Выключить микрофон") { control { media.mute(); room?.updateMedia() } }
                        CallButton(if (media.speaker) Icons.Outlined.VolumeUp else Icons.Outlined.VolumeDown,
                            if (media.speaker) "Выключить громкую связь" else "Включить громкую связь") { control { media.route(!media.speaker) } }
                        if (media.sharing) {
                            CallButton(Icons.Outlined.StopScreenShare, "Остановить показ экрана", red) { media.stopScreen() }
                        } else if (call.video && call.step == CallStep.Connected && !call.interrupted) {
                            CallButton(Icons.Outlined.ScreenShare, "Показать экран") {
                                if (grantFor == null && vm.calls.current === call) explainShare = true
                            }
                        }
                        if (call.video && !media.sharing) {
                            CallButton(if (media.cameraOn) Icons.Outlined.Videocam else Icons.Outlined.VideocamOff,
                                if (media.cameraOn) "Выключить камеру" else "Включить камеру") { control { media.toggleCamera(); room?.updateMedia() } }
                            if (media.cameraOn) CallButton(Icons.Outlined.Cameraswitch, "Сменить камеру") { control { media.switchCamera() } }
                        }
                    }
                }
                CallButton(Icons.Outlined.CallEnd, "Завершить звонок", red) { vm.calls.finish(call) }
            }
        }
    }) {
        if (room != null && media != null) {
            RoomPanel(room, media)
        } else if (media == null || !call.video || !media.hasRemote) {
            Box(Modifier.background(Color.White.copy(alpha = .07f), androidx.compose.foundation.shape.CircleShape)
                .padding(14.dp), contentAlignment = Alignment.Center) {
                SocialAvatar(vm.api, call.contact.avatar, call.contact.name, 108.dp, round = true)
            }
        }
        if (media != null && call.video && room == null) {
            if (media.hasRemote) CallSurface(media, false, Modifier.fillMaxSize())
            if (media.cameraOn) CallSurface(media, true, Modifier.align(Alignment.BottomEnd)
                .widthIn(max = 106.dp).aspectRatio(106f / 148f))
        }
    }
}
