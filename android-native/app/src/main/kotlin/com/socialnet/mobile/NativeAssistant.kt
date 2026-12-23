package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NativeAssistant(api: SocialnetApi, ownerId: Long = 0, newDialogRequest: Boolean = false, onNewDialogHandled: () -> Unit = {}, onCanStartNewDialog: (Boolean) -> Unit = {}) {
    var ready by remember(api) { mutableStateOf<Boolean?>(null) }
    var attempt by remember(api) { mutableIntStateOf(0) }
    var draft by remember(api) { mutableStateOf("") }
    var busy by remember(api) { mutableStateOf(false) }
    var error by remember(api) { mutableStateOf("") }
    var clear by remember(api) { mutableStateOf(false) }
    var replacement by remember(api) { mutableStateOf<String?>(null) }
    var healthOpen by remember(api) { mutableStateOf(false) }
    var healthQuestion by remember(api) { mutableStateOf<AssistantHealthQuestion?>(null) }
    var selectedTask by remember { mutableStateOf("") }
    var privacyOpen by remember { mutableStateOf(false) }
    var commands by remember(ownerId) { mutableStateOf(false) }
    fun propose(text: String) {
        if (draft.isBlank() || draft == text) { draft = text; selectedTask = "" }
        else replacement = text
    }
    if (commands && ownerId > 0) AssistantCommands(ownerId, onClose = { commands = false },
        onDraft = if (ready == true && !busy) ::propose else null)
    val androidContext = LocalContext.current
    val health = remember(androidContext) { HealthConnectAccess(androidContext) }
    val turns = remember(api) { mutableStateListOf<AssistantTurn>() }
    val scope = rememberCoroutineScope()
    val list = rememberLazyListState()
    val keyboardVisible = WindowInsets.ime.getBottom(androidx.compose.ui.platform.LocalDensity.current) > 0
    val keyboard = androidx.compose.ui.platform.LocalSoftwareKeyboardController.current
    SideEffect { onCanStartNewDialog(!busy && (turns.isNotEmpty() || draft.isNotBlank())) }
    DisposableEffect(Unit) { onDispose { onCanStartNewDialog(false) } }
    LaunchedEffect(newDialogRequest) {
        if (newDialogRequest) {
            if (!busy && (turns.isNotEmpty() || draft.isNotBlank())) clear = true
            onNewDialogHandled()
        }
    }

    LaunchedEffect(api, attempt) {
        ready = null
        error = ""
        try { ready = api.request("/ai/status").optBoolean("text") }
        catch (e: CancellationException) { throw e }
        catch (e: Exception) { ready = false; error = mobileOperationError(e) }
    }
    LaunchedEffect(turns.size) {
        if (turns.isNotEmpty()) list.animateScrollToItem(turns.lastIndex)
    }
    suspend fun sendPrompt(prompt: String, sensitive: Boolean = false) {
        check(!busy && ready == true && prompt.isNotBlank()) { "Ассистент сейчас недоступен." }
        require(prompt.codePointCount(0, prompt.length) <= 4000) { "Запрос слишком длинный." }
        busy = true
        error = ""
        val context = if (sensitive) emptyList() else assistantContext(turns.toList())
        try {
            val history = JSONArray()
            context.forEach { history.put(JSONObject().put("role", it.role).put("content", it.content)) }
            val result = api.request("/ai/generate", JSONObject()
                .put("kind", "chat").put("prompt", prompt).put("history", history))
                .optString("text").trim()
            check(result.isNotEmpty()) { "ИИ вернул пустой ответ. Попробуйте ещё раз." }
            turns.add(AssistantTurn("user", prompt, sensitive))
            turns.add(AssistantTurn("assistant", result, sensitive))
            // Keep a bounded in-memory display without persisting sensitive prompts.
            while (turns.size > 80) { turns.removeAt(0); turns.removeAt(0) }
            if (!sensitive) draft = ""
        } finally { busy = false }
    }
    fun send() {
        val prompt = draft.trim()
        if (busy || ready != true || prompt.isBlank()) return
        assistantHealthQuestion(prompt)?.let {
            healthQuestion = it; healthOpen = true; keyboard?.hide(); return
        }
        scope.launch {
            try { sendPrompt(prompt) }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = mobileOperationError(e) }
        }
    }
    if (healthOpen) AssistantHealthSheet(health, onClose = { healthOpen = false },
        onDisconnected = { turns.removeAll { it.sensitive } }, onSend = {
            sendPrompt(it, sensitive = true)
            if (draft.trim() == healthQuestion?.question) draft = ""
        }, initialQuestion = healthQuestion)
    if (clear) AlertDialog(onDismissRequest = { clear = false },
        title = { Text("Начать новый диалог?") },
        text = { Text("Сообщения этого диалога будут удалены с экрана.") },
        confirmButton = { TextButton(onClick = { turns.clear(); draft = ""; selectedTask = ""; error = ""; clear = false }) { Text("Начать") } },
        dismissButton = { TextButton(onClick = { clear = false }) { Text("Отмена") } })
    replacement?.let { prompt ->
        AlertDialog(onDismissRequest = { replacement = null }, title = { Text("Заменить черновик?") },
            text = { Text("В поле уже есть текст. Заменить его новым текстом?") },
            confirmButton = { TextButton(onClick = { draft = prompt; selectedTask = assistantSuggestions.firstOrNull { it.second == prompt }?.first.orEmpty(); replacement = null }) { Text("Заменить") } },
            dismissButton = { TextButton(onClick = { replacement = null }) { Text("Оставить мой текст") } })
    }

    Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (ownerId > 0 && !keyboardVisible) {
            AssistantTools(api, ownerId, enabled = ready == true && !busy, open = { commands = true }, onDraft = ::propose)
        }
        if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
        if (ready != true) {
            if (ready == null) LinearProgressIndicator(Modifier.fillMaxWidth())
            else {
                if (error.isBlank()) Text("ИИ пока не подключён или доступ отключён администратором.")
                Button(onClick = { attempt++ }) { Text("Проверить снова") }
            }
        } else {
            if (turns.isNotEmpty() && !keyboardVisible) AssistantTaskPicker(selected = selectedTask, enabled = !busy, onHealth = { healthQuestion = null; healthOpen = true }) { title, prompt ->
                if (draft.isBlank() || draft == prompt) { draft = prompt; selectedTask = title } else replacement = prompt
            }
            LazyColumn(Modifier.weight(1f), state = list, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (turns.isEmpty()) {
                    item {
                        AssistantTaskPicker(selected = selectedTask, enabled = !busy, onHealth = { healthQuestion = null; healthOpen = true }) { title, prompt ->
                            if (draft.isBlank() || draft == prompt) { draft = prompt; selectedTask = title }
                            else replacement = prompt
                        }
                    }
                    item {
                        TextButton(onClick = { privacyOpen = !privacyOpen }) {
                            Icon(Icons.Outlined.Info, null, Modifier.size(18.dp)); Spacer(Modifier.width(8.dp))
                            Text(if (privacyOpen) "Скрыть подробности" else "Как используются сообщения")
                        }
                        if (privacyOpen) Text("ИИ получает ваш запрос и последние сообщения этого диалога. Сводки здоровья и ответы на них повторно не передаются. История хранится, пока открыт экран. Личная переписка не передаётся. Ассистент готовит текст; формы и публикации создаются отдельно.",
                            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                } else items(turns) { turn ->
                    Surface(shape = MaterialTheme.shapes.large,
                        color = if (turn.role == "user") MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainer) {
                        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(if (turn.role == "user") "Вы" else "SocialNet AI", style = MaterialTheme.typography.labelLarge)
                            SelectionContainer { Text(turn.content) }
                            if (turn.role == "assistant" && !turn.sensitive) AssistantAnswerTools(turn.content)
                        }
                    }
                }
            }
            if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Bottom) {
                SocialTextField(value = draft, onValueChange = { draft = it.take(4000) }, enabled = !busy,
                    label = { Text("Сообщение ИИ") }, maxLines = if (keyboardVisible) 3 else 5, modifier = Modifier.weight(1f))
                FilledIconButton(enabled = !busy && draft.isNotBlank(), onClick = ::send,
                    modifier = Modifier.padding(bottom = 2.dp).size(52.dp)) {
                    if (busy) CircularProgressIndicator(Modifier.size(24.dp).semantics { contentDescription = "Готовим ответ" }, strokeWidth = 2.dp)
                    else Icon(Icons.AutoMirrored.Outlined.Send, "Отправить ИИ", Modifier.size(24.dp))
                }
            }
        }
    }
}
