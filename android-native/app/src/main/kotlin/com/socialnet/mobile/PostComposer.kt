package com.socialnet.mobile

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Photo
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun PostComposer(api: SocialnetApi, onClose: () -> Unit, onPublished: (JSONObject) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var text by rememberSaveable { mutableStateOf("") }
    var audience by rememberSaveable { mutableStateOf(PostAudience.Everyone) }
    var uri by rememberSaveable { mutableStateOf<Uri?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var photo by remember(uri) { mutableStateOf<PostPhoto?>(null) }
    var uploadedId by remember(uri) { mutableStateOf<String?>(null) }
    var photoError by remember(uri) { mutableStateOf("") }
    val picker = rememberLauncherForActivityResult(PickVisualMedia()) { selected ->
        if (selected != null) {
            error = ""
            uri = selected
        }
    }
    LaunchedEffect(uri) {
        val selected = uri ?: return@LaunchedEffect
        try {
            photo = preparePostPhoto(context, selected)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (e: Exception) {
            photoError = when (e) {
                is java.io.IOException -> "Не удалось прочитать фото. Проверьте свободное место или выберите другой файл."
                else -> mobileOperationError(e)
            }
        }
    }

    val length = text.postLength()
    val attaching = uri != null && photo == null
    val ready = !attaching && canPublishPost(text, photo != null, busy)
    fun publish() {
        if (!ready || busy) return
        busy = true
        error = ""
        val body = text.trim()
        val visibility = audience.value
        val image = photo
        scope.launch {
            val created = try {
                val ids = JSONArray()
                if (image != null) {
                    // Keep the uploaded id when only the second request needs retrying.
                    val id = uploadedId ?: api.upload("/media", "post.jpg", "image/jpeg", image.bytes)
                        .getString("id").also { uploadedId = it }
                    ids.put(id)
                }
                api.request("/posts", JSONObject().put("text", body)
                    .put("audience", visibility).put("photo_ids", ids))
                    .also { check(it.optLong("id") > 0) { "Сервер не вернул номер записи. Проверьте профиль." } }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (e: Exception) {
                error = when {
                    e is ApiFailure && e.status == 428 -> "Подтвердите актуальные условия в аккаунте SocialNet."
                    e is ApiFailure && e.status == 503 -> "Сервис временно недоступен. Попробуйте позже."
                    e is java.io.IOException -> "Нет ответа от сервера. Проверьте профиль перед повторной отправкой."
                    else -> mobileOperationError(e)
                }
                busy = false
                return@launch
            }
            onPublished(created)
        }
    }

    AlertDialog(
        onDismissRequest = { if (!busy) onClose() },
        title = { Text("Создать пост") },
        text = {
            Column(
                Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                SocialTextField(
                    value = text, onValueChange = { text = it; error = "" },
                    modifier = Modifier.fillMaxWidth(), enabled = !busy,
                    label = { Text("Текст поста") }, placeholder = { Text("Что у вас нового?") },
                    minLines = 3, maxLines = 6, isError = length > POST_CHARACTER_LIMIT,
                    supportingText = { Text("$length / $POST_CHARACTER_LIMIT") },
                )
                if (uri == null) {
                    OutlinedButton(
                        enabled = !busy,
                        onClick = { picker.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly)) },
                    ) {
                        Icon(Icons.Outlined.Photo, null)
                        Spacer(Modifier.width(8.dp))
                        Text("Добавить фото")
                    }
                    Text("Можно без текста. Фото до 1 024 МБ, для публикации создаётся копия до 10 МБ.",
                        style = MaterialTheme.typography.bodySmall)
                } else {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.weight(1f)) {
                            photo?.let {
                                Image(it.preview.asImageBitmap(), "Фото для публикации",
                                    Modifier.fillMaxWidth().heightIn(max = 150.dp).clip(RoundedCornerShape(12.dp)))
                            } ?: if (photoError.isBlank()) {
                                Column {
                                    Text("Подготовка фото…")
                                    LinearProgressIndicator(Modifier.fillMaxWidth())
                                }
                            } else Text(photoError, color = MaterialTheme.colorScheme.error)
                        }
                        IconButton(enabled = !busy, onClick = { uri = null; error = "" }) {
                            Icon(Icons.Outlined.Close, "Убрать фото")
                        }
                    }
                }
                Text("Кто увидит пост", style = MaterialTheme.typography.labelLarge)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    PostAudience.entries.forEach { option ->
                        FilterChip(
                            selected = audience == option, onClick = { audience = option },
                            enabled = !busy, label = { Text(option.label) },
                        )
                    }
                }
                if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
            }
        },
        confirmButton = { Button(enabled = ready, onClick = ::publish) { Text("Опубликовать") } },
        dismissButton = { TextButton(enabled = !busy, onClick = onClose) { Text("Отмена") } },
    )
}
