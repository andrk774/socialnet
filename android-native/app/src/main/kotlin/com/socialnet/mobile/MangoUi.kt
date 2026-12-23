package com.socialnet.mobile

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp

// A worker can report full progress while it is still validating or moving a file.
internal fun transferProgress(active: Boolean, bytes: Long, percent: Int): Int? = when {
    active -> percent.coerceIn(0, 99)
    bytes > 0 -> 100
    else -> null
}

@Composable internal fun MangoTransfer(row: MusicDownload) {
    val value = transferProgress(row.active, row.bytes, row.percent)
    AnimatedContent(value == 100, label = "Файл на устройстве") { stored ->
        if (stored) Icon(Icons.Outlined.CheckCircle, "Скачано", tint = MaterialTheme.colorScheme.primary)
        else if (row.active) {
            val fraction by animateFloatAsState((value ?: 0) / 100f, label = "Загрузка")
            if (value == 0) CircularProgressIndicator(Modifier.size(26.dp), strokeWidth = 3.dp)
            else CircularProgressIndicator(progress = { fraction }, modifier = Modifier.size(26.dp), strokeWidth = 3.dp)
        } else Icon(Icons.Outlined.CloudOff, "Файл не загружен", tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable internal fun MangoStatus(title: String, detail: String, retry: () -> Unit) {
    Surface(Modifier.fillMaxWidth().padding(12.dp), shape = MaterialTheme.shapes.extraLarge,
        color = MaterialTheme.colorScheme.surfaceContainerLow) {
        Column(Modifier.padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp)) {
            var ready by remember { mutableStateOf(false) }
            LaunchedEffect(Unit) { ready = true }
            val reveal by animateFloatAsState(if (ready) 1f else .75f, label = "Помощник")
            Image(painterResource(R.drawable.link_bengal), null, Modifier.size(84.dp).graphicsLayer {
                rotationZ = (1 - reveal) * -36f
                scaleX = reveal
                scaleY = reveal
            })
            Text(title, style = MaterialTheme.typography.titleMedium)
            if (detail.isNotBlank()) Text(detail, style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant)
            Button(onClick = retry) { Text("Повторить") }
        }
    }
}
