package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

@Composable
fun NativeAssistant(api: SocialnetApi) {
    var ready by remember(api) { mutableStateOf<Boolean?>(null) }
    var attempt by remember(api) { mutableIntStateOf(0) }
    var draft by remember(api) { mutableStateOf("") }
    var busy by remember(api) { mutableStateOf(false) }
    var error by remember(api) { mutableStateOf("") }
    var clear by remember(api) { mutableStateOf(false) }
    var replacement by remember(api) { mutableStateOf<String?>(null) }
    var healthOpen by remember(api) { mutableStateOf(false) }
    val androidContext = LocalContext.current
    val health = remember(androidContext) { HealthConnectAccess(androidContext) }
    val turns = remember(api) { mutableStateListOf<AssistantTurn>() }
    val scope = rememberCoroutineScope()
    val list = rememberLazyListState()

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
        scope.launch {
            try { sendPrompt(prompt) }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = mobileOperationError(e) }
        }
    }
    if (healthOpen) AssistantHealthSheet(health, onClose = { healthOpen = false },
        onDisconnected = { turns.removeAll { it.sensitive } }, onSend = { sendPrompt(it, sensitive = true) })
    if (clear) AlertDialog(onDismissRequest = { clear = false },
        title = { Text("Начать новый диалог?") },
        text = { Text("Сообщения этого диалога будут удалены с экрана.") },
        confirmButton = { TextButton(onClick = { turns.clear(); draft = ""; error = ""; clear = false }) { Text("Начать") } },
        dismissButton = { TextButton(onClick = { clear = false }) { Text("Отмена") } })
    replacement?.let { prompt ->
        AlertDialog(onDismissRequest = { replacement = null }, title = { Text("Заменить черновик?") },
            text = { Text("В поле уже есть текст. Заменить его выбранным примером запроса?") },
            confirmButton = { TextButton(onClick = { draft = prompt; replacement = null }) { Text("Заменить") } },
            dismissButton = { TextButton(onClick = { replacement = null }) { Text("Оставить мой текст") } })
    }

    Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (turns.isNotEmpty()) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
            TextButton(enabled = !busy, onClick = { clear = true }) { Text("Новый диалог") }
        }
        Text("ИИ получает ваш запрос и последние сообщения этого диалога. Сводки здоровья и ответы на них повторно не передаются. История хранится, пока открыт экран. Личная переписка не передаётся.",
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
        if (ready != true) {
            if (ready == null) LinearProgressIndicator(Modifier.fillMaxWidth())
            else {
                if (error.isBlank()) Text("ИИ пока не подключён или доступ отключён администратором.")
                Button(onClick = { attempt++ }) { Text("Проверить снова") }
            }
        } else {
            LazyColumn(Modifier.weight(1f), state = list, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (turns.isEmpty()) {
                    item { Text("Выберите задачу и уточните запрос. Ассистент готовит текст; формы и публикации создаются отдельно.") }
                    items(assistantSuggestions) { (title, prompt) ->
                        OutlinedButton(enabled = !busy, onClick = {
                            if (draft.isBlank() || draft == prompt) draft = prompt else replacement = prompt
                        }, modifier = Modifier.fillMaxWidth()) { Text(title) }
                    }
                } else items(turns) { turn ->
                    Surface(shape = MaterialTheme.shapes.large,
                        color = if (turn.role == "user") MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainer) {
                        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(if (turn.role == "user") "Вы" else "SocialNet AI", style = MaterialTheme.typography.labelLarge)
                            SelectionContainer { Text(turn.content) }
                        }
                    }
                }
            }
            if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            OutlinedButton(enabled = !busy, onClick = { healthOpen = true }, modifier = Modifier.fillMaxWidth()) {
                Text("Здоровье и активность")
            }
            OutlinedTextField(value = draft, onValueChange = { draft = it.take(4000) }, enabled = !busy,
                label = { Text("Сообщение ИИ") }, maxLines = 5, modifier = Modifier.fillMaxWidth())
            Button(enabled = !busy && draft.isNotBlank(), onClick = ::send, modifier = Modifier.fillMaxWidth()) {
                Text(if (busy) "Готовим ответ…" else "Отправить ИИ")
            }
        }
    }
}
