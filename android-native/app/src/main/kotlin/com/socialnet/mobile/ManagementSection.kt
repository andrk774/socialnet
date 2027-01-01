package com.socialnet.mobile

import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

internal fun JSONObject.field(key: String) = if (isNull(key)) "" else optString(key)
internal fun JSONObject.strings(key: String): List<String> = optJSONArray(key)?.let { a ->
    (0 until a.length()).mapNotNull { a.opt(it) as? String }
}.orEmpty()
internal fun deskBody(vararg fields: Pair<String, Any>) = JSONObject().apply {
    fields.forEach { (key, value) -> put(key, value) }
}

internal enum class DeskTab(val route: String, val title: String, val permission: String) {
    Stats("stats", "Сводка", "analytics.read"),
    Users("users", "Люди", "users.read"),
    Reports("reports", "Жалобы", "reports.read"),
    Appeals("appeals", "Апелляции", "reports.resolve"),
    Tickets("tickets", "Поддержка", "support.read"),
    Translation("localization", "Переводы", "localization.edit"),
    Notices("notices", "Предупреждения", "notices.manage"),
    Verify("verification", "Верификация", "verification.manage"),
    Ads("ads", "Реклама", "ads.read"),
    Audience("audience", "Аудитория", "analytics.read"),
    Media("video-analytics", "Видео", "analytics.read"),
    Alerts("alerts", "Сигналы", "security.read"),
    Events("security", "Безопасность", "security.read"),
    Vulnerabilities("vulnerabilities", "Уязвимости", "security.read"),
    Audit("audit", "Журнал", "audit.read"),
    Roles("roles", "Полномочия", "access.manage"),
    Errors("errors", "Ошибки", "system.read"),
    Releases("android-releases", "Версии APK", "releases.manage"),
    Live("live", "Эфиры", "system.read"),
    Audio("audio-analytics", "Аудио", "analytics.read"),
    System("system", "Система", "system.read"),
    Recommendations("recommendations", "Рекомендации", "system.read"),
    Counters("view-counts", "Просмотры", "system.manage"),
    Monetization("monetization", "Монетизация", "finance.manage"),
    Checkout("yookassa", "ЮKassa", "finance.manage"),
    Maps("maps", "Карты", "system.read"),
    Finance("finance", "Финансы", "finance.manage"),
    OwnAds("campaigns", "Мои кампании", "")
}

internal data class DeskPrincipal(val id: Long, val permissions: Set<String>, val role: String = "user") {
    fun can(permission: String) = id > 0 && (permission.isEmpty() || permission in permissions)
    fun tabs(ads: Boolean): List<DeskTab> = DeskTab.entries.filter {
        (can(it.permission) || (it == DeskTab.Translation && can("localization.publish"))) && (it == DeskTab.OwnAds) == ads &&
            (it != DeskTab.Appeals || can("reports.read")) && (it != DeskTab.Checkout || can("system.manage"))
    }
}

private suspend fun SocialnetApi.currentPrincipal(): DeskPrincipal {
    val me = request("/users/me", allowOffline = false)
    return DeskPrincipal(me.getLong("id"), me.strings("permissions").toSet(), me.field("role"))
}

internal class Desk(val api: SocialnetApi, val actor: DeskPrincipal) {
    data class Action(val message: String, val permission: String, val path: String, val payload: JSONObject, val method: String,
        val onSuccess: (JSONObject) -> Unit)
    var batchId by mutableStateOf("")
    var pending by mutableStateOf<Action?>(null)
    var busy by mutableStateOf(false)
    var revision by mutableIntStateOf(0)
    var result by mutableStateOf("")
    var error by mutableStateOf("")
    fun can(permission: String) = actor.can(permission)

    fun ask(message: String, permission: String, path: String, payload: JSONObject = JSONObject(), method: String = "POST",
            onSuccess: (JSONObject) -> Unit = {}) {
        if (!busy && pending == null && can(permission)) pending = Action(message, permission, path, payload, method, onSuccess)
    }
    suspend fun commit(action: Action, onChanged: () -> Unit) {
        if (pending !== action || busy) return
        busy = true
        try {
            result = ""
            error = ""
            if (api.currentPrincipal() != actor || !can(action.permission)) {
                onChanged()
                return
            }
            val response = api.ownerWrite(actor.id, action.path, action.payload, action.method)
            if (action.path == "/admin/notifications") batchId = action.payload.field("request_id")
            revision++
            result = "Действие выполнено"
            action.onSuccess(response)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (e is ApiFailure && e.status in setOf(401, 403)) onChanged()
            else error = e.message ?: "Не удалось выполнить действие. Проверьте результат перед повтором."
        } finally {
            busy = false
            pending = null
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ManagementSection(api: SocialnetApi, section: String, onBack: () -> Unit) = key(api, section) {
    val ads = section == "ads"
    val uri = remember { Uri.parse("/$section") }
    val route = uri.getQueryParameter("tab") ?: uri.lastPathSegment
    val userId = uri.getQueryParameter("user")?.toLongOrNull()?.takeIf { it > 0 }
    val ticketId = uri.getQueryParameter("ticket")?.toLongOrNull()?.takeIf { it > 0 }
    var site by remember { mutableStateOf(section) }
    DeskShell(api, if (ads) "Реклама" else "Управление", site, onBack) panel@ { desk, refresh ->
        val tabs = desk.actor.tabs(ads)
        if (tabs.isEmpty()) {
            Text(if (desk.actor.permissions.isEmpty()) "У вашей учётной записи нет доступа к этому разделу."
                else "Доступные вам инструменты открываются кнопкой «На сайте».")
            return@panel
        }
        var tab by remember { mutableStateOf(tabs.find { it.route == route } ?: tabs.first()) }
        if (tabs.size > 1) DeskChoices(tabs.associateWith { it.title }, tab) {
            tab = it
            site = "admin?tab=" + it.route
            desk.result = ""
            desk.error = ""
        }
        if (!ads && site == section && route != "admin" && tabs.none { it.route == route }) {
            Text("Для исходной ссылки выберите «На сайте». Ниже доступны ваши инструменты.", style = MaterialTheme.typography.bodySmall)
        }
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(desk.result.ifBlank { tab.title }, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
            TextButton({ desk.result = ""; desk.revision++; refresh() }, enabled = !desk.busy) { Text("Обновить") }
        }
        if (desk.error.isNotBlank()) Text(desk.error, color = MaterialTheme.colorScheme.error)
        key(tab) {
            when (tab) {
                DeskTab.OwnAds, DeskTab.Ads -> Campaigns(desk, !ads)
                DeskTab.Users -> StaffUsers(desk, userId)
                DeskTab.Roles -> StaffAccess(desk, userId)
                DeskTab.Reports, DeskTab.Appeals, DeskTab.Verify -> Moderation(desk, tab)
                DeskTab.Translation -> StaffTranslations(desk)
                DeskTab.Notices -> StaffNotices(desk)
                DeskTab.Tickets -> StaffTickets(desk, ticketId)
                DeskTab.Counters -> StaffCounters(desk)
                DeskTab.Monetization -> MonetizationPanel(desk)
                DeskTab.Checkout -> CheckoutStatus(desk)
                else -> DeskInsights(desk, tab)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun DeskShell(api: SocialnetApi, title: String, site: String, onBack: () -> Unit,
                       content: @Composable (Desk, () -> Unit) -> Unit) {
    val context = LocalContext.current
    var session by remember { mutableIntStateOf(0) }
    val owner = LocalLifecycleOwner.current
    Scaffold(topBar = {
        TopAppBar(title = { Text(title) }, navigationIcon = {
            IconButton(onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Назад") }
        }, actions = {
            TextButton({ openSiteSection(context, site) }) { Text("На сайте") }
        })
    }) { insets ->
        Column(Modifier.padding(insets).consumeWindowInsets(insets).fillMaxSize().padding(horizontal = 16.dp).imePadding()) {
            key(session) {
                var principal by remember { mutableStateOf<DeskPrincipal?>(null) }
                var error by remember { mutableStateOf("") }
                var check by remember { mutableIntStateOf(0) }
                DisposableEffect(owner) {
                    val observer = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_RESUME) check++ }
                    owner.lifecycle.addObserver(observer)
                    onDispose { owner.lifecycle.removeObserver(observer) }
                }
                LaunchedEffect(check) {
                    try {
                        principal = api.currentPrincipal()
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        principal = null
                        error = e.message ?: "Не удалось проверить права"
                    }
                }
                val actor = principal
                if (actor == null) {
                    if (error.isBlank()) LinearProgressIndicator(Modifier.fillMaxWidth())
                    else DeskRetry(error) { session++ }
                } else key(actor) {
                    val desk = remember { Desk(api, actor) }
                    val scope = rememberCoroutineScope()
                    content(desk) { check++ }
                    desk.pending?.let { action ->
                        AlertDialog(onDismissRequest = { if (!desk.busy) desk.pending = null },
                            title = { Text("Подтверждение") },
                            text = { Text(action.message, Modifier.verticalScroll(rememberScrollState())) },
                            confirmButton = {
                                if (desk.busy) CircularProgressIndicator()
                                else Button({ scope.launch { desk.commit(action) { session++ } } }) { Text("Подтвердить") }
                            }, dismissButton = {
                                TextButton({ desk.pending = null }, enabled = !desk.busy) { Text("Отмена") }
                            })
                    }
                }
            }
        }
    }
}

@Composable
private fun DeskRetry(error: String, retry: () -> Unit) {
    Text(error, color = MaterialTheme.colorScheme.error)
    TextButton(retry) { Text("Повторить") }
}

@Composable
internal fun DeskLoad(desk: Desk, path: String, pollMs: Long = 0, content: @Composable (JSONObject) -> Unit) = key(path, desk.revision) {
    var result by remember { mutableStateOf<JSONObject?>(null) }
    var retry by remember { mutableIntStateOf(0) }
    var error by remember { mutableStateOf("") }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(retry, pollMs, lifecycle) {
        error = ""
        try {
            result = desk.api.request(path, allowOffline = false)
            while (pollMs > 0) {
                kotlinx.coroutines.delay(pollMs)
                if (!desk.busy && desk.pending == null && lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
                    result = desk.api.request(path, allowOffline = false)
                }
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            result = null
            error = e.message ?: "Данные недоступны"
        }
    }
    val data = result
    if (data != null) content(data)
    else if (error.isEmpty()) LinearProgressIndicator(Modifier.fillMaxWidth())
    else DeskRetry(error) { retry++ }
}

@Composable
internal fun DeskPage(desk: Desk, path: String, render: @Composable ColumnScope.(JSONObject) -> Unit) = key(path) {
    var pages by remember { mutableStateOf(emptyList<String>()) }
    val cursor = pages.lastOrNull()
    val url = if (cursor == null) path else path + (if ('?' in path) "&" else "?") + "before=" + Uri.encode(cursor)
    DeskLoad(desk, url) { data ->
        val records = data.objectItems()
        val next = data.field("next_cursor")
        LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(bottom = 28.dp)) {
            if (records.isEmpty()) item { Text("Записей нет") }
            items(records) { row -> DeskCard { render(row) } }
            item {
                Row {
                    if (pages.isNotEmpty()) TextButton({ pages = pages.dropLast(1) }) { Text("Предыдущие") }
                    if (next.isNotBlank() && next != "0" && next !in pages) TextButton({ pages = pages + next }) { Text("Следующие") }
                }
            }
        }
    }
}

@Composable
internal fun DeskCard(content: @Composable ColumnScope.() -> Unit) {
    OutlinedCard(Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp), content = content)
    }
}

@Composable
internal fun <T> DeskChoices(options: Map<T, String>, active: T, select: (T) -> Unit) {
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        options.forEach { (value, label) -> FilterChip(active == value, { select(value) }, { Text(label) }) }
    }
}

@Composable
internal fun DeskInput(label: String, text: String, limit: Int, lines: Int = 1, change: (String) -> Unit) {
    OutlinedTextField(text, { if (it.length <= limit) change(it) }, Modifier.fillMaxWidth(),
        label = { Text(label) }, singleLine = lines == 1, maxLines = lines)
}

@Composable
internal fun DeskToggle(label: String, state: Boolean, set: (Boolean) -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f))
        Switch(state, set)
    }
}

@Composable
internal fun DeskColumn(content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp), content = content)
}

@Composable
internal fun DeskFields(row: JSONObject, vararg fields: Pair<String, String>) {
    fields.forEach { (key, label) ->
        if (!row.isNull(key) && row.opt(key) !is JSONObject && row.opt(key) !is JSONArray) {
            val value = when (row.opt(key)) {
                true -> "да"
                false -> "нет"
                else -> if (key.endsWith("_at") || key.endsWith("_seen")) feedDate(row.field(key)) else row.field(key)
            }
            if (value.isNotBlank()) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(label, Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(value, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}
