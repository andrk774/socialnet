package com.socialnet.mobile

import androidx.lifecycle.repeatOnLifecycle
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.*
import org.json.JSONObject
import org.json.JSONArray
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NativeNotifications(api: SocialnetApi, onConversation: (Long, JSONObject?) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var menuID by remember { mutableStateOf<Long?>(null) }
    var notice by remember { mutableStateOf("") }
    var rows by remember { mutableStateOf(emptyList<JSONObject>()) }
    var cursor by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var refreshing by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var category by remember { mutableIntStateOf(0) }
    var settings by remember { mutableStateOf(false) }
    var generation by remember { mutableIntStateOf(0) }

    suspend fun load(reset: Boolean) {
        val page = api.request("/notifications?limit=50" + if (!reset && cursor != null) "&before=" + cursor else "", allowOffline = false)
        rows = ((if (reset) emptyList() else rows) + page.objectItems()).distinctBy { it.getLong("id") }
        cursor = page.pageCursor()
    }
    fun action(refresh: Boolean = false, block: suspend () -> Unit) {
        if (busy) return
        busy = true
        refreshing = refresh
        generation++
        scope.launch {
            try { error = ""; block() }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = mobileOperationError(e) }
            finally { busy = false; refreshing = false }
        }
    }
    val lifecycle = androidx.lifecycle.compose.LocalLifecycleOwner.current
    LaunchedEffect(lifecycle, api) {
        lifecycle.lifecycle.repeatOnLifecycle(androidx.lifecycle.Lifecycle.State.STARTED) {
            action(refresh = true) { load(true) }
            while (true) {
                delay(10000)
                if (!busy) {
                    val version = generation
                    try {
                        val fresh = api.request("/notifications?limit=50", allowOffline = false).objectItems()
                        if (version == generation) {
                            val ids = fresh.map { it.getLong("id") }.toSet()
                            rows = (fresh + rows.filter { it.getLong("id") !in ids }).sortedByDescending { it.getLong("id") }
                        }
                    } catch (e: CancellationException) { throw e }
                    catch (_: Exception) { /* Manual refresh exposes errors without interrupting reading. */ }
                }
            }
        }
    }
    if (settings) {
        androidx.activity.compose.BackHandler { settings = false }
        NotificationPreferences(api) { settings = false }
        return
    }
    LaunchedEffect(rows, busy, error) {
        if (!busy && error.isBlank()) UpdatesWidget().update(context, rows.count { !it.optBoolean("read") })
    }
    val shown = rows.filter {
        when (category) {
            1 -> it.optString("type") in listOf("like", "comment", "reply", "mention")
            2 -> it.optString("type") in listOf("follow", "friend_request", "friend_accept", "friend_accepted")
            3 -> !it.optBoolean("read")
            else -> true
        }
    }
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.surface)) {
        NotificationDeliveryStatus { settings = true }
        Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp)) {
            RefreshAction(refreshing = refreshing, enabled = !busy) { action(refresh = true) { load(true) } }
            Spacer(Modifier.weight(1f))
            IconButton(onClick = { action {
                api.request("/notifications/read", JSONObject())
                rows = rows.map { JSONObject(it.toString()).put("read", true) }
                notice = "Все уведомления прочитаны"
            } }, enabled = !busy && rows.any { !it.optBoolean("read") }) { Icon(Icons.Default.DoneAll, "Прочитать все") }
            IconButton(onClick = { settings = true }) { Icon(Icons.Default.Settings, "Настройки уведомлений") }
        }
        Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 4.dp)) {
            listOf("Все", "Обратная связь", "Друзья", "Непрочитанные").forEachIndexed { index, label ->
                TextButton(onClick = { category = index }) {
                    Text(label, style = MaterialTheme.typography.titleMedium,
                        fontWeight = if (category == index) FontWeight.Bold else FontWeight.Medium,
                        color = if (category == index) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
        androidx.compose.animation.AnimatedVisibility(visible = notice.isNotBlank()) { Text(notice, Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary) }
        if (busy && !refreshing) LinearProgressIndicator(Modifier.fillMaxWidth())
        if (error.isNotBlank()) Row(Modifier.padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(error, Modifier.weight(1f), color = MaterialTheme.colorScheme.error)
            TextButton(onClick = { action(refresh = true) { load(true) } }, enabled = !busy) { Text("Повторить") }
        }
        SocialRefreshBox(refreshing = refreshing, onRefresh = { action(refresh = true) { load(true) } }, modifier = Modifier.weight(1f)) {
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
            if (shown.isEmpty() && !busy && error.isBlank()) item {
                Column(Modifier.fillMaxWidth().padding(32.dp), horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Icon(Icons.Default.NotificationsNone, null, Modifier.size(48.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text("Уведомлений пока нет", style = MaterialTheme.typography.titleMedium)
                }
            }
            listOf(false, true).forEach { read ->
                val group = shown.filter { it.optBoolean("read") == read }
                if (group.isNotEmpty()) {
                    item(key = "section-" + read) {
                        Text(if (read) "Просмотренные" else "Новые", Modifier.padding(16.dp, 16.dp, 16.dp, 8.dp),
                            style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    items(group, key = { it.getLong("id") }) { n ->
                        val actor = n.optJSONObject("actor")
                        val name = actor?.let { (it.optString("first_name") + " " + it.optString("last_name")).trim() }.orEmpty()
                        val label = notificationLabel(n.optString("type"))
                        Row(Modifier.fillMaxWidth().clickable {
                            if (n.optLong("ticket_id") > 0) openSection(context,
                                (if(n.optBoolean("ticket_staff")) "admin?tab=tickets&ticket=" else "support?ticket=")+n.getLong("ticket_id"))
                            else if (n.optLong("conversation_id") > 0) onConversation(n.getLong("conversation_id"), actor)
                            else openSection(context, when {
                                !n.isNull("post_id") -> "p/" + n.getLong("post_id")
                                n.optLong("event_id")>0 -> "events/"+n.getLong("event_id")
                                n.optLong("ride_id")>0 -> "rides#ride-"+n.getLong("ride_id")
                                n.optString("type")=="video_ready" -> "videos"
                                actor != null -> "u/" + actor.optString("username")
                                else -> "notifications"
                            })
                        }.padding(start = 16.dp, top = 12.dp, end = 8.dp, bottom = 12.dp),
                            horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            SocialAvatar(api, actor?.optString("avatar_url").orEmpty(), name.ifBlank { "SocialNet" }, 44.dp)
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Text(name.ifBlank { label }, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                                if (name.isNotBlank()) Text(label, style = MaterialTheme.typography.bodyMedium)
                                if (n.optString("body").isNotBlank()) Text(n.optString("body"),
                                    style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Column(horizontalAlignment = Alignment.End) {
                                Text(notificationAge(n.optString("created_at")), style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                                IconButton(onClick = { menuID = n.getLong("id") }, enabled = !busy, modifier = Modifier.size(40.dp)) {
                                    Icon(Icons.Default.MoreHoriz, "Действия с уведомлением", Modifier.size(22.dp),
                                        tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                    }
                }
            }
            if (cursor != null) item { TextButton(onClick = { action { load(false) } }, enabled = !busy,
                modifier = Modifier.fillMaxWidth()) { Text("Ещё") } }
        }
        }
    }
    rows.firstOrNull { it.getLong("id") == menuID }?.let { n ->
        ModalBottomSheet(onDismissRequest = { menuID = null }, containerColor = MaterialTheme.colorScheme.surface,
            shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)) {
            Text("Уведомление", Modifier.padding(20.dp, 4.dp, 20.dp, 12.dp),
                style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
            ListItem(headlineContent = { Text("Настроить") }, leadingContent = { Icon(Icons.Default.Settings, null) },
                modifier = Modifier.clickable { menuID = null; settings = true })
            ListItem(headlineContent = { Text("Не уведомлять") }, leadingContent = { Icon(Icons.Default.NotificationsOff, null) },
                modifier = Modifier.clickable { menuID = null; action {
                    api.request("/notifications/" + n.getLong("id") + "/mute", JSONObject())
                    notice = "Уведомления этого типа отключены. Вернуть их можно в настройках."
                } })
            ListItem(headlineContent = { Text("Убрать из списка", color = MaterialTheme.colorScheme.error) },
                leadingContent = { Icon(Icons.Default.DeleteOutline, null, tint = MaterialTheme.colorScheme.error) },
                modifier = Modifier.clickable { menuID = null; action {
                    api.update("/notifications/" + n.getLong("id"), JSONObject(), "DELETE")
                    rows = rows.filter { it.getLong("id") != n.getLong("id") }
                    notice = "Уведомление убрано из списка"
                } })
            if (!n.optBoolean("read")) ListItem(headlineContent = { Text("Отметить прочитанным") },
                leadingContent = { Icon(Icons.Default.DoneAll, null) },
                modifier = Modifier.clickable { menuID = null; action {
                    api.request("/notifications/read", JSONObject().put("ids", JSONArray(listOf(n.getLong("id")))))
                    rows = rows.map { if (it.getLong("id") == n.getLong("id")) JSONObject(it.toString()).put("read", true) else it }
                } })
            Spacer(Modifier.height(24.dp))
        }
    }
}

private fun notificationLabel(type: String) = when (type) {
    "admin_service" -> "Служебное уведомление"
    "admin_team" -> "Личное от команды SocialNet"
    "like" -> "Нравится ваша запись"
    "comment" -> "Новый комментарий"
    "reply" -> "Ответ на комментарий"
    "mention" -> "Вас упомянули"
    "follow" -> "Новый подписчик"
    "friend_request" -> "Заявка в друзья"
    "friend_accept", "friend_accepted" -> "Заявка принята"
    else -> "Новое уведомление"
}

internal fun notificationAge(value: String, now: Instant = Instant.now()): String = runCatching {
    val date = Instant.parse(value)
    val seconds = Duration.between(date, now).seconds.coerceAtLeast(0)
    when {
        seconds < 60 -> "сейчас"
        seconds < 3600 -> (seconds / 60).toString() + " мин"
        seconds < 86400 -> (seconds / 3600).toString() + " ч"
        seconds < 604800 -> (seconds / 86400).toString() + " д"
        else -> DateTimeFormatter.ofPattern("d MMM", Locale.forLanguageTag("ru")).withZone(ZoneId.systemDefault()).format(date)
    }
}.getOrDefault("")
