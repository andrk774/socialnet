package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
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
    fun send() {
        val prompt = draft.trim()
        if (busy || ready != true || prompt.isBlank()) return
        busy = true
        error = ""
        val context = assistantContext(turns.toList())
        scope.launch {
            try {
                val history = JSONArray()
                context.forEach { history.put(JSONObject().put("role", it.role).put("content", it.content)) }
                val result = api.request("/ai/generate", JSONObject()
                    .put("kind", "chat").put("prompt", prompt).put("history", history))
                    .optString("text").trim()
                check(result.isNotEmpty()) { "ИИ вернул пустой ответ. Попробуйте ещё раз." }
                turns.add(AssistantTurn("user", prompt))
                turns.add(AssistantTurn("assistant", result))
                // Keep a bounded in-memory display without persisting sensitive prompts.
                while (turns.size > 80) { turns.removeAt(0); turns.removeAt(0) }
                draft = ""
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = mobileOperationError(e) }
            finally { busy = false }
        }
    }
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
        Text("ИИ получает ваш запрос и последние сообщения этого диалога. История хранится, пока открыт экран. Личная переписка не передаётся.",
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
            OutlinedTextField(value = draft, onValueChange = { draft = it.take(4000) }, enabled = !busy,
                label = { Text("Сообщение ИИ") }, maxLines = 5, modifier = Modifier.fillMaxWidth())
            Button(enabled = !busy && draft.isNotBlank(), onClick = ::send, modifier = Modifier.fillMaxWidth()) {
                Text(if (busy) "Готовим ответ…" else "Отправить ИИ")
            }
        }
    }
}
