package com.socialnet.mobile

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

/** Only the owner's library. Message attachments are never used as profile photos. */
@Composable internal fun ProfilePhotoCollection(api: SocialnetApi, header: @Composable () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var rows by remember { mutableStateOf(emptyList<JSONObject>()) }
    var cursor by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var selected by remember { mutableStateOf<String?>(null) }
    suspend fun load(reset: Boolean) {
        busy = true; error = ""
        try {
            val page = api.request("/photos?limit=48" + if (!reset && cursor != null) "&after=$cursor" else "")
            rows = ((if (reset) emptyList() else rows) + page.objectItems()).distinctBy { it.getString("id") }
            cursor = page.pageCursor()
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = mobileOperationError(e) }
        finally { busy = false }
    }
    LaunchedEffect(api) { load(true) }
    val visible = rows.filterNot { it.optBoolean("archived") }
    LazyColumn(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        item { header() }
        if (busy) item { LinearProgressIndicator(Modifier.fillMaxWidth()) }
        if (error.isNotBlank()) item {
            Column(Modifier.padding(16.dp)) {
                Text(error, color = MaterialTheme.colorScheme.error)
                TextButton(enabled = !busy, onClick = { scope.launch { load(rows.isEmpty()) } }) { Text("Повторить") }
            }
        }
        if (!busy && error.isBlank() && visible.isEmpty()) item {
            Text("Добавьте фотографии в свою галерею.", Modifier.padding(24.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        items(visible.chunked(3), key = { it.first().getString("id") }) { group ->
            Row(Modifier.fillMaxWidth().padding(horizontal = 2.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                group.forEach { photo ->
                    val id = photo.getString("id")
                    Box(Modifier.weight(1f).aspectRatio(1f).clickable(role = Role.Button, onClickLabel = "Открыть фотографию") { selected = id }) {
                        RemoteArtwork(api, photo.optString("thumb_url").ifBlank { photo.optString("url") }, Modifier.fillMaxSize())
                    }
                }
                repeat(3 - group.size) { Spacer(Modifier.weight(1f)) }
            }
        }
        if (cursor != null) item { TextButton(enabled = !busy, onClick = { scope.launch { load(false) } }, modifier = Modifier.fillMaxWidth()) { Text("Показать ещё фото") } }
        item { TextButton(onClick = { openSection(context, "photos") }, modifier = Modifier.fillMaxWidth()) { Text("Управлять фотографиями и альбомами") } }
    }
    selected?.let { id ->
        val index = visible.indexOfFirst { it.getString("id") == id }
        if (index >= 0) PhotoViewer(api, visible, index) { selected = null }
    }
}
