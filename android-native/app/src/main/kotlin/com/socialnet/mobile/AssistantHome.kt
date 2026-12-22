package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

internal data class HomeControl(val id: String, val property: String, val label: String)

internal fun homeOrigin(address: String): HttpUrl {
    val url = address.trim().toHttpUrl()
    require(url.isHttps && url.username.isEmpty() && url.password.isEmpty() &&
        url.encodedPath == "/" && url.query == null && url.fragment == null)
    return url
}

// Only explicitly writable boolean outputs. No locks, firmware, arbitrary paths or scripts.
internal fun homeControls(json: JSONObject): List<HomeControl> {
    val devices = json.getJSONArray("devices")
    return buildList {
        for (i in 0 until devices.length()) {
            val device = devices.optJSONObject(i) ?: continue
            if (device.optString("my_role") !in setOf("owner","control","admin") ||
                device.opt("provisioned") != true) continue
            val id = device.optString("id")
            val label = device.optString("name").trim()
            if (!id.matches(Regex("d[0-9a-f]{16}")) || label.length !in 1..60 || label.any(Char::isISOControl)) continue
            val props = device.optJSONObject("meta")?.optJSONObject("props") ?: continue
            val switches = props.keys().asSequence().filter { name ->
                val prop = props.optJSONObject(name)
                name.matches(Regex("(light|switch|lamp|relay|power|fan)(_?[0-9]{1,2})?")) &&
                    prop?.optString("type") == "boolean" && prop.opt("settable") == true
            }.sorted().toList()
            for (property in switches) {
                add(HomeControl(id, property, if (switches.size == 1) label else "$label $property"))
            }
        }
    }
}

private val homeHttp by lazy {
    OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
        .retryOnConnectionFailure(false).callTimeout(10, TimeUnit.SECONDS).build()
}

// Explicit connection to the user's iot-stack. This token never enters SocialNet,
// model prompts, saved routines, disk preferences or Android saved instance state.
internal class HomeConnection private constructor(
    private val base: HttpUrl, private val token: String, val devices: List<HomeControl>
) {
    val host get() = base.host
    companion object {
        suspend fun connect(server: String, token: String): HomeConnection = withContext(Dispatchers.IO) {
            val base = homeOrigin(server)
            require(token.matches(Regex("iot_[a-zA-Z0-9_-]{12,256}")))
            val request = Request.Builder().url(base.newBuilder().addPathSegments("api/devices").build())
                .header("Authorization","Bearer $token").build()
            homeHttp.newCall(request).execute().use { response ->
                check(response.code == 200)
                val json = JSONObject(boundedSelection(response.body.byteStream(), 1024 * 1024).toString(Charsets.UTF_8))
                HomeConnection(base, token, homeControls(json))
            }
        }
    }

    fun resolve(name: String) = devices.singleOrNull { routineKey(it.label) == routineKey(name) }

    suspend fun change(device: HomeControl, enabled: Boolean): Boolean = withContext(Dispatchers.IO) {
        if (resolve(device.label) != device) return@withContext false
        val url = base.newBuilder().addPathSegments("api/devices").addPathSegment(device.id).addPathSegment("commands").build()
        val payload = JSONObject().put("property", device.property).put("value", enabled)
        val request = Request.Builder().url(url).header("Authorization","Bearer $token")
            .post(payload.toString().toRequestBody("application/json".toMediaType())).build()
        try {
            homeHttp.newCall(request).execute().use { response ->
                response.code == 202 && JSONObject(
                    boundedSelection(response.body.byteStream(), 4096).toString(Charsets.UTF_8)
                ).opt("queued") == true
            }
        } catch (_: java.io.IOException) { false }
          catch (_: IllegalArgumentException) { false }
          catch (_: org.json.JSONException) { false }
    }
}

@Composable
internal fun HomeDialog(connection: HomeConnection?, onChange: (HomeConnection?) -> Unit,
    onClose: () -> Unit, onCommand: (HomeControl, Boolean) -> Unit) {
    val scope = rememberCoroutineScope()
    var url by remember { mutableStateOf("") }
    var token by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    AlertDialog(onDismissRequest = onClose, title = { Text("Умный дом") }, text = {
        Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (connection == null) {
                Text("Введите адрес своей панели iot-stack. Токен отправляется только на указанный сервер и хранится до закрытия экрана команд.")
                SocialTextField(url, { url = it.take(240) }, singleLine = true, enabled = !busy,
                    label = { Text("Адрес HTTPS") })
                SocialTextField(token, { token = it.trim().take(260) }, singleLine = true, enabled = !busy,
                    label = { Text("API-токен для управления") }, visualTransformation = PasswordVisualTransformation())
                if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
                Button(enabled = !busy && token.isNotBlank() && url.isNotBlank(), onClick = {
                    busy = true
                    scope.launch {
                        try { onChange(HomeConnection.connect(url, token)); token = ""; error = "" }
                        catch (e: CancellationException) { throw e }
                        catch (_: Exception) { error = "Не удалось подключиться. Проверьте адрес, сертификат и доступ." }
                        finally { busy = false }
                    }
                }) { Text(if (busy) "Подключение…" else "Загрузить устройства") }
            } else {
                Text("Подключено к " + connection.host)
                Text("Скажите «Включи» или «Выключи» и имя устройства. Дождитесь подтверждения от самого устройства.")
                if (connection.devices.isEmpty()) Text("Нет доступных выключателей с правом управления.")
                for (device in connection.devices) {
                    HorizontalDivider()
                    Text(device.label, style = MaterialTheme.typography.titleMedium)
                    if (connection.resolve(device.label) == null) Text("Совпадают имена. Переименуйте устройство в панели.")
                    else Row {
                        TextButton(onClick = { onCommand(device, true) }) { Text("Включить") }
                        TextButton(onClick = { onCommand(device, false) }) { Text("Выключить") }
                    }
                }
                TextButton(onClick = { token = ""; onChange(null) }) { Text("Отключить") }
            }
        }
    }, confirmButton = { TextButton(onClick = onClose) { Text("Закрыть") } })
}
