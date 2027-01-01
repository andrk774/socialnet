package com.socialnet.mobile

import android.os.SystemClock
import androidx.compose.runtime.*
import kotlinx.coroutines.*
import org.json.JSONObject
import org.webrtc.PeerConnection.PeerConnectionState
import java.util.UUID

internal data class RoomMember(
    val id: Long, val client: String, val name: String, val zone: Int,
    val viewer: Boolean, val mic: Boolean, val camera: Boolean, val hand: Boolean,
)
internal data class RoomMessage(val id: Long, val name: String, val text: String)

internal fun roomPartners(mine: RoomMember, people: List<RoomMember>) =
    people.filter { it.zone == mine.zone && !it.viewer && it.client != mine.client && it.id != mine.id }

internal fun roomOfferer(client: String, remote: String) = client < remote

internal class RoomPeer(val key: String, val link: RtcLink) {
    var state by mutableStateOf(PeerConnectionState.NEW)
    var job: Job? = null
    var negotiated = false
    var retryAt = SystemClock.elapsedRealtime() + 45_000
    fun close() {
        job?.cancel()
        link.close()
    }
}

internal class NativeRoom(
    val id: String,
    private val api: SocialnetApi,
    private val call: CallSession,
    private val parent: CoroutineScope,
    private val end: (String) -> Unit,
) {
    private val scope = CoroutineScope(parent.coroutineContext + SupervisorJob(parent.coroutineContext[Job]))
    private val path = "/call-rooms/$id"
    private val client = call.key
    private var closed = false
    private var joined = false
    private var revision = -1L
    private var muteVersion = 0
    private var cameraVersion = 0
    // Any pending projection consent belongs to a specific room and audience.
    var presentationEpoch = 0L
        private set

    private fun invalidateProjection() {
        presentationEpoch++
        if (media.sharing) media.stopScreen()
    }
    private val media get() = checkNotNull(call.media)
    var mine by mutableStateOf<RoomMember?>(null)
        private set
    var host by mutableStateOf(false)
        private set
    var message by mutableStateOf("")
    var zone by mutableStateOf("")
        private set
    var people by mutableStateOf(emptyList<RoomMember>())
        private set
    var chat by mutableStateOf(emptyList<RoomMessage>())
        private set
    val peers = mutableStateMapOf<String, RoomPeer>()

    private suspend fun post(action: String, body: JSONObject = JSONObject()) =
        api.request("$path/action", body.put("client", client).put("action", action), allowOffline = false)

    suspend fun join() {
        // The basic Android participant never grants broadcast or recording consent.
        val body = JSONObject().put("mic", true).put("camera", call.video)
            .put("record_consent", false).put("broadcast_consent", false)
        val initial = withContext(NonCancellable) {
            val response = post("join", body)
            joined = true
            if (closed) runCatching { post("leave") }
            response
        }
        currentCoroutineContext().ensureActive()
        applyRoom(initial.getJSONObject("room"))
        if (closed) return
        call.connectedAt = SystemClock.elapsedRealtime()
        call.step = CallStep.Connected
        scope.launch {
            while (isActive && !closed) {
                withTimeoutOrNull(1_500L) { call.refresh.receive() }
                try {
                    val response = api.request("$path?client=$client", allowOffline = false)
                    applyRoom(response.getJSONObject("room"))
                } catch (e: CancellationException) {
                    throw e
                } catch (e: ApiFailure) {
                    if (e.status in listOf(401, 403, 404, 409)) end("Комната недоступна или звонок завершён")
                    else {
                        invalidateProjection()
                        call.interrupted = true
                    }
                } catch (_: java.io.IOException) {
                    invalidateProjection()
                    call.interrupted = true
                } catch (_: Exception) {
                    end("Не удалось обновить комнату. Микрофон и камера выключены.")
                }
            }
        }
    }

    private fun applyRoom(room: JSONObject) {
        val received = room.getLong("revision")
        if (closed || received < revision) return
        call.signalAt = SystemClock.elapsedRealtime()
        call.interrupted = false
        if (received == revision) return
        revision = received
        val participants = room.objectItems("people")
        val self = participants.firstOrNull { it.optString("client") == client && it.optLong("id") == call.owner }
        if (room.optBoolean("ended") || self == null || self.optBoolean("viewer")) {
            end("Участие в комнате завершено")
            return
        }
        val all = participants.map {
            RoomMember(it.getLong("id"), it.getString("client"), it.optString("name"), it.optInt("zone"),
                it.optBoolean("viewer"), it.optBoolean("mic"), it.optBoolean("camera"), it.optBoolean("hand"))
        }
        val me = all.single { it.client == client }
        if (mine?.zone != me.zone) {
            invalidateProjection()
            disconnectAll()
        }
        mine = me
        host = room.optLong("owner") == call.owner
        zone = room.objectItems("zones").find { it.optInt("id") == me.zone }?.optString("name").orEmpty()
        if (me.zone == 0 && (room.optString("recording").isNotEmpty() || room.optString("broadcast").isNotEmpty())) {
            end("В этой комнате началась запись или трансляция. Подключитесь через веб-версию после подтверждения согласия.")
            return
        }
        val partners = roomPartners(me, all)
        peers.keys.toList().filter { clientId -> partners.none { it.client == clientId } }
            .forEach { peers.remove(it)?.close() }
        people = partners
        if (self.optInt("mute_version") != muteVersion) {
            muteVersion = self.optInt("mute_version")
            if (!media.muted) media.mute()
            if (!media.muted) {
                end("Не удалось выключить микрофон")
                return
            }
            message = "Организатор выключил ваш микрофон"
        }
        if (self.optInt("camera_version") != cameraVersion) {
            cameraVersion = self.optInt("camera_version")
            val presenting = media.sharing
            invalidateProjection()
            if (media.cameraOn) media.toggleCamera()
            message = if (presenting) "Организатор остановил показ экрана" else "Организатор выключил вашу камеру"
        }
        chat = room.objectItems("chat").filter { it.optInt("zone") == me.zone }.map {
            RoomMessage(it.getLong("id"), it.optString("name"), it.optString("text"))
        }
        val signals = room.objectItems("signals").filter { it.optString("to") == client }
        for (person in partners) {
            val offerer = roomOfferer(client, person.client)
            val expected = if (offerer) "answer" else "offer"
            val signal = signals.find { it.optString("from") == person.client && it.optString("type") == expected }
            synchronize(person.client, offerer, signal)
        }
    }

    // Signalling jobs run independently so slow ICE gathering cannot delay heartbeat,
    // withdrawal of membership, or commands from the organizer.
    private fun synchronize(other: String, offerer: Boolean, signal: JSONObject?) {
        val now = SystemClock.elapsedRealtime()
        val previous = peers[other]
        val key = signal?.optString("key")
        if (previous != null && ((!offerer && key != null && key != previous.key) ||
                (offerer && previous.state != PeerConnectionState.CONNECTED && previous.retryAt <= now))) {
            peers.remove(other)?.close()
        }
        val existing = peers[other]
        if (existing == null && !offerer && key == null) return
        val peer = existing ?: run {
            val link = media.newLink { state ->
                peers[other]?.let {
                    it.state = state
                    if (state == PeerConnectionState.FAILED) it.retryAt = SystemClock.elapsedRealtime() + 3_000
                    if (state == PeerConnectionState.DISCONNECTED) it.retryAt = SystemClock.elapsedRealtime() + 15_000
                }
            }
            RoomPeer(if (offerer) UUID.randomUUID().toString() else checkNotNull(key), link).also { peers[other] = it }
        }
        if (peer.negotiated || peer.job?.isActive == true) return
        if (existing != null && (key != peer.key || !offerer)) return
        peer.job = scope.launch {
            try {
                if (existing == null) {
                    if (!offerer) peer.link.setRemote(checkNotNull(signal).getString("sdp"), true)
                    else if (!call.video) peer.link.receiveVideo()
                    val local = peer.link.localDescription()
                    ensureActive()
                    val body = JSONObject().put("to", other).put("type", if (offerer) "offer" else "answer")
                        .put("sdp", local).put("key", peer.key)
                    post("signal", body)
                    if (!offerer) peer.negotiated = true
                } else {
                    peer.link.setRemote(checkNotNull(signal).getString("sdp"), false)
                    peer.negotiated = true
                }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                // The next room poll checks access again and re-establishes only this link.
                if (peers[other] === peer) {
                    peers.remove(other)
                    peer.link.close()
                    message = "Восстанавливаем соединение с участником"
                }
            }
        }
    }

    private fun perform(action: String, body: JSONObject = JSONObject()) {
        if (!joined || closed) return
        scope.launch {
            try {
                post(action, body)
                if (action == "end") end("") else call.refresh.trySend(Unit)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                if (action == "media" && media.sharing) invalidateProjection()
                message = "Действие не выполнено. Проверьте связь и права доступа."
            }
        }
    }

    fun updateMedia() = perform("media", JSONObject().put("mic", !media.muted).put("camera", media.cameraOn || media.sharing))
    fun raiseHand() = perform("hand", JSONObject().put("value", mine?.hand != true))
    fun muteAll() { if (host) perform("mute") }
    fun endForAll() { if (host) perform("end") }
    suspend fun send(text: String, key: String) {
        require(joined && !closed)
        post("chat", JSONObject().put("text", text.trim()).put("key", key))
        call.refresh.trySend(Unit)
    }

    private fun disconnectAll() {
        peers.values.toList().forEach { it.close() }
        peers.clear()
    }

    fun close() {
        if (closed) return
        closed = true
        scope.cancel()
        disconnectAll()
        if (joined) parent.launch { runCatching { post("leave") } }
    }
}
