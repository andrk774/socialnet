package com.socialnet.mobile

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import org.json.JSONObject

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun DiscoveryFrame(title: String, back: () -> Unit, refresh: () -> Unit, busy: Boolean, content: @Composable ColumnScope.() -> Unit) {
    Scaffold(topBar = {
        TopAppBar(title = { Text(title) }, navigationIcon = {
            IconButton(back) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Назад") }
        }, actions = { TextButton(refresh, enabled = !busy) { Text("Обновить") } })
    }) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            content()
        }
    }
}

@Composable
internal fun DiscoveryChips(values: List<Pair<String, String>>, current: String, enabled: Boolean = true, choose: (String) -> Unit) {
    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        values.forEach { (id, label) ->
            FilterChip(id == current, { choose(id) }, enabled = enabled, label = { Text(label) })
        }
    }
}

@Composable
internal fun DiscoveryField(label: String, value: String, max: Int, numeric: Boolean = false,
                            enabled: Boolean = true, change: (String) -> Unit) {
    SocialTextField(value, { if (it.postLength() <= max) change(it) }, Modifier.fillMaxWidth(),
        enabled = enabled, label = { Text(label) }, singleLine = max < 800,
        minLines = if (max >= 800) 3 else 1, maxLines = if (max >= 800) 8 else 1,
        keyboardOptions = KeyboardOptions(keyboardType = if (numeric) KeyboardType.Number else KeyboardType.Text))
}

@Composable
internal fun DiscoveryToggle(label: String, checked: Boolean, enabled: Boolean = true, set: (Boolean) -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f))
        Switch(checked, set, enabled = enabled)
    }
}

@Composable
internal fun DiscoveryDialog(title: String, action: String, enabled: Boolean, close: () -> Unit,
                             submit: suspend () -> Unit, content: @Composable ColumnScope.(Boolean) -> Unit) {
    val scope = rememberCoroutineScope()
    var sending by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    AlertDialog(onDismissRequest = { if (!sending) close() }, title = { Text(title) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                content(sending)
                if (sending) LinearProgressIndicator(Modifier.fillMaxWidth())
                if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
            }
        },
        confirmButton = {
            Button({
                if (!sending && enabled) {
                    sending = true
                    error = ""
                    scope.launch {
                        try { submit() }
                        catch (e: CancellationException) { throw e }
                        catch (e: Exception) { error = discoveryFailure(e) }
                        finally { sending = false }
                    }
                }
            }, enabled = enabled && !sending) { Text(action) }
        },
        dismissButton = { TextButton(close, enabled = !sending) { Text("Отмена") } })
}

internal fun discoveryFailure(e: Exception) = when {
    e is ApiFailure && e.status == 409 -> "Данные изменились или действие сейчас недоступно. Обновите список."
    e is ApiFailure && e.status == 402 -> "Недостаточно монет."
    e is ApiFailure && e.status == 403 -> "Проверьте доступ и подтверждение почты."
    e is ApiFailure && e.status == 422 -> "Проверьте поля и допустимые значения."
    else -> mobileOperationError(e)
}

internal class DiscoveryActions(private val scope: CoroutineScope) {
    var busy by mutableStateOf(false)
        private set
    var error by mutableStateOf("")
    var revision by mutableIntStateOf(0)
        private set

    fun reload() { error = ""; revision++ }
    fun run(block: suspend () -> Unit) {
        if (busy) return
        busy = true
        error = ""
        scope.launch {
            try { block(); reload() }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = discoveryFailure(e) }
            finally { busy = false }
        }
    }
}

@Composable
internal fun rememberDiscoveryActions(api: SocialnetApi): DiscoveryActions {
    val scope = rememberCoroutineScope()
    return remember(api, scope) { DiscoveryActions(scope) }
}

internal suspend fun SocialnetApi.fresh(path: String): JSONObject = request(path, allowOffline = false)
