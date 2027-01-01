package com.socialnet.mobile

import android.annotation.SuppressLint
import android.net.Uri
import android.os.SystemClock
import android.webkit.*
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.delay

private fun pickerSite(uri: Uri) =
    uri.scheme == "https" && uri.encodedAuthority in setOf("cloud.mangoecosystem.ru", "id.mangoecosystem.ru", "mangoecosystem.ru")

private fun isCloudBox(url: String?) = url?.startsWith("$CLOUD_BOX_ORIGIN/") == true

@SuppressLint("SetJavaScriptEnabled")
@Composable
internal fun ChatCloudBoxPicker(close: () -> Unit, select: (String) -> Unit) {
    val request = remember { CloudBoxSelection(SystemClock.elapsedRealtime()) }
    val onSelect by rememberUpdatedState(select)
    var error by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(true) }
    var web by remember { mutableStateOf<WebView?>(null) }
    var upload by remember { mutableStateOf<ValueCallback<Array<Uri>>?>(null) }
    val choose = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { files ->
        val callback = upload
        upload = null
        val safe = files.filter { it.scheme == "content" && it.authority?.startsWith(BuildConfig.APPLICATION_ID) == false }
        callback?.onReceiveValue(if (isCloudBox(web?.url) && safe.isNotEmpty()) safe.toTypedArray() else null)
    }
    LaunchedEffect(request) {
        delay(30 * 60_000L)
        request.cancel()
        error = "Время выбора истекло. Снова откройте CloudBox из беседы."
    }
    DisposableEffect(request) {
        onDispose {
            request.cancel()
            upload?.onReceiveValue(null)
            upload = null
        }
    }
    Dialog(onDismissRequest = close, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(Modifier.fillMaxSize()) {
            Column(Modifier.safeDrawingPadding().imePadding()) {
                Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("CloudBox", Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
                    IconButton(close) { Icon(Icons.Default.Close, "Вернуться к черновику") }
                }
                if (error.isNotBlank()) {
                    Text(error, Modifier.padding(16.dp))
                    TextButton(close) { Text("Назад") }
                } else {
                    if (loading) LinearProgressIndicator(Modifier.fillMaxWidth())
                    AndroidView(modifier = Modifier.fillMaxSize(), factory = { context ->
                        WebView(context).apply {
                            web = this
                            settings.javaScriptEnabled = true
                            settings.domStorageEnabled = true
                            settings.allowFileAccess = false
                            settings.allowContentAccess = false
                            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                            webViewClient = object : WebViewClient() {
                                private fun handle(uri: Uri): Boolean {
                                    if (pickerSite(uri)) return false
                                    val link = request.consume(uri.toString(), SystemClock.elapsedRealtime())
                                    if (link != null) onSelect(link)
                                    else error = "CloudBox не вернул ссылку для этой беседы. Откройте выбор заново."
                                    return true
                                }
                                override fun shouldOverrideUrlLoading(view: WebView, navigation: WebResourceRequest): Boolean =
                                    if (navigation.isForMainFrame) handle(navigation.url) else !pickerSite(navigation.url)

                                override fun onPageStarted(view: WebView, url: String, icon: android.graphics.Bitmap?) {
                                    if (handle(Uri.parse(url))) view.stopLoading() else loading = true
                                }
                                override fun onPageFinished(view: WebView, url: String) { loading = false }
                                override fun onReceivedError(view: WebView, request: WebResourceRequest, failure: WebResourceError) {
                                    if (request.isForMainFrame) error = "Не удалось открыть CloudBox. Проверьте подключение."
                                }
                            }
                            webChromeClient = object : WebChromeClient() {
                                override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                                    if (!isCloudBox(view.url) || upload != null) return false
                                    upload = callback
                                    try { choose.launch(arrayOf("*/*")) }
                                    catch (_: Exception) {
                                        upload = null
                                        callback.onReceiveValue(null)
                                        error = "Не удалось открыть выбор файлов."
                                    }
                                    return true
                                }
                            }
                            loadUrl(request.startUrl)
                        }
                    }, onRelease = {
                        web = null
                        it.stopLoading()
                        it.destroy()
                    }, update = {})
                }
            }
        }
    }
}
