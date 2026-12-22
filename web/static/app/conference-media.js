// Camera processing and recording stay in the browser. No camera frames are uploaded to an AI service.
import { FaceOverlay } from "./face-overlay.js";
export class ConferenceMedia {
    name;
    report;
    screenEnded;
    canvas = document.createElement("canvas");
    stream;
    face = new FaceOverlay("/static/call-effects/face-worker.js", message => this.faceMessage(message));
    faceMessage = (message) => this.report(message);
    ctx;
    audio = new AudioContext();
    output;
    gain;
    microphone = null;
    microphoneNode = null;
    micID = "";
    cameraOperation = 0;
    microphoneOperation = 0;
    camera = null;
    screen = null;
    screenSource = null;
    video = document.createElement("video");
    screenVideo = document.createElement("video");
    timer = 0;
    dead = false;
    analyser;
    bins = new Uint8Array(32);
    worker = null;
    segmenting = false;
    mask = null;
    scratch = document.createElement("canvas");
    image = null;
    effect = "none";
    mirror = true;
    mic = true;
    cameraOn = false;
    screenOn = false;
    constructor(name, report, screenEnded) {
        this.name = name;
        this.report = report;
        this.screenEnded = screenEnded;
        this.canvas.width = 960;
        this.canvas.height = 540;
        this.ctx = this.canvas.getContext("2d");
        this.scratch.width = 960;
        this.scratch.height = 540;
        this.output = this.audio.createMediaStreamDestination();
        this.gain = this.audio.createGain();
        this.gain.connect(this.output);
        this.analyser = this.audio.createAnalyser();
        this.analyser.fftSize = 64;
        this.gain.connect(this.analyser);
        this.video.muted = true;
        this.video.playsInline = true;
        this.screenVideo.muted = true;
        this.screenVideo.playsInline = true;
        this.stream = new MediaStream([...this.canvas.captureStream(24).getVideoTracks(), ...this.output.stream.getAudioTracks()]);
        this.draw();
    }
    async start(camera, micID = "", cameraID = "", micEnabled = true) {
        this.mic = micEnabled;
        this.micID = micID;
        this.gain.gain.value = micEnabled ? 1 : 0;
        await this.audio.resume();
        if (micEnabled)
            await this.setMicrophone(micID);
        if (camera)
            await this.setCamera(true, cameraID);
    }
    async setMicrophone(id) {
        this.micID = id;
        if (!this.mic)
            return;
        const operation = ++this.microphoneOperation;
        const media = await navigator.mediaDevices.getUserMedia({ audio: id ? { deviceId: { exact: id }, echoCancellation: true } : true });
        if (this.dead || operation !== this.microphoneOperation) {
            media.getTracks().forEach(t => t.stop());
            return;
        }
        this.microphoneNode?.disconnect();
        this.microphone?.getTracks().forEach(t => t.stop());
        this.microphone = media;
        media.getAudioTracks().forEach(t => t.enabled = this.mic);
        this.microphoneNode = this.audio.createMediaStreamSource(media);
        this.microphoneNode.connect(this.gain);
    }
    async setMic(value) { this.mic = value; this.gain.gain.value = value ? 1 : 0; if (value) {
        try {
            if (!this.microphone)
                await this.setMicrophone(this.micID);
        }
        catch (e) {
            this.mic = false;
            this.gain.gain.value = 0;
            throw e;
        }
    }
    else {
        this.microphoneOperation++;
        this.microphoneNode?.disconnect();
        this.microphoneNode = null;
        this.microphone?.getTracks().forEach(t => t.stop());
        this.microphone = null;
    } }
    async setCamera(value, id = "") {
        this.face.reset();
        const operation = ++this.cameraOperation;
        if (!value) {
            this.cameraOn = false;
            this.camera?.getTracks().forEach(t => t.stop());
            this.camera = null;
            this.video.srcObject = null;
            return;
        }
        const media = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 960 }, height: { ideal: 540 }, ...(id ? { deviceId: { exact: id } } : {}) } });
        if (this.dead || operation !== this.cameraOperation) {
            media.getTracks().forEach(t => t.stop());
            return;
        }
        this.camera?.getTracks().forEach(t => t.stop());
        this.camera = media;
        this.video.srcObject = media;
        await this.video.play();
        this.cameraOn = true;
    }
    async share() {
        if (this.screenOn) {
            this.stopShare();
            return;
        }
        // Called directly from a user click, before awaiting any network requests.
        const media = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
        if (this.dead) {
            media.getTracks().forEach(t => t.stop());
            return;
        }
        this.face.reset();
        this.screen = media;
        this.screenVideo.srcObject = media;
        await this.screenVideo.play();
        this.screenOn = true;
        if (media.getAudioTracks().length) {
            this.screenSource = this.audio.createMediaStreamSource(media);
            this.screenSource.connect(this.output);
        }
        media.getVideoTracks()[0].onended = () => { this.stopShare(); this.screenEnded(); };
    }
    stopShare() { this.screenOn = false; this.screenSource?.disconnect(); this.screenSource = null; this.screen?.getTracks().forEach(t => { t.onended = null; t.stop(); }); this.screen = null; this.screenVideo.srcObject = null; }
    async background(file) {
        if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 8 * 1024 * 1024)
            throw new Error("Выберите JPG, PNG или WebP до 8 МБ");
        const url = URL.createObjectURL(file);
        try {
            const image = new Image();
            image.src = url;
            await image.decode();
            this.image = image;
            this.setEffect("image");
        }
        finally {
            URL.revokeObjectURL(url);
        }
    }
    setEffect(effect) {
        if (effect === "image" && !this.image)
            throw new Error("Сначала выберите изображение фона");
        if (effect === "avatar")
            this.face.reset();
        this.effect = effect;
        if ((effect === "blur" || effect === "image") && !this.worker) {
            const worker = new Worker("/static/call-effects/segment-worker.js");
            this.worker = worker;
            worker.onmessage = e => { this.segmenting = false; if (e.data.error) {
                this.report("Размытие фона недоступно: " + e.data.error);
                this.effect = "none";
                worker.terminate();
                this.worker = null;
                return;
            } ; if (!this.mask)
                this.report("Виртуальный фон включён: обработка на устройстве"); this.mask?.close(); this.mask = e.data.mask; };
            worker.onerror = () => { this.report("Не удалось загрузить обработку фона"); this.effect = "none"; this.segmenting = false; worker.terminate(); this.worker = null; };
        }
    }
    fit(ctx, image, w = 960, h = 540) { ctx.drawImage(image, 0, 0, w, h); }
    draw = () => {
        if (this.dead)
            return;
        const c = this.ctx;
        c.fillStyle = "#172129";
        c.fillRect(0, 0, 960, 540);
        if (this.screenOn) {
            if (this.screenVideo.readyState >= 2)
                this.fit(c, this.screenVideo);
        }
        else if (this.effect === "avatar") {
            this.analyser.getByteFrequencyData(this.bins);
            const level = this.bins.reduce((a, b) => a + b, 0) / this.bins.length / 255;
            c.fillStyle = "#83a9ff";
            c.beginPath();
            c.arc(480, 260, 132, 0, Math.PI * 2);
            c.fill();
            c.fillStyle = "#152640";
            for (const x of [435, 525]) {
                c.beginPath();
                c.ellipse(x, 235, 12, 17, 0, 0, Math.PI * 2);
                c.fill();
            }
            c.beginPath();
            c.ellipse(480, 300, 38, 5 + level * 60, 0, 0, Math.PI * 2);
            c.fill();
            c.fillStyle = "#fff";
            c.font = "24px sans-serif";
            c.textAlign = "center";
            c.fillText(this.name, 480, 450);
        }
        else if (this.cameraOn && this.video.readyState >= 2) {
            c.save();
            if (this.mirror) {
                c.translate(960, 0);
                c.scale(-1, 1);
            }
            if ((this.effect === "blur" || this.effect === "image") && this.mask) {
                if (this.effect === "image" && this.image)
                    this.fit(c, this.image);
                else {
                    c.filter = "blur(18px)";
                    c.drawImage(this.video, -24, -24, 1008, 588);
                    c.filter = "none";
                }
                const s = this.scratch.getContext("2d");
                s.clearRect(0, 0, 960, 540);
                s.globalCompositeOperation = "source-over";
                this.fit(s, this.video);
                s.globalCompositeOperation = "destination-in";
                this.fit(s, this.mask);
                s.globalCompositeOperation = "source-over";
                this.fit(c, this.scratch);
            }
            else
                this.fit(c, this.video);
            this.face.draw(c, this.video);
            c.restore();
            if (this.worker && !this.segmenting && (this.effect === "blur" || this.effect === "image")) {
                this.segmenting = true;
                createImageBitmap(this.video, { resizeWidth: 256, resizeHeight: 144 }).then(frame => { if (this.worker && !this.dead)
                    this.worker.postMessage({ frame }, [frame]);
                else
                    frame.close(); }, () => { this.segmenting = false; });
            }
        }
        else {
            c.fillStyle = "#314450";
            c.beginPath();
            c.arc(480, 245, 95, 0, Math.PI * 2);
            c.fill();
            c.fillStyle = "#fff";
            c.textAlign = "center";
            c.font = "64px sans-serif";
            c.fillText(this.name.slice(0, 1).toUpperCase(), 480, 268);
            c.font = "24px sans-serif";
            c.fillText(this.name, 480, 400);
        }
        this.timer = window.setTimeout(this.draw, 1000 / 24);
    };
    stop() { this.face.reset(); this.dead = true; clearTimeout(this.timer); this.worker?.terminate(); this.worker = null; this.mask?.close(); this.stopShare(); this.camera?.getTracks().forEach(t => t.stop()); this.microphone?.getTracks().forEach(t => t.stop()); this.stream.getTracks().forEach(t => t.stop()); this.video.srcObject = null; void this.audio.close(); }
}
// A single composed stream is used for local recording and private broadcast viewers.
export class ConferenceMix {
    stream;
    canvas = document.createElement("canvas");
    audio = new AudioContext();
    dest = this.audio.createMediaStreamDestination();
    sources = new Map();
    timer = 0;
    recorder = null;
    chunks = [];
    size = 0;
    started = 0;
    constructor() { this.canvas.width = 1280; this.canvas.height = 720; this.stream = new MediaStream([...this.canvas.captureStream(24).getVideoTracks(), ...this.dest.stream.getAudioTracks()]); this.paint(); void this.audio.resume(); }
    update(items) {
        for (const [id, s] of this.sources)
            if (!items.some(i => i.id === id && i.stream === s.stream)) {
                s.audio?.disconnect();
                s.video.srcObject = null;
                this.sources.delete(id);
            }
        for (const item of items)
            if (!this.sources.has(item.id)) {
                const video = document.createElement("video");
                video.muted = true;
                video.playsInline = true;
                video.srcObject = item.stream;
                void video.play().catch(() => { });
                const audio = item.stream.getAudioTracks().length ? this.audio.createMediaStreamSource(item.stream) : null;
                audio?.connect(this.dest);
                this.sources.set(item.id, { video, audio, name: item.name, stream: item.stream });
            }
        // ontrack can add audio after the MediaStream was first shown in the grid.
        for (const source of this.sources.values())
            if (!source.audio && source.stream.getAudioTracks().length) {
                source.audio = this.audio.createMediaStreamSource(source.stream);
                source.audio.connect(this.dest);
            }
    }
    paint = () => { const c = this.canvas.getContext("2d"); c.fillStyle = "#111820"; c.fillRect(0, 0, 1280, 720); const all = [...this.sources.values()]; const cols = Math.ceil(Math.sqrt(Math.max(1, all.length))), rows = Math.ceil(all.length / cols) || 1, w = 1280 / cols, h = 720 / rows; all.forEach((s, i) => { const x = i % cols * w, y = Math.floor(i / cols) * h; if (s.video.readyState >= 2)
        c.drawImage(s.video, x, y, w, h); c.fillStyle = "rgba(0,0,0,.65)"; c.fillRect(x, y + h - 36, w, 36); c.fillStyle = "white"; c.font = "20px sans-serif"; c.fillText(s.name, x + 12, y + h - 12); }); this.timer = window.setTimeout(this.paint, 1000 / 24); };
    record(done, limit) {
        if (this.recorder)
            return;
        const mime = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find(m => MediaRecorder.isTypeSupported(m));
        if (!mime)
            throw new Error("Браузер не поддерживает запись звонка");
        this.chunks = [];
        this.size = 0;
        this.started = Date.now();
        const rec = new MediaRecorder(this.stream, { mimeType: mime, videoBitsPerSecond: 1800000 });
        this.recorder = rec;
        rec.ondataavailable = e => { if (e.data.size) {
            this.chunks.push(e.data);
            this.size += e.data.size;
        } ; if (this.size >= 256 * 1024 * 1024 || Date.now() - this.started >= 30 * 60 * 1000) {
            this.stopRecord();
            limit();
        } };
        rec.onstop = () => { const blob = new Blob(this.chunks, { type: rec.mimeType }); this.chunks = []; this.recorder = null; done(blob); };
        rec.start(1000);
    }
    stopRecord() { if (this.recorder && this.recorder.state !== "inactive")
        this.recorder.stop(); }
    stop() { this.stopRecord(); clearTimeout(this.timer); for (const s of this.sources.values()) {
        s.audio?.disconnect();
        s.video.srcObject = null;
    } this.sources.clear(); this.stream.getTracks().forEach(t => t.stop()); void this.audio.close(); }
}
