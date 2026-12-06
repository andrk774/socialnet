package com.socialnet.mobile

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject

@Composable internal fun NativeAdvertisement(api: SocialnetApi) {
    var ad by remember { mutableStateOf<JSONObject?>(null) }
    var visible by remember { mutableStateOf(false) }
    var viewed by remember { mutableStateOf(false) }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    var resumed by remember { mutableStateOf(lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, _ -> resumed = lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED) }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }
    LaunchedEffect(api) {
        try { ad = api.request("/ads/serve", JSONObject()).takeIf { it.optString("token").isNotBlank() } }
        catch (e: CancellationException) { throw e }
        catch (_: Exception) { /* Advertising failure must not break the feed. */ }
    }
    LaunchedEffect(ad, visible, resumed) {
        val delivery = ad ?: return@LaunchedEffect
        if (!visible || !resumed || viewed) return@LaunchedEffect
        delay(1100)
        try { api.request("/ads/events", JSONObject().put("token", delivery.getString("token")).put("kind", "impression")); viewed = true }
        catch (e: CancellationException) { throw e }
        catch (_: Exception) { /* No local/fabricated impression counters. */ }
    }
    val delivery = ad ?: return
    Card(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth().onGloballyPositioned {
        val bounds = it.boundsInWindow()
        visible = it.size.height > 0 && it.size.width > 0 && bounds.height * bounds.width >= it.size.height * it.size.width * .5f
    }) {
        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Тестовая реклама · " + delivery.optString("advertiser"), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(delivery.optString("title"), style = MaterialTheme.typography.titleLarge)
            Text(delivery.optString("body"), style = MaterialTheme.typography.bodyMedium)
            TextButton(onClick = {
                val uri = Uri.parse(delivery.optString("target_url"))
                if (uri.scheme != "https" || uri.host.isNullOrBlank()) return@TextButton
                if (viewed) scope.launch {
                    try { api.request("/ads/events", JSONObject().put("token", delivery.getString("token")).put("kind", "click")) }
                    catch (e: CancellationException) { throw e }
                    catch (_: Exception) { }
                }
                openCheckedLink(context,uri.toString())
            }) { Text("Подробнее ↗") }
        }
    }
}
