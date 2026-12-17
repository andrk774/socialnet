package com.socialnet.mobile

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.util.UUID

internal data class ChatContact(val id: Long, val name: String, val username: String, val avatar: String)

internal fun JSONObject.toContact(): ChatContact {
    val username = optString("username")
    val name = (optString("first_name") + " " + optString("last_name")).trim()
    return ChatContact(getLong("id"), name.ifBlank { "@$username" }, username, optString("avatar_url"))
}

internal fun Chat.toContact() = ChatContact(peerId, title, username, avatar)

internal fun String.withinLimit(max: Int): String =
    if (codePointCount(0, length) <= max) this else substring(0, offsetByCodePoints(0, max))

internal fun toggleMember(current: List<ChatContact>, user: ChatContact, owner: Long, group: Boolean): List<ChatContact> = when {
    user.id <= 0 || user.id == owner -> current
    current.any { it.id == user.id } -> current.filterNot { it.id == user.id }
    !group -> listOf(user)
    current.size >= 100 -> current
    else -> current + user
}

// Keep transient invitations in the signed-in model. Never replay group creation automatically.
internal class NewConversation(val owner: Long) {
    var group by mutableStateOf(true)
    var title by mutableStateOf("")
    var query by mutableStateOf("")
    var members by mutableStateOf(emptyList<ChatContact>())
    var message by mutableStateOf("")
    var error by mutableStateOf("")
    private var sent: Triple<Long, String, String>? = null

    fun existing(chats: List<Chat>) = if (group) null else members.singleOrNull()?.let { user ->
        chats.firstOrNull { it.kind == "direct" && it.peerId == user.id }
    }

    fun valid(chats: List<Chat>) = members.size in 1..100 &&
        if (group) title.isNotBlank() else members.size == 1 && (existing(chats) != null || message.isNotBlank())

    suspend fun submit(api: SocialnetApi, chats: List<Chat>): Chat {
        require(valid(chats) && members.none { it.id == owner || it.id <= 0 })
        if (group) {
            val body = JSONObject().put("title", title.trim()).put("member_ids", JSONArray(members.map { it.id }))
            val result = api.request("/chats", body, allowOffline = false)
            return Chat(result.getLong("id"), result.getString("title"), "", 0, kind = "group")
        }
        existing(chats)?.let { return it }
        val peer = members.single()
        val text = message.trim()
        val id = sent?.takeIf { it.first == peer.id && it.second == text }?.third ?: UUID.randomUUID().toString()
        sent = Triple(peer.id, text, id)
        val response = api.request("/users/${peer.id}/messages", JSONObject().put("body", text).put("client_id", id), allowOffline = false)
        return Chat(response.getLong("conversation_id"), peer.name, text, 0, peer.avatar, peer.username, peerId = peer.id)
    }
}

@Composable
internal fun ColumnScope.ContactResults(
    vm: MobileModel,
    query: String,
    friendsFirst: Boolean = false,
    row: @Composable (ChatContact) -> Unit,
) {
    val term = query.trim().removePrefix("@")
    val owner = vm.recordingOwner
    var rows by remember(term) { mutableStateOf(emptyList<ChatContact>()) }
    var cursor by remember(term) { mutableStateOf<String?>(null) }
    var after by remember(term) { mutableStateOf<String?>(null) }
    var retry by remember { mutableIntStateOf(0) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    LaunchedEffect(owner, term, after, retry) {
        error = ""
        loading = true
        try {
            if (term.length == 1) return@LaunchedEffect
            if (term.isNotEmpty()) delay(320)
            val path = if (term.isEmpty()) "/users/$owner/friends?limit=50" + (after?.let { "&after=$it" } ?: "")
                else "/search?type=users&limit=50&q=" + URLEncoder.encode(term, "UTF-8")
            val page = vm.api.request(path, allowOffline = false)
            rows = (rows + page.objectItems().map { it.toContact() }).distinctBy { it.id }
            cursor = page.pageCursor()?.takeIf { term.isEmpty() && it != after && it.toLongOrNull() != null }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = mobileOperationError(e)
        } finally {
            loading = false
        }
    }
    val recent = vm.chats.filter { it.kind == "direct" && it.peerId > 0 }.map { it.toContact() }
    val people = (if (friendsFirst && term.isBlank()) rows else recent.filter { (it.name + " " + it.username).contains(term, true) } + rows)
        .filter { it.id > 0 && it.id != owner }.distinctBy { it.id }
    LazyColumn(Modifier.weight(1f).fillMaxWidth()) {
        item {
            Text(when {
                term.isBlank() && friendsFirst -> "Друзья"
                term.isBlank() -> "Недавние контакты и друзья"
                term.length == 1 -> "Введите ещё один символ для поиска"
                else -> "Результаты поиска"
            }, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (loading) LinearProgressIndicator(Modifier.fillMaxWidth())
            if (error.isNotBlank()) {
                Text(error, color = MaterialTheme.colorScheme.error)
                TextButton(onClick = { retry++ }) { Text("Повторить") }
            } else if (!loading && people.isEmpty() && term.length != 1) {
                Text(if (term.isBlank()) "Найдите человека по имени или логину" else "Никого не нашли")
            }
        }
        items(people, key = { it.id }) { row(it) }
        if (cursor != null && !loading) item {
            TextButton(onClick = { after = cursor }) { Text("Ещё друзья") }
        }
    }
}

@Composable
internal fun RowScope.ContactLabel(api: SocialnetApi, person: ChatContact, detail: String = "@${person.username}") {
    SocialAvatar(api, person.avatar, person.name)
    Column(Modifier.weight(1f).padding(horizontal = 10.dp)) {
        Text(person.name, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.titleMedium)
        Text(detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
internal fun CreateChatDialog(vm: MobileModel, form: NewConversation) {
    val enabled = !vm.busy
    val close = { if (!vm.busy) vm.newConversation = null }
    Dialog(onDismissRequest = close, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(Modifier.fillMaxSize()) {
            Column(Modifier.safeDrawingPadding().imePadding().padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Новая беседа", Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
                    IconButton(onClick = close, enabled = enabled) { Icon(Icons.Outlined.Close, "Закрыть") }
                }
                SocialTabs(listOf("Группа", "Личный чат"), if (form.group) 0 else 1) { tab ->
                    if (enabled && form.group != (tab == 0)) {
                        form.group = tab == 0
                        form.error = ""
                        form.members = emptyList()
                    }
                }
                if (form.group) SocialTextField(form.title, { form.title = it.withinLimit(100) }, Modifier.fillMaxWidth(),
                    label = { Text("Название группы") }, singleLine = true, enabled = enabled)
                if (form.members.isNotEmpty()) LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(form.members, key = { it.id }) { member ->
                        InputChip(selected = true, enabled = enabled, onClick = { form.members -= member; form.error = "" },
                            label = { Text(member.name, maxLines = 1) },
                            trailingIcon = { Icon(Icons.Outlined.Close, "Убрать ${member.name}", Modifier.size(16.dp)) })
                    }
                }
                if (!form.group && form.members.isNotEmpty() && form.existing(vm.chats) == null) {
                    SocialTextField(form.message, { form.message = it.withinLimit(4000) }, Modifier.fillMaxWidth(),
                        label = { Text("Первое сообщение") }, maxLines = 3, enabled = enabled)
                }
                SocialSearch(form.query, { form.query = it.take(64) }, "Имя или логин", Modifier.fillMaxWidth())
                ContactResults(vm, form.query) { person ->
                    val selected = form.members.any { it.id == person.id }
                    Row(Modifier.fillMaxWidth().clickable(enabled = enabled && (selected || form.members.size < 100)) {
                        form.members = toggleMember(form.members, person, form.owner, form.group)
                        form.error = ""
                    }.padding(vertical = 9.dp), verticalAlignment = Alignment.CenterVertically) {
                        ContactLabel(vm.api, person)
                        if (form.group) Checkbox(selected, null) else RadioButton(selected, null)
                    }
                }
                if (form.error.isNotBlank()) Text(form.error, color = MaterialTheme.colorScheme.error)
                Button(onClick = { vm.createConversation(form) }, enabled = enabled && form.valid(vm.chats),
                    modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp)) {
                    Text(when {
                        form.group -> "Создать группу · ${form.members.size}/100"
                        form.existing(vm.chats) != null -> "Открыть диалог"
                        else -> "Отправить сообщение"
                    })
                }
            }
        }
    }
}
