package com.socialnet.mobile

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.*
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import org.webrtc.*

private object WebRtcRuntime {
    private var initialized = false
    @Synchronized fun initialize(context: Context) {
        if (initialized) return
        PeerConnectionFactory.initialize(PeerConnectionFactory.InitializationOptions.builder(context)
            .setEnableInternalTracer(false).createInitializationOptions())
        initialized = true
    }
}

// Keep the native track independent of the Compose surface across configuration changes.
internal class CallVideo : VideoSink {
    private var renderer: VideoSink? = null
    @Synchronized fun attach(view: VideoSink) { renderer = view }
    @Synchronized fun detach(view: VideoSink) { if (renderer === view) renderer = null }
    @Synchronized override fun onFrame(frame: VideoFrame) { renderer?.onFrame(frame) }
}

internal class CallMediaProblem(message: String) : Exception(message)

internal class NativeRtc(
    private val context: Context,
    private val video: Boolean,
    private val changed: (PeerConnection.PeerConnectionState) -> Unit,
    private val problem: (String) -> Unit,
) {
    private val main = Handler(Looper.getMainLooper())
    private val manager = context.getSystemService(AudioManager::class.java)!!
    private var oldMode = manager.mode
    @Suppress("DEPRECATION") private val oldSpeaker = manager.isSpeakerphoneOn
    private var focused = false
    private val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
        .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
        .setOnAudioFocusChangeListener({ loss ->
            if (loss == AudioManager.AUDIOFOCUS_LOSS || loss == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT)
                later { problem("Звонок прерван другим приложением") }
        }, main).build()
    private var egl: EglBase? = null
    private var factory: PeerConnectionFactory? = null
    private var audioSource: AudioSource? = null
    private var audio: AudioTrack? = null
    private var videoSource: VideoSource? = null
    private var camera: CameraVideoCapturer? = null
    private var helper: SurfaceTextureHelper? = null
    private var local: VideoTrack? = null
    private var direct: RtcLink? = null
    private var servers = emptyList<PeerConnection.IceServer>()
    private var closed = false
    val preview = CallVideo()
    val remote: CallVideo get() = checkNotNull(direct).remote
    val hasRemote: Boolean get() = direct?.hasRemote == true
    var front by mutableStateOf(true)
        private set
    var muted by mutableStateOf(false)
        private set
    var cameraOn by mutableStateOf(video)
        private set
    var speaker by mutableStateOf(false)
        private set
    val eglContext: EglBase.Context? get() = egl?.eglBaseContext

    private fun later(action: () -> Unit) { main.post { if (!closed) action() } }

    fun newLink(onState: (PeerConnection.PeerConnectionState) -> Unit): RtcLink {
        check(!closed)
        val link = RtcLink(checkNotNull(factory), servers, egl != null, onState)
        try {
            link.attach(checkNotNull(audio), local)
            return link
        } catch (e: Exception) {
            link.close()
            throw e
        }
    }

    fun prepare(config: JSONObject, room: Boolean = false) {
        WebRtcRuntime.initialize(context)
        servers = config.objectItems("ice_servers").map { server ->
            PeerConnection.IceServer.builder(server.getString("urls"))
                .setUsername(server.optString("username")).setPassword(server.optString("credential"))
                .createIceServer()
        }
        if (manager.requestAudioFocus(focus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED)
            throw CallMediaProblem("Аудиоустройство занято")
        focused = true
        manager.mode = AudioManager.MODE_IN_COMMUNICATION
        if (video) route(true)
        val builder = PeerConnectionFactory.builder()
        if (video || room) {
            val root = EglBase.create().also { egl = it }
            builder.setVideoEncoderFactory(DefaultVideoEncoderFactory(root.eglBaseContext, true, true))
                .setVideoDecoderFactory(DefaultVideoDecoderFactory(root.eglBaseContext))
        }
        val sdk = builder.createPeerConnectionFactory().also { factory = it }
        val source = sdk.createAudioSource(MediaConstraints()).also { audioSource = it }
        audio = sdk.createAudioTrack("mic", source)
        if (video) {
            val devices: CameraEnumerator =
                if (Camera2Enumerator.isSupported(context)) Camera2Enumerator(context) else Camera1Enumerator()
            val name = devices.deviceNames.firstOrNull { devices.isFrontFacing(it) } ?: devices.deviceNames.firstOrNull()
                ?: throw CallMediaProblem("Камера не найдена")
            front = devices.isFrontFacing(name)
            val capturer = devices.createCapturer(name, object : CameraVideoCapturer.CameraEventsHandler {
                override fun onCameraError(message: String) = later { problem("Не удалось открыть камеру") }
                override fun onCameraDisconnected() = later { if (cameraOn) problem("Камера отключилась") }
                override fun onCameraFreezed(message: String) = later { problem("Камера не отвечает") }
                override fun onCameraOpening(name: String) {}
                override fun onFirstFrameAvailable() {}
                override fun onCameraClosed() {}
            }) ?: throw CallMediaProblem("Не удалось открыть камеру")
            camera = capturer
            val texture = SurfaceTextureHelper.create("SocialNetCall", eglContext)
                ?: throw CallMediaProblem("Не удалось подготовить видео")
            helper = texture
            val input = sdk.createVideoSource(false).also { videoSource = it }
            capturer.initialize(texture, context, input.capturerObserver)
            val track = sdk.createVideoTrack("camera", input).also { local = it }
            track.addSink(preview)
            capturer.startCapture(960, 540, 24)
        }
        if (!room) direct = newLink(changed)
    }

    suspend fun setRemote(sdp: String, offer: Boolean) = checkNotNull(direct).setRemote(sdp, offer)
    suspend fun localDescription() = checkNotNull(direct).localDescription()

    fun mute() { if (audio?.setEnabled(muted) == true) muted = !muted }
    var sharing by mutableStateOf(false)
        private set
    private var display: ScreenCapturerAndroid? = null
    private var displayHelper: SurfaceTextureHelper? = null
    private var displayCall: String? = null
    private var displayStopped: (() -> Unit)? = null

    // Replace the source on the negotiated video track. Each start consumes a new
    // system grant. Camera stays off after a stop, even if Android revokes access.
    fun shareScreen(id: String, grant: android.content.Intent, onStopped: () -> Unit = {}): Boolean {
        val source = videoSource ?: return false
        if (closed || display != null || !CallMediaService.projection(id, true)) return false
        displayCall = id
        displayStopped = onStopped
        return try {
            if (cameraOn) toggleCamera()
            val texture = checkNotNull(SurfaceTextureHelper.create("SocialNetDisplay", eglContext))
            displayHelper = texture
            val capture = ScreenCapturerAndroid(grant, object : android.media.projection.MediaProjection.Callback() {
                override fun onStop() {
                    main.post { if (displayHelper === texture) stopScreen() }
                }
            })
            display = capture
            capture.initialize(texture, context, source.capturerObserver)
            val size = context.resources.displayMetrics
            val scale = minOf(1f, 1280f / maxOf(size.widthPixels, size.heightPixels))
            capture.startCapture((size.widthPixels * scale).toInt().coerceAtLeast(2),
                (size.heightPixels * scale).toInt().coerceAtLeast(2), 15)
            check(local?.setEnabled(true) == true)
            sharing = true
            true
        } catch (_: Exception) {
            stopScreen()
            false
        }
    }

    fun stopScreen() {
        val id = displayCall ?: return
        displayCall = null
        sharing = false
        val old = display
        display = null
        runCatching { local?.setEnabled(false) }
        runCatching { old?.stopCapture() }
        runCatching { old?.dispose() }
        runCatching { displayHelper?.dispose() }
        displayHelper = null
        CallMediaService.projection(id, false)
        val notify = displayStopped
        displayStopped = null
        if (!closed) notify?.invoke()
    }

    fun toggleCamera() {
        if (sharing) return
        if (cameraOn) {
            local?.setEnabled(false)
            cameraOn = false
            camera?.stopCapture()
        } else {
            camera?.startCapture(960, 540, 24)
            local?.setEnabled(true)
            cameraOn = true
        }
    }
    fun switchCamera() {
        camera?.switchCamera(object : CameraVideoCapturer.CameraSwitchHandler {
            override fun onCameraSwitchDone(isFront: Boolean) = later { front = isFront }
            override fun onCameraSwitchError(error: String) = later {
                android.widget.Toast.makeText(context, "Другая камера недоступна", android.widget.Toast.LENGTH_SHORT).show()
            }
        })
    }

    @Suppress("DEPRECATION")
    fun route(loud: Boolean) {
        if (Build.VERSION.SDK_INT >= 31) {
            if (!loud) manager.clearCommunicationDevice()
            else {
                val device = manager.availableCommunicationDevices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
                if (device == null || !manager.setCommunicationDevice(device)) return
            }
        } else manager.isSpeakerphoneOn = loud
        speaker = loud
    }

    @Suppress("DEPRECATION")
    fun close() {
        if (closed) return
        closed = true
        stopScreen()
        runCatching { local?.setEnabled(false) }
        runCatching { audio?.setEnabled(false) }
        direct?.close()
        runCatching { camera?.stopCapture() }
        runCatching { camera?.dispose() }
        runCatching { local?.dispose() }
        runCatching { audio?.dispose() }
        runCatching { videoSource?.dispose() }
        runCatching { audioSource?.dispose() }
        runCatching { helper?.dispose() }
        runCatching { factory?.dispose() }
        runCatching { egl?.release() }
        egl = null
        if (focused) {
            runCatching {
                if (Build.VERSION.SDK_INT >= 31) manager.clearCommunicationDevice()
                else manager.isSpeakerphoneOn = oldSpeaker
            }
            runCatching { manager.mode = oldMode }
            manager.abandonAudioFocusRequest(focus)
        }
    }
}

// Each participant gets an independent ICE and SDP exchange. A room shares one
// microphone, one camera, one audio device and one factory across these links.
internal class RtcLink(
    sdk: PeerConnectionFactory,
    servers: List<PeerConnection.IceServer>,
    private val video: Boolean,
    private val changed: (PeerConnection.PeerConnectionState) -> Unit,
) {
    private val main = Handler(Looper.getMainLooper())
    private val gathered = CompletableDeferred<Unit>()
    private var closed = false
    private val peer: PeerConnection
    val remote = CallVideo()
    var hasRemote by mutableStateOf(false)
        private set

    // Never call close/dispose synchronously from libwebrtc signalling callbacks.
    private fun later(action: () -> Unit) { main.post { if (!closed) action() } }
    private val observer = object : PeerConnection.Observer {
        override fun onConnectionChange(state: PeerConnection.PeerConnectionState) = later { changed(state) }
        override fun onIceGatheringChange(state: PeerConnection.IceGatheringState) {
            if (state == PeerConnection.IceGatheringState.COMPLETE) gathered.complete(Unit)
        }
        override fun onAddTrack(receiver: RtpReceiver, streams: Array<MediaStream>) {
            val track = receiver.track() as? VideoTrack ?: return
            if (!video) return
            track.addSink(remote)
            later { hasRemote = true }
        }
        override fun onSignalingChange(state: PeerConnection.SignalingState) {}
        override fun onIceConnectionChange(state: PeerConnection.IceConnectionState) {}
        override fun onIceConnectionReceivingChange(receiving: Boolean) {}
        override fun onIceCandidate(candidate: IceCandidate) {}
        override fun onIceCandidatesRemoved(candidates: Array<IceCandidate>) {}
        override fun onAddStream(stream: MediaStream) {}
        override fun onRemoveStream(stream: MediaStream) {}
        override fun onDataChannel(channel: DataChannel) {}
        override fun onRenegotiationNeeded() {}
    }

    init {
        val options = PeerConnection.RTCConfiguration(servers).apply {
            sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
        }
        val pc = sdk.createPeerConnection(options, observer) ?: throw CallMediaProblem("Не удалось начать WebRTC-соединение")
        peer = pc
    }

    fun attach(mic: AudioTrack, camera: VideoTrack?) {
        peer.addTrack(mic, listOf("socialnet"))
        if (camera != null) peer.addTrack(camera, listOf("socialnet"))
    }

    fun receiveVideo() {
        peer.addTransceiver(MediaStreamTrack.MediaType.MEDIA_TYPE_VIDEO,
            RtpTransceiver.RtpTransceiverInit(RtpTransceiver.RtpTransceiverDirection.RECV_ONLY))
    }

    private suspend fun description(set: (SdpObserver) -> Unit) {
        val result = CompletableDeferred<Boolean>()
        set(object : SdpObserver {
            override fun onCreateSuccess(sdp: SessionDescription) {}
            override fun onSetSuccess() { result.complete(true) }
            override fun onCreateFailure(reason: String) { result.complete(false) }
            override fun onSetFailure(reason: String) { result.complete(false) }
        })
        if (withTimeoutOrNull(12_000) { result.await() } != true)
            throw CallMediaProblem("Устройства не согласовали параметры звонка")
    }

    suspend fun setRemote(sdp: String, offer: Boolean) {
        if (!validCallSdp(sdp)) throw CallMediaProblem("Получены неверные параметры звонка")
        val type = if (offer) SessionDescription.Type.OFFER else SessionDescription.Type.ANSWER
        description { peer.setRemoteDescription(it, SessionDescription(type, sdp)) }
    }

    suspend fun localDescription(): String {
        val pc = peer
        // The server accepts one complete SDP per side and has no trickle ICE route.
        description { pc.setLocalDescription(it) }
        if (withTimeoutOrNull(16_000) { gathered.await() } == null)
            throw CallMediaProblem("Нет маршрута до собеседника. Проверьте сеть и настройки TURN.")
        return pc.localDescription?.description?.takeIf(::validCallSdp)
            ?: throw CallMediaProblem("Не удалось подготовить звонок")
    }

    fun close() {
        if (closed) return
        closed = true
        runCatching { peer.close() }
        runCatching { peer.dispose() }
    }
}
