package com.socialnet.mobile

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.SystemClock
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.GraphicEq
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.withResumed
import kotlinx.coroutines.*
import org.json.JSONArray
import org.json.JSONObject

@SuppressLint("MissingPermission") // Permission is checked immediately before opening the recorder.
private suspend fun readFingerprint(context: Context, progress: (Int) -> Unit): ByteArray? = withContext(Dispatchers.IO) {
    if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
        throw SecurityException()
    }
    val rate = RecognitionFingerprint.SAMPLE_RATE
    val channel = AudioFormat.CHANNEL_IN_MONO
    val format = AudioFormat.ENCODING_PCM_16BIT
    val minimum = AudioRecord.getMinBufferSize(rate, channel, format)
    check(minimum > 0)
    val pcm = ShortArray(RecognitionFingerprint.SAMPLES)
    try {
        val recorder = AudioRecord(MediaRecorder.AudioSource.MIC, rate, channel, format, maxOf(minimum, rate))
        try {
            ensureActive()
            check(recorder.state == AudioRecord.STATE_INITIALIZED)
            recorder.startRecording()
            check(recorder.recordingState == AudioRecord.RECORDSTATE_RECORDING)
            val until = SystemClock.elapsedRealtime() + 12_000L
            var offset = 0
            while (offset < pcm.size) {
                ensureActive()
                check(SystemClock.elapsedRealtime() < until)
                val count = recorder.read(pcm, offset, pcm.size - offset, AudioRecord.READ_NON_BLOCKING)
                check(count >= 0)
                if (count == 0) {
                    delay(40)
                } else {
                    offset += count
                    withContext(Dispatchers.Main.immediate) { progress(offset) }
                }
            }
        } finally {
            try {
                if (recorder.recordingState == AudioRecord.RECORDSTATE_RECORDING) recorder.stop()
            } finally {
                recorder.release()
            }
        }
        ensureActive()
        RecognitionFingerprint.encode(pcm)
    } finally {
        pcm.fill(0)
    }
}

@Composable
internal fun MusicRecognitionDialog(
    api: SocialnetApi,
    session: MusicSession,
    onDismiss: () -> Unit,
    onFull: () -> Unit
) {
    val context = LocalContext.current
    val owner = session.offline?.owner
    val prefs = remember { context.getSharedPreferences("music-recognition", Context.MODE_PRIVATE) }
    val historyKey = "tracks-$owner"
    var saveHistory by remember(owner) { mutableStateOf(owner != null && prefs.getBoolean("enabled-$owner", false)) }
    var history by remember(owner) { mutableStateOf(runCatching {
        val items = JSONArray(prefs.getString(historyKey, "[]") ?: "[]")
        (0 until minOf(items.length(), 30)).map { items.getJSONObject(it) }
    }.getOrDefault(emptyList())) }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val scope = rememberCoroutineScope()
    var job by remember { mutableStateOf<Job?>(null) }
    var samples by remember { mutableIntStateOf(0) }
    var result by remember { mutableStateOf<JSONObject?>(null) }
    var status by remember { mutableStateOf("") }
    val denied = stringResource(R.string.recognition_permission)
    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_PAUSE && job != null) {
                job?.cancel()
                status = context.getString(R.string.recognition_stopped)
            }
        }
        lifecycle.addObserver(observer)
        onDispose {
            lifecycle.removeObserver(observer)
            job?.cancel()
        }
    }
    fun listen() {
        if (job != null) return
        result = null
        samples = 0
        job = scope.launch {
            var searching = false
            try {
                lifecycle.withResumed {
                    if (session.playing) session.pause()
                    status = context.getString(R.string.recognition_listening)
                }
                val fingerprint = readFingerprint(context) { samples = it }
                if (fingerprint == null) {
                    status = context.getString(R.string.recognition_quiet)
                    return@launch
                }
                ensureActive()
                searching = true
                status = context.getString(R.string.recognition_searching)
                val query = JSONObject().put("fingerprint", Base64.encodeToString(fingerprint, Base64.NO_WRAP))
                val response = api.request("/music/recognize", query, allowOffline = false)
                ensureActive()
                if (owner != session.offline?.owner) return@launch
                result = response.optJSONObject("track")
                val track = result
                if (saveHistory && owner != null && track != null) {
                    val entry = JSONObject().put("id", track.getString("id"))
                        .put("artist", track.optString("artist")).put("title", track.optString("title"))
                    history = (listOf(entry) + history).distinctBy { it.optString("id") }.take(30)
                    prefs.edit().putString(historyKey, JSONArray(history).toString()).apply()
                }
                status = when {
                    result != null -> context.getString(R.string.recognition_match)
                    response.optInt("indexed") == 0 -> context.getString(R.string.recognition_preparing)
                    else -> context.getString(R.string.recognition_miss)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (_: SecurityException) {
                status = denied
            } catch (e: ApiFailure) {
                status = when (e.status) {
                    429, 503 -> context.getString(R.string.recognition_busy)
                    404 -> context.getString(R.string.recognition_unsupported)
                    else -> context.getString(R.string.recognition_error)
                }
            } catch (_: Exception) {
                status = if (searching) context.getString(R.string.recognition_offline)
                else context.getString(R.string.recognition_mic)
            } finally {
                job = null
            }
        }
    }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed ->
        if (allowed) listen() else status = denied
    }
    fun close() {
        job?.cancel()
        onDismiss()
    }
    AlertDialog(
        onDismissRequest = { close() },
        icon = { Icon(Icons.Default.GraphicEq, null) },
        title = { Text(stringResource(R.string.recognition_title)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (result == null) {
                    Text(stringResource(R.string.recognition_privacy))
                    if (session.playing && job == null) Text(stringResource(R.string.recognition_pause), style = MaterialTheme.typography.bodySmall)
                }
                if (job != null) {
                    if (samples < RecognitionFingerprint.SAMPLES) {
                        LinearProgressIndicator(progress = { samples.toFloat() / RecognitionFingerprint.SAMPLES }, modifier = Modifier.fillMaxWidth())
                    } else LinearProgressIndicator(Modifier.fillMaxWidth())
                }
                if (job == null && owner != null && result == null) {
                    Row {
                        Checkbox(checked = saveHistory, onCheckedChange = {
                            saveHistory = it
                            prefs.edit().putBoolean("enabled-$owner", it).apply()
                        })
                        Text(stringResource(R.string.recognition_save_history), style = MaterialTheme.typography.bodySmall)
                    }
                    if (history.isNotEmpty()) {
                        TextButton(onClick = {
                            prefs.edit().remove(historyKey).apply()
                            history = emptyList()
                        }) { Text(stringResource(R.string.recognition_clear_history)) }
                        history.forEach { item ->
                            TextButton(onClick = {
                                job = scope.launch {
                                    try {
                                        val track = api.request("/tracks/" + item.getString("id"), allowOffline = false)
                                        if (session.offline?.owner == owner) {
                                            result = track
                                            status = context.getString(R.string.recognition_source)
                                        }
                                    } catch (e: CancellationException) { throw e }
                                    catch (e: Exception) { status = mobileOperationError(e) }
                                    finally { job = null }
                                }
                            }) { Text(item.optString("artist") + " — " + item.optString("title")) }
                        }
                    }
                }
                if (status.isNotEmpty()) Text(status, style = MaterialTheme.typography.labelLarge)
                result?.let { track ->
                    Text(track.optString("title"), style = MaterialTheme.typography.titleLarge)
                    Text(track.optString("artist"))
                }
            }
        },
        confirmButton = {
            val track = result
            if (track != null) {
                Button(onClick = {
                    close()
                    session.start(listOf(track), 0, source = context.getString(R.string.recognition_source))
                    onFull()
                }) { Text(stringResource(R.string.recognition_play)) }
            } else if (job == null) {
                Button(onClick = {
                    if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) listen()
                    else permission.launch(Manifest.permission.RECORD_AUDIO)
                }) { Text(if (status.isEmpty()) stringResource(R.string.recognition_start) else stringResource(R.string.recognition_retry)) }
            }
        },
        dismissButton = {
            TextButton(onClick = { close() }) { Text(if (job != null) stringResource(R.string.recognition_cancel) else stringResource(R.string.recognition_close)) }
        }
    )
}
