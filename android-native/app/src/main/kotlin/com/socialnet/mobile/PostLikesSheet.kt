package com.socialnet.mobile

import android.net.Uri
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Favorite
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PostLikesSheet(api: SocialnetApi, post: JSONObject, onClose: () -> Unit, onChanged: (JSONObject) -> Unit) {
    val id = post.getLong("id")
    var users by remember(id) { mutableStateOf<List<JSONObject>>(emptyList()) }
    var cursor by remember(id) { mutableStateOf<String?>(null) }
    var loading by remember(id) { mutableStateOf(true) }
    var removing by remember(id) { mutableStateOf(false) }
    var error by remember(id) { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    suspend fun load(reset: Boolean) {
        loading = true; error = ""
        try {
            val page = api.request("/posts/$id/reactions?limit=30" +
                if (!reset && cursor != null) "&after=${Uri.encode(cursor)}" else "", allowOffline = false)
            users = ((if (reset) emptyList() else users) + page.objectItems())
                .distinctBy { it.getJSONObject("user").getLong("id") }
            cursor = page.pageCursor()
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = mobileOperationError(e) }
        finally { loading = false }
    }
    LaunchedEffect(id) { load(true) }
    ModalBottomSheet(onDismissRequest = onClose) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text("Понравилось", Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
                Text(post.optInt("likes_count").toString(), color = MaterialTheme.colorScheme.onSurfaceVariant)
                IconButton(onClick = onClose) { Icon(Icons.Outlined.Close, "Закрыть список") }
            }
            LazyColumn(Modifier.fillMaxWidth().weight(1f, fill = false).heightIn(max = 460.dp)) {
                items(users, key = { it.getJSONObject("user").getLong("id") }) { item ->
                    val user = item.getJSONObject("user")
                    val name = "${user.optString("first_name")} ${user.optString("last_name")}".trim().ifBlank { user.optString("username") }
                    ListItem(headlineContent = { Text(name) },
                        supportingContent = { Text("@${user.optString("username")}") },
                        leadingContent = { SocialAvatar(api, user.optString("avatar_url"), name, 44.dp) },
                        trailingContent = { Icon(Icons.Outlined.Favorite, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.primary) },
                        modifier = Modifier.clickable(enabled = user.optString("username").isNotBlank()) {
                            onClose(); openSection(context, "u/" + Uri.encode(user.optString("username")))
                        })
                }
                if (loading) item { LinearProgressIndicator(Modifier.fillMaxWidth().padding(vertical = 12.dp)) }
                if (error.isNotBlank()) item {
                    Text(error, color = MaterialTheme.colorScheme.error)
                    TextButton(onClick = { scope.launch { load(users.isEmpty()) } }, enabled = !loading) { Text("Повторить") }
                }
                if (!loading && error.isBlank() && users.isEmpty()) item { Text("Пока никто не поставил «Нравится».", Modifier.padding(vertical = 24.dp)) }
                if (cursor != null && !loading && error.isBlank()) item {
                    TextButton(onClick = { scope.launch { load(false) } }) { Text("Показать ещё") }
                }
            }
            if (post.optBoolean("liked_by_me")) TextButton(enabled = !removing, modifier = Modifier.fillMaxWidth(), onClick = {
                removing = true
                scope.launch {
                    try {
                        val response = api.update("/posts/$id/like", JSONObject(), "DELETE")
                        onChanged(JSONObject(post.toString()).put("liked_by_me", response.getBoolean("liked_by_me")).put("likes_count", response.getInt("likes_count")))
                        onClose()
                    } catch (e: CancellationException) { throw e }
                    catch (e: Exception) { error = mobileOperationError(e) }
                    finally { removing = false }
                }
            }) { Text(if (removing) "Снимаем отметку…" else "Убрать «Нравится»") }
            Spacer(Modifier.height(20.dp))
        }
    }
}
