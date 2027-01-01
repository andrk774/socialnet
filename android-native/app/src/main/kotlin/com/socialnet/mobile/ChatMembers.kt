package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

internal data class GroupPermissions(val role: String, val managed: Boolean) {
    val invite get() = !managed && role in setOf("owner", "admin")
    fun remove(target: String) = invite && (target == "member" || role == "owner" && target == "admin")
    fun changeRole(target: String) = role == "owner" && remove(target)
}

private data class Member(val contact: ChatContact, val role: String) {
    val label get() = when (role) {
        "owner" -> "Владелец"
        "admin" -> "Администратор"
        else -> "Участник"
    }
}

private enum class MemberChange(val text: String) {
    ADD("Добавить"), REMOVE("Исключить"), LEAVE("Покинуть беседу"),
    PROMOTE("Назначить администратором"), DEMOTE("Снять права администратора")
}

@Composable
internal fun GroupMembers(vm: MobileModel, chat: Chat, close: () -> Unit) {
    val owner = vm.recordingOwner
    val api = vm.api
    val path = "/conversations/${chat.id}/members"
    val scope = rememberCoroutineScope()
    var members by remember { mutableStateOf(emptyList<Member>()) }
    var managed by remember { mutableStateOf(true) }
    var busy by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var adding by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf<Pair<MemberChange, Member>?>(null) }
    val me = members.singleOrNull { it.contact.id == owner }
    val rights = GroupPermissions(me?.role.orEmpty(), managed)
    fun current() = owner > 0 && vm.recordingOwner == owner && vm.api === api && vm.selected?.id == chat.id

    suspend fun refresh(change: Pair<MemberChange, Member>? = null) {
        busy = true
        error = ""
        try {
            check(current())
            if (change != null) {
                val (operation, person) = change
                val id = person.contact.id
                when (operation) {
                    MemberChange.ADD -> {
                        check(rights.invite && members.none { it.contact.id == id })
                        api.request(path, JSONObject().put("user_id", id), allowOffline = false)
                    }
                    MemberChange.LEAVE, MemberChange.REMOVE -> {
                        check(if (operation == MemberChange.LEAVE) !managed && owner == id
                            else owner != id && rights.remove(person.role))
                        api.update("$path/$id", JSONObject(), "DELETE")
                    }
                    MemberChange.PROMOTE, MemberChange.DEMOTE -> {
                        check(owner != id && rights.changeRole(person.role))
                        val role = if (operation == MemberChange.PROMOTE) "admin" else "member"
                        api.update("$path/$id/role", JSONObject().put("role", role))
                    }
                }
                if (!current()) return
                if (operation == MemberChange.LEAVE) {
                    vm.back()
                    vm.refresh()
                    return
                }
                adding = false
                query = ""
                vm.refresh()
            }
            val info = api.request("/conversations?conversation_id=${chat.id}", allowOffline = false)
                .objectItems().single { it.getLong("id") == chat.id && it.optString("kind") == "group" }
            val rows = api.request(path, allowOffline = false).objectItems().map {
                Member(it.toContact(), it.getString("role"))
            }
            if (!current()) return
            check(rows.any { it.contact.id == owner })
            managed = info.optLong("event_id") > 0
            members = rows
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            // Never retain stale controls on permission changes or failed refresh.
            members = emptyList()
            adding = false
            error = when ((e as? ApiFailure)?.status) {
                403 -> "Проверьте свои права и настройки приватности приглашённого."
                409 -> "Состав беседы изменился или достигнут лимит участников."
                else -> mobileOperationError(e)
            }
        } finally {
            busy = false
        }
    }
    LaunchedEffect(chat.id, owner) { refresh() }
    Dialog(onDismissRequest = close, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(Modifier.fillMaxSize()) {
            Column(Modifier.safeDrawingPadding().imePadding().padding(horizontal = 16.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(if (adding) "Добавить участника" else "Участники · ${members.size}",
                        Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
                    if (!adding) IconButton({ scope.launch { refresh() } }, enabled = !busy) {
                        Icon(Icons.Default.Refresh, "Обновить список")
                    }
                    IconButton({ if (adding) { adding = false; query = "" } else close() }) {
                        Icon(Icons.Default.Close, if (adding) "К участникам" else "Закрыть")
                    }
                }
                if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
                if (adding) {
                    OutlinedTextField(query, { query = it.withinLimit(100) }, Modifier.fillMaxWidth(),
                        label = { Text("Имя или логин") }, singleLine = true)
                    ContactResults(vm, query) { contact ->
                        val exists = members.any { it.contact.id == contact.id }
                        Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                            ContactLabel(api, contact)
                            if (exists) Text("В беседе", style = MaterialTheme.typography.labelSmall)
                            else IconButton({ confirm = MemberChange.ADD to Member(contact, "member") }, enabled = !busy) {
                                Icon(Icons.Default.PersonAdd, "Добавить ${contact.name}")
                            }
                        }
                    }
                } else {
                    if (rights.invite) FilledTonalButton({ adding = true }, enabled = !busy, modifier = Modifier.fillMaxWidth()) {
                        Icon(Icons.Default.PersonAdd, null)
                        Spacer(Modifier.width(8.dp))
                        Text("Добавить участника")
                    }
                    if (managed && me != null) Text("Состав этой беседы определяется участием в походе.")
                    LazyColumn(Modifier.weight(1f)) {
                        items(members, key = { it.contact.id }) { person ->
                            var menu by remember { mutableStateOf(false) }
                            Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                                ContactLabel(api, person.contact, person.label + if (person == me) " · Вы" else "")
                                if (person != me && rights.remove(person.role)) Box {
                                    IconButton({ menu = true }, enabled = !busy) {
                                        Icon(Icons.Default.MoreHoriz, "Действия с ${person.contact.name}")
                                    }
                                    SocialDropdownMenu(menu, { menu = false }) {
                                        if (rights.changeRole(person.role)) {
                                            val action = if (person.role == "admin") MemberChange.DEMOTE else MemberChange.PROMOTE
                                            SocialDropdownMenuItem(text = { Text(action.text) }, onClick = { menu = false; confirm = action to person })
                                        }
                                        SocialDropdownMenuItem(text = { Text("Исключить") }, onClick = { menu = false; confirm = MemberChange.REMOVE to person })
                                    }
                                }
                            }
                        }
                    }
                    if (!managed && me != null) TextButton({ confirm = MemberChange.LEAVE to me }, enabled = !busy) {
                        Text("Покинуть беседу", color = MaterialTheme.colorScheme.error)
                    }
                }
            }
        }
    }
    confirm?.let { change ->
        val (operation, person) = change
        AlertDialog(onDismissRequest = { confirm = null }, title = { Text(operation.text + "?") },
            text = { Text(when {
                operation != MemberChange.LEAVE -> person.contact.name + " · " + chat.title
                rights.role == "owner" && members.size > 1 -> "Владельцем станет другой участник беседы."
                else -> "Вы перестанете получать сообщения беседы «${chat.title}»."
            }) },
            confirmButton = { TextButton({ confirm = null; scope.launch { refresh(change) } }, enabled = !busy) { Text(operation.text) } },
            dismissButton = { TextButton({ confirm = null }) { Text("Отмена") } })
    }
}
