package com.socialnet.mobile

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.ZoneId

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun AssistantHealthSheet(
    access: AssistantHealthAccess,
    onClose: () -> Unit,
    onDisconnected: () -> Unit,
    onSend: suspend (String) -> Unit
) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val scope = rememberCoroutineScope()
    var source by remember { mutableStateOf(AssistantHealthSource.SAMSUNG) }
    var period by remember { mutableStateOf(AssistantHealthPeriod.TODAY) }
    var selected by remember { mutableStateOf(setOf(AssistantHealthMetric.STEPS)) }
    var availability by remember { mutableStateOf(access.availability()) }
    var granted by remember { mutableStateOf(emptySet<String>()) }
    var summary by remember { mutableStateOf<AssistantHealthSummary?>(null) }
    var question by remember { mutableStateOf("Кратко объясни сводку моей активности и предложи общие идеи для здоровых привычек.") }
    var confirmation by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf("") }
    var reading by remember { mutableStateOf(false) }
    var sending by remember { mutableStateOf(false) }
    var disconnecting by remember { mutableStateOf(false) }
    var generation by remember { mutableIntStateOf(0) }
    var readJob by remember { mutableStateOf<Job?>(null) }
    val locked = reading || sending || disconnecting

    fun invalidate() {
        generation++
        readJob?.cancel()
        reading = false
        summary = null
        confirmation = null
    }
    fun refreshPermissions() {
        scope.launch {
            availability = access.availability()
            try {
                granted = access.grantedPermissions()
                if (summary?.permissionsStillGranted(granted) == false) invalidate()
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) { invalidate(); granted = emptySet(); error = "Не удалось проверить доступ к Health Connect. Попробуйте снова." }
        }
    }
    val permissions = rememberLauncherForActivityResult(PermissionController.createRequestPermissionResultContract()) {
        invalidate()
        refreshPermissions()
        error = if (selected.none { metric -> metric.permission in it }) "Чтение выбранных показателей не разрешено." else ""
    }
    DisposableEffect(lifecycle, access) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_STOP) invalidate()
            if (event == Lifecycle.Event.ON_RESUME) refreshPermissions()
        }
        lifecycle.addObserver(observer)
        refreshPermissions()
        onDispose { lifecycle.removeObserver(observer); readJob?.cancel() }
    }
    fun openHealthSettings(install: Boolean = false) {
        invalidate()
        try {
            context.startActivity(if (install) Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata"))
                else Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS))
        } catch (_: Exception) { error = "Не удалось открыть Health Connect. Откройте его в настройках телефона." }
    }

    ModalBottomSheet(onDismissRequest = { if (!sending && !disconnecting) onClose() },
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().fillMaxHeight(.93f).imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Здоровье и активность", Modifier.weight(1f), style = MaterialTheme.typography.headlineSmall)
                TextButton(enabled = !sending && !disconnecting, onClick = onClose) { Text("Закрыть") }
            }
            Text("Samsung Health и Google Fit подключаются через Health Connect. Включите синхронизацию в выбранном приложении. Данные с часов сначала должны попасть на телефон.",
                style = MaterialTheme.typography.bodyMedium)
            Text("SocialNet читает только выбранные показатели по вашему запросу. Перед отправкой ИИ вы увидите сводку. Фоновое чтение и запись данных отключены.",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (availability != AssistantHealthAvailability.AVAILABLE) {
                Text(if (availability == AssistantHealthAvailability.UPDATE_REQUIRED) "Установите или обновите Health Connect, затем вернитесь сюда."
                    else "На этом устройстве Health Connect недоступен. Требуется совместимое устройство с Android 9 или новее.")
                if (availability == AssistantHealthAvailability.UPDATE_REQUIRED) Button(onClick = { openHealthSettings(true) }) { Text("Открыть Health Connect в Google Play") }
                OutlinedButton(onClick = ::refreshPermissions) { Text("Проверить подключение") }
            } else {
                Text("Источник", style = MaterialTheme.typography.titleSmall)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    AssistantHealthSource.entries.forEach { option ->
                        FilterChip(selected = source == option, enabled = !locked, onClick = { invalidate(); source = option; error = "" }, label = { Text(option.title) })
                    }
                }
                Text("Период", style = MaterialTheme.typography.titleSmall)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    AssistantHealthPeriod.entries.forEach { option ->
                        FilterChip(selected = period == option, enabled = !locked, onClick = { invalidate(); period = option }, label = { Text(option.title) })
                    }
                }
                Text("Что включить в сводку", style = MaterialTheme.typography.titleSmall)
                AssistantHealthMetric.entries.forEach { metric ->
                    Row(Modifier.fillMaxWidth().toggleable(metric in selected, enabled = !locked, role = Role.Checkbox, onValueChange = { checked ->
                        invalidate(); selected = if (checked) selected + metric else selected - metric
                    }).padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(checked = metric in selected, onCheckedChange = null, enabled = !locked)
                        Column(Modifier.padding(start = 10.dp)) {
                            Text(metric.title)
                            Text(if (metric.permission in granted) "Чтение разрешено" else "Нет разрешения", style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
                if (selected.any { it.permission !in granted }) OutlinedButton(enabled = !locked && selected.isNotEmpty(), onClick = {
                    invalidate(); error = ""
                    try { permissions.launch(selected.map { it.permission }.toSet()) }
                    catch (_: Exception) { error = "Не удалось открыть запрос разрешений. Проверьте Health Connect в настройках телефона." }
                }, modifier = Modifier.fillMaxWidth()) { Text("Разрешить чтение выбранных данных") }
                Button(enabled = !locked && selected.any { it.permission in granted }, onClick = {
                    invalidate(); error = ""; reading = true
                    val request = generation
                    val requestedSource = source
                    val requestedMetrics = selected.toSet()
                    val range = assistantHealthRange(Instant.now(), ZoneId.systemDefault(), period)
                    readJob = scope.launch {
                        try {
                            val result = access.read(requestedSource, range, requestedMetrics)
                            if (request == generation && lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) summary = result
                        } catch (e: CancellationException) { throw e }
                        catch (_: Exception) {
                            if (request == generation) error = "Не удалось получить сводку. Проверьте разрешения и синхронизацию в Health Connect."
                        } finally { if (request == generation) reading = false }
                    }
                }, modifier = Modifier.fillMaxWidth()) { Text(if (reading) "Получаем сводку…" else "Показать сводку") }
                if (reading || sending || disconnecting) LinearProgressIndicator(Modifier.fillMaxWidth())
                summary?.let { current ->
                    Surface(shape = MaterialTheme.shapes.large, color = MaterialTheme.colorScheme.surfaceContainer) {
                        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Предпросмотр · ещё не отправлено", style = MaterialTheme.typography.titleSmall)
                            Text(current.text())
                            if (!current.hasData) Text("Записей нет. Откройте ${current.source.title}, включите обмен данными с Health Connect и дождитесь синхронизации.")
                        }
                    }
                    OutlinedTextField(value = question, enabled = !locked, onValueChange = { question = it; confirmation = null },
                        label = { Text("Вопрос к ИИ") }, maxLines = 5, modifier = Modifier.fillMaxWidth())
                    Button(enabled = !locked && current.hasData && question.isNotBlank(), onClick = {
                        try { confirmation = assistantHealthPrompt(question, current); error = "" }
                        catch (e: IllegalArgumentException) { error = e.message.orEmpty() }
                    }, modifier = Modifier.fillMaxWidth()) { Text("Проверить перед отправкой") }
                }
                TextButton(enabled = !locked, onClick = { openHealthSettings() }) { Text("Разрешения и источники в Health Connect") }
                OutlinedButton(enabled = !locked && granted.any { permission -> AssistantHealthMetric.entries.any { it.permission == permission } }, onClick = {
                    invalidate(); disconnecting = true; error = ""
                    scope.launch {
                        try { access.disconnect(); granted = emptySet(); onDisconnected() }
                        catch (e: CancellationException) { throw e }
                        catch (_: Exception) { error = "Не удалось отозвать доступ. Откройте разрешения Health Connect." }
                        finally { disconnecting = false }
                    }
                }, modifier = Modifier.fillMaxWidth()) { Text("Отключить доступ SocialNet") }
            }
            if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
            Spacer(Modifier.height(20.dp))
        }
    }
    confirmation?.let { prompt ->
        AlertDialog(onDismissRequest = { if (!sending) confirmation = null }, title = { Text("Передать сводку ИИ?") },
            text = {
                Column(Modifier.heightIn(max = 400.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Этот запрос уйдёт на сервер SocialNet и подключённому провайдеру ИИ. Отзыв разрешений не удаляет уже переданные данные. Сводка и ответ не добавляются автоматически в следующие запросы.")
                    Text(prompt)
                }
            }, confirmButton = {
                TextButton(enabled = !sending, onClick = {
                    val reviewed = summary ?: return@TextButton
                    sending = true; error = ""
                    scope.launch {
                        try {
                            val currentGrants = access.grantedPermissions()
                            if (summary != reviewed || confirmation != prompt || !reviewed.permissionsStillGranted(currentGrants) ||
                                !lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) {
                                invalidate(); error = "Сводка устарела или доступ изменился. Получите её заново."
                            } else { onSend(prompt); invalidate(); onClose() }
                        } catch (e: CancellationException) { throw e }
                        catch (_: Exception) { confirmation = null; error = "Не удалось отправить запрос ИИ. Сводка сохранена на экране; повторите отправку вручную." }
                        finally { sending = false }
                    }
                }) { Text(if (sending) "Отправляем…" else "Разрешить и отправить") }
            }, dismissButton = { TextButton(enabled = !sending, onClick = { confirmation = null }) { Text("Отмена") } })
    }
}
