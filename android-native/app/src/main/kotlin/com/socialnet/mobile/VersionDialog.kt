package com.socialnet.mobile

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.DialogWindowProvider
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.graphics.drawable.toBitmap

@Composable
internal fun VersionDialog(
    name: String,
    notes: String,
    mandatory: Boolean,
    dismiss: () -> Unit,
    update: () -> Unit,
) {
    val context = LocalContext.current
    val icon = remember(context) {
        context.applicationInfo.loadIcon(context.packageManager).toBitmap(192, 192).asImageBitmap()
    }
    var failed by remember(name) { mutableStateOf(false) }
    Dialog(
        onDismissRequest = { if (!mandatory) dismiss() },
        properties = DialogProperties(dismissOnBackPress = !mandatory, dismissOnClickOutside = !mandatory, usePlatformDefaultWidth = false),
    ) {
        val window = (LocalView.current.parent as? DialogWindowProvider)?.window
        SideEffect { window?.setGravity(android.view.Gravity.BOTTOM) }
        Surface(Modifier.padding(12.dp).widthIn(max=480.dp), shape = RoundedCornerShape(22.dp), tonalElevation = 3.dp) {
            Column(
                Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(20.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Image(icon, null, Modifier.size(64.dp))
                Text(
                    if (mandatory) "Обновите приложение, чтобы продолжить" else "Доступно обновление",
                    style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold,
                    textAlign = TextAlign.Center,
                )
                Text("Версия $name", color = MaterialTheme.colorScheme.primary)
                if (notes.isNotBlank()) Text(notes.take(360), textAlign = TextAlign.Center,
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                if (failed) Text("Не удалось открыть обновление. Попробуйте ещё раз.",
                    color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (!mandatory) FilledTonalButton(onClick = dismiss, modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(12.dp), contentPadding = PaddingValues(8.dp)) {
                        Text("Не сейчас", textAlign = TextAlign.Center)
                    }
                    Button(onClick = {
                        try { update() } catch (_: android.content.ActivityNotFoundException) { failed = true }
                        catch (_: SecurityException) { failed = true }
                    }, modifier = Modifier.weight(1f), shape = RoundedCornerShape(12.dp),
                        contentPadding = PaddingValues(8.dp)) {
                        Text("Обновить", textAlign = TextAlign.Center)
                    }
                }
            }
        }
    }
}
