package com.socialnet.mobile

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.LocationManager
import android.os.CancellationSignal
import android.os.SystemClock
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.*
import org.json.JSONObject
import kotlin.coroutines.resume
import kotlin.math.round

internal fun approximateNearby(lat: Double, lon: Double): Pair<Double, Double>? {
    if (lat !in -90.0..90.0 || lon !in -180.0..180.0) return null
    return round(lat * 100) / 100 to round(lon * 100) / 100
}

internal data class NearbyPerson(val contact: ChatContact, val distance: String)
internal data class NearbySnapshot(val visible: Boolean, val people: List<NearbyPerson>)

internal fun nearbySnapshot(data: JSONObject): NearbySnapshot {
    if (!data.getBoolean("visible")) return NearbySnapshot(false, emptyList())
    return NearbySnapshot(true, data.objectItems("people").map {
        NearbyPerson(it.toContact(), it.optString("distance"))
    }.filter { it.contact.id > 0 }.distinctBy { it.contact.id })
}

private const val LOCATION = Manifest.permission.ACCESS_COARSE_LOCATION

// One foreground fix after a positive UI action. No location history or periodic GPS jobs.
internal suspend fun approximateFix(context: Context): Pair<Double, Double>? {
    if (context.checkSelfPermission(LOCATION) != PackageManager.PERMISSION_GRANTED) return null
    val manager = context.getSystemService(LocationManager::class.java) ?: return null
    val provider = listOf(LocationManager.NETWORK_PROVIDER, "fused")
        .firstOrNull { it in manager.allProviders && manager.isProviderEnabled(it) } ?: return null
    val fix = withTimeoutOrNull(15_000L) {
        suspendCancellableCoroutine<android.location.Location?> { continuation ->
            val signal = CancellationSignal()
            continuation.invokeOnCancellation { signal.cancel() }
            LocationManagerCompat.getCurrentLocation(manager, provider, signal, ContextCompat.getMainExecutor(context)) {
                if (continuation.isActive) continuation.resume(it)
            }
        }
    } ?: return null
    if ((SystemClock.elapsedRealtimeNanos() - fix.elapsedRealtimeNanos) !in 0L..60_000_000_000L) return null
    return approximateNearby(fix.latitude, fix.longitude)
}

private enum class Presence { REFRESH, ENABLE, DELETE }

@Composable
internal fun NativeNearby(api: SocialnetApi, onMesh: (() -> Unit)?, onConversation: ((Long) -> Unit)?) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val scope = rememberCoroutineScope()
    val sync = remember(context) { MobileSync.get(context) }
    var state by remember { mutableStateOf<NearbySnapshot?>(null) }
    var pending by remember { mutableStateOf<Presence?>(null) }
    var error by remember { mutableStateOf("") }
    var query by remember { mutableStateOf("") }
    var consent by remember { mutableStateOf(false) }
    var removed by remember { mutableStateOf(false) }
    var awaitingPermission by remember { mutableStateOf(false) }
    var contact by remember { mutableStateOf<ChatContact?>(null) }
    var locating by remember { mutableStateOf<Job?>(null) }
    fun foreground() = lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED) && sync.api === api && api.hasSession()

    suspend fun update(action: Presence) {
        if (pending != null || !foreground()) return
        pending = action
        error = ""
        try {
            val data = when (action) {
                Presence.REFRESH -> api.request("/nearby", allowOffline = false)
                Presence.DELETE -> {
                    state = null
                    contact = null
                    query = ""
                    api.update("/nearby", JSONObject(), "DELETE")
                }
                Presence.ENABLE -> {
                    val point = approximateFix(context)
                    if (point == null) {
                        error = "Не удалось определить примерное место. Проверьте геолокацию и разрешение Android."
                        return
                    }
                    currentCoroutineContext().ensureActive()
                    if (!foreground() || context.checkSelfPermission(LOCATION) != PackageManager.PERMISSION_GRANTED) return
                    api.request("/nearby", JSONObject().put("lat", point.first).put("lon", point.second)
                        .put("consent", true), allowOffline = false)
                }
            }
            if (foreground()) {
                val fresh = nearbySnapshot(data)
                state = fresh
                if (action == Presence.DELETE || fresh.visible) removed = action == Presence.DELETE && !fresh.visible
                if (!fresh.visible) {
                    query = ""
                    contact = null
                }
            }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            state = null
            contact = null
            error = if (action == Presence.DELETE) "Удаление не подтверждено. Вы ещё можете быть видны. Повторите попытку."
                else "Не удалось проверить видимость. Обновите список или отключите видимость."
        } finally {
            pending = null
        }
    }

    fun enable() {
        if (!foreground() || pending != null) return
        locating = scope.launch { update(Presence.ENABLE) }
    }

    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed ->
        if (awaitingPermission) {
            awaitingPermission = false
            if (allowed) enable() else error = "Доступ к геолокации не разрешён. Новые координаты не переданы."
        }
    }

    LaunchedEffect(api, lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            try {
                while (isActive) {
                    update(Presence.REFRESH)
                    delay(60_000)
                }
            } finally {
                locating?.cancel()
                state = null
                removed = false
                query = ""
                contact = null
                consent = false
            }
        }
    }
    val visible = state?.visible
    val people = state?.people.orEmpty().filter {
        (it.contact.name + " @" + it.contact.username).contains(query.trim(), ignoreCase = true)
    }
    val enabled = pending == null && !awaitingPermission
    LazyColumn(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item {
            Surface(shape = MaterialTheme.shapes.large, color = MaterialTheme.colorScheme.secondaryContainer) {
                Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.LocationOn, null)
                        Text(when (visible) {
                            true -> "Вы видны людям рядом"
                            false -> "Вы скрыты"
                            null -> if (pending != null) "Проверяем видимость…" else "Видимость неизвестна"
                        }, style = MaterialTheme.typography.titleMedium)
                    }
                    Text("До 25 км · 15 минут после включения. Людям виден диапазон расстояния без точки на карте.")
                    if (pending != null) LinearProgressIndicator(Modifier.fillMaxWidth())
                    Button({ consent = true }, enabled = enabled, modifier = Modifier.fillMaxWidth()) {
                        Text(if (visible == true) "Обновить место на 15 минут" else "Включить видимость")
                    }
                    // Expiry hides the presence but does not by itself delete the stored point.
                    if (removed && visible == false) Text("Местоположение удалено")
                    else OutlinedButton({
                        scope.launch { update(Presence.DELETE) }
                    }, enabled = enabled, modifier = Modifier.fillMaxWidth()) {
                        Text(if (visible == false) "Удалить сохранённое местоположение" else "Скрыться и удалить местоположение")
                    }
                }
            }
            if (error.isNotBlank()) Text(error, Modifier.padding(8.dp), color = MaterialTheme.colorScheme.error)
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                TextButton({ scope.launch { update(Presence.REFRESH) } }, enabled = enabled) { Text("Обновить список") }
                Spacer(Modifier.weight(1f))
                if (onMesh != null) TextButton(onMesh) { Text("Чат без интернета") }
            }
            if (visible == true) {
                SocialSearch(query, { query = it.take(100) }, "Имя или логин", Modifier.fillMaxWidth())
                if (people.isEmpty()) Text(if (query.isBlank()) "Пока никого рядом нет." else "Никого не нашли.",
                    Modifier.padding(vertical = 14.dp))
            }
        }
        items(people, key = { it.contact.id }) { row ->
            Row(Modifier.fillMaxWidth().clickable { openSection(context, "u/" + android.net.Uri.encode(row.contact.username)) }
                .padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                ContactLabel(api, row.contact, "Примерно ${row.distance}")
                IconButton({
                    if (onConversation == null) openSection(context, "im/u/${row.contact.id}") else contact = row.contact
                }) { Icon(Icons.Outlined.ChatBubbleOutline, "Написать · ${row.contact.name}") }
            }
        }
    }
    if (consent) AlertDialog(onDismissRequest = { consent = false }, title = { Text("Стать видимым на 15 минут?") },
        text = { Text("SocialNet один раз отправит серверу примерные координаты, округлённые до сотых градуса. Другие участники увидят ваше имя и примерное расстояние. Вы останетесь видны после закрытия экрана до истечения срока или ручного отключения.") },
        confirmButton = { TextButton({
            consent = false
            if (context.checkSelfPermission(LOCATION) == PackageManager.PERMISSION_GRANTED) enable()
            else {
                awaitingPermission = true
                permission.launch(LOCATION)
            }
        }, enabled = enabled) { Text("Согласен, включить") } },
        dismissButton = { TextButton({ consent = false }) { Text("Отмена") } })
    contact?.let { person ->
        if (onConversation != null) key(person.id) {
            DirectMessageDialog(api, person, { contact = null }, onConversation)
        }
    }
}

@Composable
internal fun DirectMessageDialog(api: SocialnetApi, person: ChatContact, close: () -> Unit, open: (Long) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var text by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val localId = remember(text) { java.util.UUID.randomUUID().toString() }
    AlertDialog(onDismissRequest = { if (!busy) close() }, title = { Text(person.name) }, text = {
        Column {
            OutlinedTextField(text, { text = it.withinLimit(4000) }, enabled = !busy, label = { Text("Сообщение") }, maxLines = 5)
            if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
        }
    }, confirmButton = {
        TextButton({
            if (!busy) {
                busy = true
                scope.launch {
                    try {
                        check(MobileSync.get(context).api === api && api.hasSession())
                        val answer = api.request("/users/${person.id}/messages", JSONObject()
                            .put("client_id", localId).put("body", text.trim()), allowOffline = false)
                        if (MobileSync.get(context).api === api) {
                            close()
                            open(answer.getLong("conversation_id"))
                        }
                    } catch (e: CancellationException) { throw e }
                    catch (e: Exception) { error = mobileOperationError(e) }
                    finally { busy = false }
                }
            }
        }, enabled = !busy && text.isNotBlank()) { Text("Отправить") }
    }, dismissButton = { TextButton(close, enabled = !busy) { Text("Отмена") } })
}
