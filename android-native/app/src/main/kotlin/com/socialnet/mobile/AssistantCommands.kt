package com.socialnet.mobile

import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.speech.RecognizerIntent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.socialnet.mobile.RoutineAction.*
import kotlinx.coroutines.launch

@Composable
internal fun AssistantCommands(owner: Long, onClose: () -> Unit, onDraft: ((String) -> Unit)? = null) {
    if (owner <= 0) return
    key(owner) {
        val context = LocalContext.current
        val prefs = remember { context.getSharedPreferences("assistant-routines-" + owner, Context.MODE_PRIVATE) }
        var routines by remember { mutableStateOf(loadRoutines(prefs.getString("v1", null))) }
        var editing by remember { mutableStateOf<Int?>(null) }
        var driving by remember { mutableStateOf(false) }
        var command by remember { mutableStateOf("") }
        var feedback by remember { mutableStateOf("") }
        var devices by remember { mutableStateOf<HomeConnection?>(null) }
        var homeOpen by remember { mutableStateOf(false) }
        var sending by remember { mutableStateOf(false) }
        val homeScope = rememberCoroutineScope()
        var confirm by remember { mutableStateOf<List<RoutineStep>?>(null) }
        var awaitingTorch by remember { mutableStateOf<Boolean?>(null) }
        val camera = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed ->
            val enabled = awaitingTorch
            awaitingTorch = null
            if (enabled != null) feedback = when {
                !allowed -> "Фонарик требует доступа к камере"
                runCatching { assistantTorch(context, enabled) }.isFailure -> "Фонарик недоступен"
                enabled -> "Фонарик включён"
                else -> "Фонарик выключен"
            }
        }
        fun save(updated: List<UserRoutine>) {
            prefs.edit().putString("v1", encodeRoutines(updated)).apply()
            routines = updated
            editing = null
            feedback = ""
        }
        fun execute(plan: List<RoutineStep>) {
            val music by lazy { MusicSession.get(context) }
            val notes = mutableListOf<String>()
            for (step in plan) {
                val action = step.action
                try {
                    if (action.local && music.current == null) {
                        notes += "Сначала выберите трек в разделе «Музыка»"
                        continue
                    }
                    when (action) {
                        PLAY -> music.resume()
                        PAUSE -> music.pause()
                        NEXT -> music.next()
                        PREVIOUS -> music.previous()
                        SLEEP -> music.sleep(30)
                        DRIVE -> driving = true
                        DEVICES -> homeOpen = true
                        ON, OFF -> {
                            val connection = devices
                            val device = connection?.resolve(step.value)
                            if (connection == null) {
                                homeOpen = true
                                notes += "Подключите устройства, затем повторите команду"
                            } else if (device == null) {
                                notes += "Нет однозначного совпадения. Выберите устройство в разделе «Умный дом»."
                            } else if (!sending) {
                                sending = true
                                homeScope.launch {
                                    try {
                                        feedback = if (connection.change(device, action == ON))
                                            "Команда в очереди · " + device.label
                                        else "Сервер не подтвердил постановку команды в очередь"
                                    } finally { sending = false }
                                }
                            }
                        }
                        CHATS, MUSIC, FEED, NOTICES, CLIPS, FRIENDS, SEARCH -> {
                            openMainDestination(context, action.title)
                            onClose()
                            return
                        }
                        TORCH_ON, TORCH_OFF -> {
                            val permission = android.Manifest.permission.CAMERA
                            if (context.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED) {
                                assistantTorch(context, action == TORCH_ON)
                            } else {
                                awaitingTorch = action == TORCH_ON
                                camera.launch(permission)
                            }
                        }
                        else -> launchCommand(context, step)
                    }
                    if (action.local) notes += if (action == SLEEP) "Пауза через 30 минут" else action.title
                } catch (_: Exception) {
                    notes += "«" + action.title + "» недоступно. Проверьте приложение и разрешения."
                    break
                }
            }
            if (!driving) command = ""
            feedback = notes.joinToString("\n")
        }
        fun run(input: String, spoken: Boolean = false) {
            if (sending || confirm != null || homeOpen) return
            val plan = planRoutine(input, routines)
            feedback = ""
            if (plan == null) {
                feedback = if (driving) "Команда не распознана. Повторите после остановки."
                    else "Не нашёл команду. Проверьте фразу или подготовьте вопрос ИИ."
                return
            }
            // Never forward unconfirmed speech or a saved query to other apps.
            if (plan.any { it.value.isNotEmpty() || (spoken && !it.action.local && it.action != DRIVE) }) confirm = plan
            else execute(plan)
        }
        var micSession by remember { mutableIntStateOf(0) }
        fun voice(line: String) {
            command = line
            run(line, spoken = true)
        }
        val speech = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { response ->
            if (response.resultCode == Activity.RESULT_OK) {
                val line = response.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
                if (line.isNullOrBlank() || line.length > 256) feedback = "Не удалось разобрать короткую команду"
                else {
                    voice(mangoWake(line) ?: line)
                }
            }
        }
        fun listen() {
            micSession++
            runCatching { speech.launch(speechPrompt()) }.onFailure {
                feedback = "Распознавание речи не установлено. Команду можно ввести вручную."
            }
        }
        fun back() {
            feedback = ""
            when {
                editing != null -> editing = null
                driving -> driving = false
                else -> onClose()
            }
        }
        Dialog(onDismissRequest = ::back, properties = DialogProperties(usePlatformDefaultWidth = false)) {
            Surface(Modifier.fillMaxSize()) {
                Column(Modifier.safeDrawingPadding().imePadding().padding(horizontal = 16.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(when {
                            editing != null -> "Настройка сценария"
                            driving -> "За рулём"
                            else -> "Сценарии и команды"
                        }, Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
                        IconButton(onClick = ::back) { Icon(Icons.Outlined.Close, "Закрыть") }
                    }
                    key(driving, editing) {
                        Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(vertical = 12.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            val index = editing
                            if (index != null) {
                                RoutineEditor(routines, index, onSave = ::save)
                            } else {
                                if (feedback.isNotBlank()) Text(feedback, color = MaterialTheme.colorScheme.primary)
                                if (!homeOpen && confirm == null && !sending) key(micSession) { MangoWake(::voice) }
                                if (driving) {
                                    DrivingActions(onSpeak = ::listen, onCommand = { run(it) })
                                } else {
                                    FilledTonalButton(onClick = { driving = true; feedback = "" }, modifier = Modifier.fillMaxWidth()) {
                                        Icon(Icons.Outlined.DirectionsCar, null)
                                        Spacer(Modifier.width(10.dp))
                                        Text("За рулём")
                                    }
                                    SocialTextField(value = command, onValueChange = { command = it.take(256); feedback = "" },
                                        modifier = Modifier.fillMaxWidth(), label = { Text("Команда или вопрос") },
                                        placeholder = { Text("Таймер на 5 минут") }, maxLines = 3)
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        FilledIconButton(onClick = ::listen, modifier = Modifier.size(52.dp)) {
                                            Icon(Icons.Outlined.Mic, "Сказать команду")
                                        }
                                        Button(onClick = { run(command) }, enabled = command.isNotBlank(),
                                            modifier = Modifier.weight(1f).heightIn(min = 52.dp)) { Text("Выполнить") }
                                    }
                                    if (command.isNotBlank() && onDraft != null) {
                                        TextButton(onClick = { onDraft(command.trim()); onClose() }) { Text("В черновик ИИ") }
                                    }
                                    Text("Микрофон запускается по кнопке. Системное распознавание речи может использовать интернет.",
                                        style = MaterialTheme.typography.bodySmall)
                                    HorizontalDivider()
                                    Text("Мои сценарии", style = MaterialTheme.typography.titleMedium)
                                    Text("Задайте место назначения в сценарии «Иду на работу». Без адреса откроются карты.",
                                        style = MaterialTheme.typography.bodySmall)
                                    routines.forEachIndexed { i, routine ->
                                        Card(onClick = { run(routine.phrase) }, modifier = Modifier.fillMaxWidth()) {
                                            Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                                                Icon(Icons.Outlined.PlayArrow, null, tint = MaterialTheme.colorScheme.primary)
                                                Column(Modifier.weight(1f).padding(horizontal = 8.dp)) {
                                                    Text(routine.phrase, style = MaterialTheme.typography.titleMedium)
                                                    Text(routine.steps.joinToString(" → ") { parseRoutineStep(it)?.action?.title.orEmpty() },
                                                        style = MaterialTheme.typography.bodySmall)
                                                }
                                                IconButton(onClick = { editing = i }) {
                                                    Icon(Icons.Outlined.Edit, "Изменить " + routine.phrase)
                                                }
                                            }
                                        }
                                    }
                                    if (routines.size < 40) OutlinedButton(onClick = { editing = routines.size },
                                        modifier = Modifier.fillMaxWidth()) { Text("Создать сценарий") }
                                    Text("Быстрые команды", style = MaterialTheme.typography.titleMedium)
                                    RoutineChips { command = it; run(it) }
                                    Text("«Включи свет в спальне» сработает после подключения устройства с таким именем в разделе «Умный дом». " +
                                        "«Маршрут до вокзала», «Позвони +7…», «СМС я в пути», «Будильник на 07:30». " +
                                        "«Уснуть под музыку» остановит плеер через 30 минут. Для внешних действий нужны совместимые приложения.",
                                        style = MaterialTheme.typography.bodySmall)
                                }
                            }
                        }
                    }
                }
            }
        }
        if (homeOpen) HomeDialog(devices, onChange = { devices = it }, onClose = { homeOpen = false },
            onCommand = { device, on ->
                homeOpen = false
                confirm = listOf(RoutineStep(if (on) ON else OFF, device.label))
            })
        confirm?.let { plan ->
            AlertDialog(onDismissRequest = { confirm = null },
                title = { Text("Подтвердите команду") },
                text = { Text(plan.joinToString("\n") { it.display() } +
                    if (plan.last().action in listOf(ON, OFF)) "\n\nКоманда для умного дома. Проверьте имя устройства."
                    else if (plan.last().value.isNotBlank()) "\n\nПараметры последнего действия получит соответствующее приложение." else "") },
                confirmButton = { TextButton(onClick = { confirm = null; execute(plan) }) { Text("Продолжить") } },
                dismissButton = { TextButton(onClick = { confirm = null }) { Text("Отмена") } })
        }
    }
}

@Composable
private fun DrivingActions(onSpeak: () -> Unit, onCommand: (String) -> Unit) {
    Text("Настройте всё до поездки. Для действий с экраном остановитесь в безопасном месте.",
        style = MaterialTheme.typography.bodyMedium)
    Button(onClick = onSpeak, modifier = Modifier.fillMaxWidth().heightIn(min = 80.dp)) {
        Icon(Icons.Outlined.Mic, null, Modifier.size(32.dp))
        Text("  Сказать команду", style = MaterialTheme.typography.titleMedium)
    }
    listOf(listOf(PLAY, PAUSE), listOf(PREVIOUS, NEXT), listOf(ROUTE, DIAL), listOf(SMS, CHATS)).forEach { pair ->
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            pair.forEach { item ->
                FilledTonalButton(onClick = { onCommand(item.title) },
                    modifier = Modifier.weight(1f).heightIn(min = 76.dp), shape = MaterialTheme.shapes.large,
                    contentPadding = PaddingValues(8.dp)) {
                    Text(item.title, style = MaterialTheme.typography.titleMedium)
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun RoutineChips(onPick: (String) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        RoutineAction.entries.filter { it != ON && it != OFF }.forEach { action ->
            AssistChip(onClick = { onPick(action.title) }, label = { Text(action.title) })
        }
    }
}

@Composable
private fun RoutineEditor(routines: List<UserRoutine>, index: Int, onSave: (List<UserRoutine>) -> Unit) {
    val original = routines.getOrNull(index)
    var phrase by remember { mutableStateOf(original?.phrase.orEmpty()) }
    var script by remember { mutableStateOf(original?.steps?.joinToString("\n").orEmpty()) }
    var remove by remember { mutableStateOf(false) }
    val candidate = UserRoutine(phrase.trim(), script.lines().map { it.trim() }.filter { it.isNotEmpty() })
    val other = routines.filterIndexed { i, _ -> i != index }
    val error = routineError(candidate, other)
    SocialTextField(phrase, { phrase = it.take(48) }, modifier = Modifier.fillMaxWidth(),
        label = { Text("Фраза запуска") }, singleLine = true)
    SocialTextField(script, { script = it.take(2060) }, modifier = Modifier.fillMaxWidth(),
        label = { Text("По одному действию в строке") }, maxLines = 8)
    Text("Добавьте действия ниже или введите их по порядку. Например, «Продолжить» и на новой строке «Маршрут до работы». " +
        "Можно сохранить и одно действие. Сценарии хранятся в этом профиле на устройстве.",
        style = MaterialTheme.typography.bodySmall)
    if (error != null) Text(error, color = MaterialTheme.colorScheme.error)
    Button(onClick = { onSave(routines.toMutableList().apply {
        if (original == null) add(candidate) else set(index, candidate)
    }) }, enabled = error == null, modifier = Modifier.fillMaxWidth()) { Text("Сохранить") }
    if (original != null) TextButton(onClick = { remove = true }) { Text("Удалить сценарий") }
    RoutineChips { if (candidate.steps.size < 8) script = (candidate.steps + it).joinToString("\n") }
    if (remove) AlertDialog(onDismissRequest = { remove = false }, title = { Text("Удалить сценарий?") },
        confirmButton = { TextButton(onClick = { onSave(other) }) { Text("Удалить") } },
        dismissButton = { TextButton(onClick = { remove = false }) { Text("Отмена") } })
}
