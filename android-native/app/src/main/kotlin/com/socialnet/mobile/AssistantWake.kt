package com.socialnet.mobile

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.SpeechRecognizer
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.delay

// null = unrelated speech, "" = wake phrase alone. Never match a phrase mid-sentence.
internal fun mangoWake(text: String): String? {
    if (text.length > 280) return null
    val match = Regex("^(?:окей|окэй|ок|okay|ok)[,\\s]+(?:манго|mango)(?:[\\s,.!?—-]+|$)(.*)$",
        RegexOption.IGNORE_CASE).matchEntire(text.trim()) ?: return null
    return match.groupValues[1].trim().takeIf { it.length <= 256 }
}

/** Opt in for one foreground interaction. No audio leaves the system's on-device recognizer. */
@Composable
internal fun MangoWake(onCommand: (String) -> Unit) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val submit by rememberUpdatedState(onCommand)
    var enabled by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf("") }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        enabled = granted
        if (!granted) message = "Микрофон отключён. Доступен ввод с клавиатуры."
    }
    fun stop(note: String) {
        enabled = false
        message = note
    }
    if (enabled && Build.VERSION.SDK_INT >= 31) {
        LaunchedEffect(Unit) { delay(60_000); stop("Микрофон выключен") }
        DisposableEffect(lifecycle) {
            var active = true
            var waitingForCommand = false
            val handler = Handler(Looper.getMainLooper())
            val recognizer = runCatching { SpeechRecognizer.createOnDeviceSpeechRecognizer(context) }.getOrNull()
            fun start() {
                if (!active || !enabled) return
                if (recognizer == null || !lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
                    stop("Локальное распознавание недоступно")
                    return
                }
                message = if (waitingForCommand) "Скажите команду" else "Слушаю «Окей, Манго» · до 1 минуты"
                runCatching { recognizer.startListening(speechPrompt()) }
                    .onFailure { stop("Не удалось включить микрофон") }
            }
            fun again() {
                if (active && enabled) handler.postDelayed({ start() }, 400L)
            }
            recognizer?.setRecognitionListener(object : RecognitionListener {
                override fun onResults(results: Bundle?) {
                    if (!active || !enabled) return
                    val line = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                    val command = if (waitingForCommand && line.length in 1..256) line else mangoWake(line)
                    when (command) {
                        null -> again()
                        "" -> { waitingForCommand = true; again() }
                        else -> { stop(""); submit(command) }
                    }
                }
                override fun onError(error: Int) {
                    if (!active || !enabled) return
                    if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                        if (waitingForCommand) stop("Команда не распознана") else again()
                    } else stop("Проверьте микрофон и офлайн-пакет русского языка")
                }
                override fun onReadyForSpeech(params: Bundle?) = Unit
                override fun onBeginningOfSpeech() = Unit
                override fun onRmsChanged(rmsdB: Float) = Unit
                override fun onBufferReceived(buffer: ByteArray?) = Unit
                override fun onEndOfSpeech() = Unit
                override fun onPartialResults(partialResults: Bundle?) = Unit
                override fun onEvent(eventType: Int, params: Bundle?) = Unit
            })
            val observer = LifecycleEventObserver { _, event ->
                if (event == Lifecycle.Event.ON_PAUSE) {
                    active = false
                    recognizer?.cancel()
                    stop("Микрофон выключен")
                }
            }
            lifecycle.addObserver(observer)
            handler.post { start() }
            onDispose {
                active = false
                lifecycle.removeObserver(observer)
                handler.removeCallbacksAndMessages(null)
                recognizer?.destroy()
            }
        }
    }
    Column {
        OutlinedButton(modifier = Modifier.fillMaxWidth(), onClick = {
            if (enabled) stop("Микрофон выключен")
            else if (Build.VERSION.SDK_INT < 31 || !SpeechRecognizer.isOnDeviceRecognitionAvailable(context))
                message = "Нужно локальное распознавание Android 12 или новее. Используйте обычный микрофон."
            else if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED)
                enabled = true
            else permission.launch(Manifest.permission.RECORD_AUDIO)
        }) { Text(if (enabled) "Остановить прослушивание" else "«Окей, Манго» на 1 минуту") }
        if (message.isNotBlank()) Text(message, style = MaterialTheme.typography.bodySmall)
    }
}
