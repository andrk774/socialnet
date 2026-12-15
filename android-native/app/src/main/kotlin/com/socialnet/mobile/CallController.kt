package com.socialnet.mobile

import android.content.Context
import android.os.SystemClock
import androidx.compose.runtime.*
import kotlinx.coroutines.*
import kotlinx.coroutines.channels.Channel
import org.json.JSONObject
import org.webrtc.PeerConnection.PeerConnectionState
import java.util.UUID

internal fun validCallSdp(text: String) = text.startsWith("v=0") && text.toByteArray().size <= 64_000

internal data class CallRecord(
    val id: Long,
    val caller: Long,
    val callee: Long,
    val peer: ChatContact,
    val video: Boolean,
    val status: String,
    val date: String,
) {
    fun incoming(owner: Long) = status == "ringing" && callee == owner && caller == peer.id && caller != owner
    fun matches(owner: Long, contact: Long, incoming: Boolean) =
        if (incoming) caller == contact && callee == owner else caller == owner && callee == contact
    fun visible(owner: Long, tab: Int) = when (tab) {
        1 -> status == "missed" && callee == owner
        2 -> status == "ringing" || status == "active"
        else -> true
    }
}

internal fun JSONObject.callRecord() = CallRecord(
    getLong("id"), getLong("caller_id"), getLong("callee_id"), getJSONObject("peer").toContact(),
    getBoolean("video"), getString("status"), optString("created_at")
)

internal fun callError(status: Int) = when (status) {
    401 -> "Сеанс завершён. Войдите снова."
    403 -> "Звонок недоступен по настройкам приватности"
    404 -> "Звонок больше недоступен"
    409 -> "Линия занята или звонок уже завершён"
    429 -> "Слишком много вызовов. Попробуйте позже."
    else -> "Не удалось связаться с сервером звонков"
}

internal enum class CallStep { Incoming, Permission, Preparing, Ringing, Connecting, Connected, Reconnecting }

internal class CallSession(val owner: Long, val contact: ChatContact, val video: Boolean, var id: Long = 0) {
    val key = UUID.randomUUID().toString()
    val incoming = id > 0
    var step by mutableStateOf(if (incoming) CallStep.Incoming else CallStep.Permission)
    var media by mutableStateOf<NativeRtc?>(null)
    var room: NativeRoom? = null
    var interrupted by mutableStateOf(false)
    var connectedAt by mutableLongStateOf(0)
    var permissionLaunched = false
    var answered = false
    var connectionDeadline = 0L
    var signalAt = SystemClock.elapsedRealtime()
    var heartbeat = 0L
    var task: Job? = null
    var watchdog: Job? = null
    val refresh = Channel<Unit>(Channel.CONFLATED)
    fun nextAction() = if (incoming && !answered) "decline" else "end"
}

internal class CallController(private val context: Context, private val api: SocialnetApi, private val scope: CoroutineScope) {
    var current by mutableStateOf<CallSession?>(null)
        private set
    var roomChat by mutableStateOf<Chat?>(null)
    var error by mutableStateOf("")
    var fallback by mutableStateOf("calls")
        private set
    var revision by mutableIntStateOf(0)
        private set
    private val wake = Channel<Unit>(Channel.CONFLATED)
    private var ignored = 0L

    fun changed() {
        current?.refresh?.trySend(Unit)
        wake.trySend(Unit)
    }

    // Session-scoped socket wakes this loop even when the activity is temporarily covered.
    // The fallback poll is used only while the app is visible.
    suspend fun listen(owner: Long, visible: () -> Boolean, connected: () -> Boolean) {
        while (currentCoroutineContext().isActive) {
            if (current == null && owner > 0) {
                try {
                    val data = api.request("/calls", allowOffline = false)
                    val invite = data.objectItems().map { it.callRecord() }.firstOrNull { it.incoming(owner) && it.id != ignored }
                    if (invite != null && current == null) {
                        val session = CallSession(owner, invite.peer, invite.video, invite.id)
                        install(session)
                        if (BackgroundNotifications.enabled(context) || FirebasePush.enabled(context)) {
                            launchRingNotification(session)
                        }
                        watch(session)
                    }
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Exception) { /* Recover on the next socket signal or foreground refresh. */ }
            }
            if (visible()) withTimeoutOrNull(if (connected()) 35_000L else 8_000L) { wake.receive() }
            else wake.receive()
        }
    }

    private fun launchRingNotification(call: CallSession) {
        scope.launch {
            try {
                if (callAlertsAllowed(api) && current === call && call.step == CallStep.Incoming) {
                    incomingNotification(context, true)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) { /* The in-app overlay remains available. */ }
        }
    }

    fun dial(owner: Long, person: ChatContact, video: Boolean) {
        if (current == null && owner > 0 && person.id > 0 && person.id != owner)
            install(CallSession(owner, person, video))
    }

    fun join(owner: Long, roomId: String, title: String, video: Boolean) {
        if (current != null || owner <= 0 || runCatching { UUID.fromString(roomId).toString() }.getOrNull() != roomId) return
        val call = CallSession(owner, ChatContact(0, title, "", ""), video)
        call.room = NativeRoom(roomId, api, call, scope) { finish(call, it) }
        install(call)
    }

    private fun install(call: CallSession) {
        fallback = call.room?.let { "calls/room/${it.id}" } ?: "calls"
        error = ""
        current = call
        revision++
        call.watchdog = scope.launch {
            while (current === call) {
                delay(1_000)
                val now = SystemClock.elapsedRealtime()
                val timeout = if (call.room != null && call.media != null) 15_000L else 65_000L
                if (now - call.signalAt > timeout || (call.connectionDeadline > 0 && now > call.connectionDeadline))
                    finish(call, "Звонок прерван. Проверьте подключение к сети.")
            }
        }
    }

    fun accept(call: CallSession) {
        if (current !== call || call.step != CallStep.Incoming) return
        incomingNotification(context, false)
        call.step = CallStep.Permission
    }

    private suspend fun action(id: Long, name: String, answer: String = "") {
        val body = JSONObject().put("action", name)
        if (answer.isNotEmpty()) body.put("answer", answer)
        api.request("/calls/$id/action", body, allowOffline = false)
    }

    private fun connection(call: CallSession, state: PeerConnectionState) {
        if (current !== call) return
        when (state) {
            PeerConnectionState.CONNECTED -> {
                if (call.connectedAt == 0L) call.connectedAt = SystemClock.elapsedRealtime()
                call.connectionDeadline = 0
                call.step = CallStep.Connected
            }
            PeerConnectionState.DISCONNECTED -> {
                call.connectionDeadline = SystemClock.elapsedRealtime() + 30_000
                call.step = CallStep.Reconnecting
            }
            PeerConnectionState.FAILED, PeerConnectionState.CLOSED ->
                finish(call, "Соединение прервано. Проверьте сеть и доступность TURN.")
            else -> Unit
        }
    }

    private fun connecting(call: CallSession) {
        call.answered = true
        if (call.step != CallStep.Connected) {
            call.step = CallStep.Connecting
            call.connectionDeadline = SystemClock.elapsedRealtime() + 45_000
        }
    }

    private suspend fun detail(call: CallSession): JSONObject {
        val response = api.request("/calls/${call.id}", allowOffline = false)
        val record = response.callRecord()
        if (record.id != call.id || !record.matches(call.owner, call.contact.id, call.incoming) || record.video != call.video)
            throw ApiFailure(403, "Звонок недоступен")
        return response
    }

    fun permission(call: CallSession, granted: Boolean) {
        if (current !== call || call.step != CallStep.Permission) return
        if (!granted) {
            finish(call, if (call.video) "Для видеозвонка разрешите доступ к камере и микрофону в настройках приложения."
                else "Для звонка разрешите доступ к микрофону в настройках приложения.")
            return
        }
        call.task?.cancel()
        call.step = CallStep.Preparing
        call.task = scope.launch {
            try {
                CallMediaService.start(context, call.key, call.video) { finish(call) }
                val offer = if (call.incoming) {
                    val info = detail(call)
                    if (info.optString("status") != "ringing") throw ApiFailure(409, "Звонок завершён")
                    info.getString("offer")
                } else null
                val config = api.request("/calls/config", allowOffline = false)
                val media = NativeRtc(context, call.video, { connection(call, it) }, { finish(call, it) })
                call.media = media
                val room = call.room
                call.signalAt = SystemClock.elapsedRealtime()
                media.prepare(config, room = room != null)
                if (room != null) {
                    room.join()
                    return@launch
                }
                if (offer != null) media.setRemote(offer, offer = true)
                val local = media.localDescription()
                ensureActive()
                // A cancelled HTTP coroutine may still create a call. Finish a late success by ID.
                withContext(NonCancellable) {
                    if (offer == null) {
                        val payload = JSONObject().put("video", call.video).put("offer", local)
                        call.id = api.request("/users/${call.contact.id}/calls", payload, allowOffline = false).getLong("id")
                        call.step = CallStep.Ringing
                    } else {
                        action(call.id, "answer", local)
                        connecting(call)
                    }
                    if (current !== call) runCatching { action(call.id, "end") }
                }
                ensureActive()
                call.signalAt = SystemClock.elapsedRealtime()
                watch(call)
            } catch (e: CancellationException) {
                throw e
            } catch (_: LinkageError) {
                finish(call, "Это устройство не поддерживает WebRTC")
            } catch (e: Exception) {
                finish(call, when (e) {
                    is CallMediaProblem -> e.message.orEmpty()
                    is ApiFailure -> if (call.room != null && e.status in listOf(409, 422))
                        "Комната заполнена, закрыта, уже открыта на другом устройстве или требует согласия на запись. Проверьте в веб-версии."
                        else callError(e.status)
                    is java.io.IOException -> "Сеть недоступна. Проверьте соединение."
                    else -> "Не удалось запустить звонок. Проверьте разрешения и доступность устройств."
                })
            }
        }
    }

    private fun watch(call: CallSession) {
        call.task = scope.launch {
            while (current === call) {
                try {
                    val response = detail(call)
                    when (response.getString("status")) {
                        "active" -> {
                            if (call.incoming && !call.answered) {
                                // Accepted on another device. Do not terminate its media session.
                                finish(call, notify = false)
                                return@launch
                            }
                            if (!call.answered) {
                                checkNotNull(call.media).setRemote(response.optString("answer"), offer = false)
                                connecting(call)
                            }
                            val now = SystemClock.elapsedRealtime()
                            if (call.heartbeat == 0L || now - call.heartbeat >= 10_000) {
                                action(call.id, "heartbeat")
                                call.heartbeat = now
                            }
                        }
                        "ringing" -> Unit
                        else -> {
                            finish(call, notify = false)
                            return@launch
                        }
                    }
                    call.interrupted = false
                    call.signalAt = SystemClock.elapsedRealtime()
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    if (e is ApiFailure && e.status in setOf(401, 403, 404, 409)) {
                        finish(call, callError(e.status), notify = false)
                        return@launch
                    }
                    if (e is CallMediaProblem) {
                        finish(call, e.message.orEmpty())
                        return@launch
                    }
                    call.interrupted = true
                }
                withTimeoutOrNull(if (call.answered) 3_000L else 2_000L) { call.refresh.receive() }
            }
        }
    }

    fun finish(call: CallSession, message: String = "", notify: Boolean = true) {
        if (current !== call) return
        current = null
        call.task?.cancel()
        call.watchdog?.cancel()
        call.room?.close()
        call.media?.close()
        call.media = null
        incomingNotification(context, false)
        CallMediaService.stop(context, call.key)
        error = message
        if (call.incoming) ignored = call.id
        revision++
        if (notify && call.id > 0) {
            scope.launch {
                try {
                    action(call.id, call.nextAction())
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    if (current == null && error.isBlank() && (e as? ApiFailure)?.status !in listOf(404, 409))
                        error = "Микрофон и камера выключены. Не удалось сообщить серверу о завершении звонка."
                } finally {
                    revision++
                }
            }
        }
    }

    fun reset() {
        current?.let { finish(it) }
        roomChat = null
        error = ""
    }
}
