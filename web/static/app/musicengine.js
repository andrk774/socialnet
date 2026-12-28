// Use a gated, smoothed RMS estimate before the compressor. The user's
// volume and the transition envelope must never be counteracted by gain.
export function musicLevel(rms) {
    if (!Number.isFinite(rms) || rms < .005)
        return null;
    return Math.min(2, Math.max(.25, .125 / rms));
}
export function fadeLevels(progress) {
    const phase = Math.min(1, Math.max(0, progress)) * Math.PI / 2;
    return [Math.cos(phase), Math.sin(phase)];
}
export class MusicEngine {
    current = null;
    incoming = null;
    leveling = false;
    volume = 1;
    crossfade = 0;
    repeatTrack = false;
    sleepUntil = 0;
    eq = [0, 0, 0];
    eqEnabled = false;
    next = null;
    nextAction = () => { };
    state = { paused: true, elapsed: 0, length: 0, status: "paused", message: "" };
    onState = () => { };
    onAudio = () => { };
    onHeard = () => { };
    onListen = () => { };
    context = null;
    fadeStart = 0;
    fadeSeconds = 0;
    fadePending = false;
    generation = 0;
    timer;
    constructor() { this.timer = setInterval(() => this.tick(), 200); }
    emit(patch = {}) { this.state = { ...this.state, ...patch }; this.onState({ ...this.state }); }
    stop(channel) { if (!channel)
        return; channel.audio.onended = null; channel.audio.onpause = null; channel.audio.onplay = null; channel.audio.ontimeupdate = null; channel.audio.onerror = null; channel.audio.pause(); channel.audio.removeAttribute("src"); channel.audio.load(); channel.source?.disconnect(); channel.filters.forEach(x => x.disconnect()); channel.preamp?.disconnect(); channel.compressor?.disconnect(); channel.meter?.node.disconnect(); channel.meter?.gain.disconnect(); }
    cancelFade() { this.generation++; this.stop(this.incoming); this.incoming = null; this.fadePending = false; if (this.current) {
        this.current.gain = 1;
        this.current.audio.volume = this.volume;
    } }
    connectEQ(c, visual = false) {
        if (c.source || (!this.eqEnabled && !this.leveling && !visual))
            return;
        const url = new URL(c.track.url, location.href);
        if (url.protocol !== "blob:" && url.origin !== location.origin)
            return;
        this.context ??= new AudioContext();
        c.source = this.context.createMediaElementSource(c.audio);
        c.filters = [160, 1000, 6000].map((f, i) => { const node = this.context.createBiquadFilter(); node.type = i === 0 ? "lowshelf" : i === 2 ? "highshelf" : "peaking"; node.frequency.value = f; node.Q.value = .7; return node; });
        c.preamp = this.context.createGain();
        let node = c.source;
        for (const filter of c.filters) {
            node.connect(filter);
            node = filter;
        }
        node.connect(c.preamp);
        c.compressor = this.context.createDynamicsCompressor();
        c.compressor.threshold.value = -18;
        c.compressor.knee.value = 12;
        c.compressor.ratio.value = 3;
        c.compressor.attack.value = .008;
        c.compressor.release.value = .25;
        this.routeOutput(c);
        this.applyEQ(c);
    }
    // Tap the current source in parallel, leaving EQ and leveling independent.
    spectrum() {
        const c = this.current;
        if (!c)
            return null;
        this.connectEQ(c, true);
        if (!c.source || !this.context)
            return null;
        void this.context.resume().catch(() => { });
        const analyser = this.context.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = .76;
        const source = c.source;
        source.connect(analyser);
        return { analyser, close: () => { try {
                source.disconnect(analyser);
            }
            catch { /* Track already released. */ } analyser.disconnect(); } };
    }
    routeOutput(c) {
        if (!c.preamp || !this.context || !c.compressor)
            return;
        c.preamp.disconnect();
        c.compressor.disconnect();
        c.meter?.node.disconnect();
        c.meter?.gain.disconnect();
        if (this.leveling) {
            const node = this.context.createAnalyser(), gain = this.context.createGain();
            node.fftSize = 4096;
            c.meter = { node, gain, data: new Float32Array(node.fftSize), power: 0, last: 0 };
            c.preamp.connect(node).connect(gain).connect(c.compressor).connect(this.context.destination);
        }
        else {
            c.meter = undefined;
            c.preamp.connect(this.context.destination);
        }
    }
    normalize(c, now) {
        const m = c.meter;
        if (!m || !this.context || c.audio.paused || c.audio.seeking || now - m.last < 175 || c.audio.volume < .01)
            return;
        m.last = now;
        m.node.getFloatTimeDomainData(m.data);
        let power = 0;
        for (const sample of m.data)
            power += sample * sample;
        power /= m.data.length * c.audio.volume * c.audio.volume;
        // Do not amplify silence. Estimate the sustained level over several seconds
        // and approach the target slowly, leaving sharp peaks to the compressor.
        if (musicLevel(Math.sqrt(power)) === null)
            return;
        m.power = m.power ? m.power * .94 + power * .06 : power;
        const gain = musicLevel(Math.sqrt(m.power));
        if (gain !== null)
            m.gain.gain.setTargetAtTime(gain, this.context.currentTime, gain < 1 ? .35 : 1.5);
    }
    setLeveling(on) {
        this.leveling = on;
        try {
            for (const c of [this.current, this.incoming])
                if (c) {
                    this.connectEQ(c);
                    this.routeOutput(c);
                }
            void this.context?.resume().catch(() => { });
        }
        catch {
            this.leveling = false;
            for (const c of [this.current, this.incoming])
                if (c)
                    this.routeOutput(c);
            this.emit({ message: "Выравнивание громкости недоступно в этом браузере." });
        }
        return this.leveling;
    }
    applyEQ(c) { c.filters.forEach((f, i) => { f.gain.value = this.eqEnabled ? this.eq[i] : 0; }); if (c.preamp)
        c.preamp.gain.value = this.eqEnabled ? Math.pow(10, -Math.max(0, ...this.eq) / 20) : 1; }
    setEQ(enabled, gains) { this.eqEnabled = enabled; this.eq = gains.map(x => Math.max(-12, Math.min(12, x))); try {
        for (const c of [this.current, this.incoming])
            if (c) {
                this.connectEQ(c);
                this.applyEQ(c);
            }
        void this.context?.resume().catch(() => { });
    }
    catch {
        this.eqEnabled = false;
        for (const c of [this.current, this.incoming])
            if (c)
                this.applyEQ(c);
        this.emit({ message: "Эквалайзер недоступен в этом браузере." });
    } }
    create(track, gain, at = 0) {
        const audio = new Audio();
        audio.preload = "auto";
        audio.src = track.url;
        audio.volume = this.volume * gain;
        if (typeof window !== "undefined")
            window.snActivityMusic?.(audio, track.id, track.artist, track.title);
        const c = { track, audio, filters: [], compressor: null, preamp: null, source: null, gain, listened: 0, last: 0, reported: false };
        try {
            this.connectEQ(c);
        }
        catch {
            this.eqEnabled = false;
        }
        audio.onloadedmetadata = () => { if (at > 0 && Number.isFinite(audio.duration))
            audio.currentTime = Math.min(at, Math.max(0, audio.duration - .05)); if (this.current === c)
            this.emit({ length: Number.isFinite(audio.duration) ? audio.duration : track.duration_sec, status: audio.paused ? "paused" : "playing" }); };
        audio.onplay = () => { c.last = 0; void this.context?.resume().catch(() => { }); if (this.current === c) {
            this.onHeard(track);
            this.emit({ paused: false, status: "playing", message: "" });
        } };
        audio.onpause = () => { c.last = 0; if (this.current === c) {
            if (!audio.ended)
                this.cancelFade();
            this.emit({ paused: true, status: "paused", elapsed: audio.currentTime });
        } };
        audio.onwaiting = () => { c.last = 0; if (this.current === c)
            this.emit({ status: "loading" }); };
        audio.onplaying = () => { if (this.current === c)
            this.emit({ status: "playing" }); };
        audio.onseeking = () => { c.last = 0; if (this.current === c)
            this.cancelFade(); };
        audio.ontimeupdate = () => this.tick();
        audio.onerror = () => { if (this.current === c) {
            this.cancelFade();
            this.emit({ paused: audio.paused, status: "error", message: "Не удалось загрузить трек. Проверьте сеть и повторите попытку." });
        }
        else if (this.incoming === c)
            this.cancelFade(); };
        audio.onended = () => { if (this.current !== c)
            return; if (this.sleepUntil === -1) {
            this.sleepUntil = 0;
            this.cancelFade();
            this.emit({ paused: true, status: "paused", elapsed: audio.duration, message: "Таймер сна остановил музыку." });
            return;
        } if (this.repeatTrack) {
            audio.currentTime = 0;
            void audio.play().catch(() => { });
            return;
        } if (this.next)
            this.nextAction();
        else {
            this.cancelFade();
            this.emit({ paused: true, status: "paused", elapsed: audio.duration });
        } };
        return c;
    }
    begin(track, autoplay = true, at = 0, force = false) {
        if (!force && this.current?.track.id === track.id && this.current.track.url === track.url)
            return;
        const ready = !this.fadePending && this.incoming?.track.id === track.id ? this.incoming : null;
        const old = this.current;
        if (ready) {
            this.incoming = null;
            this.generation++;
            this.fadePending = false;
            this.current = ready;
            ready.gain = 1;
            ready.audio.volume = this.volume;
        }
        else {
            this.cancelFade();
            this.current = this.create(track, 1, at);
        }
        this.stop(old);
        this.onAudio(this.current.audio);
        this.emit({ paused: !autoplay, elapsed: ready?.audio.currentTime || at, length: track.duration_sec, status: autoplay ? "loading" : "paused", message: "" });
        if (autoplay) {
            void this.context?.resume().catch(() => { });
            void this.current.audio.play().then(() => { if (ready) {
                this.onHeard(track);
                this.emit({ paused: false, status: "playing" });
            } }).catch(error => { if (error?.name !== "AbortError")
                this.emit({ paused: true, status: "paused", message: "Нажмите воспроизведение, чтобы продолжить." }); });
        }
    }
    configure(next, action, volume, crossfade, repeatTrack) {
        if (this.incoming?.track.id !== next?.id || crossfade === 0 || repeatTrack)
            this.cancelFade();
        this.next = next;
        this.nextAction = action;
        this.volume = Math.max(0, Math.min(1, volume));
        this.crossfade = crossfade;
        this.repeatTrack = repeatTrack;
        for (const c of [this.current, this.incoming])
            if (c)
                c.audio.volume = this.volume * c.gain;
    }
    toggle() { if (!this.current)
        return; void this.context?.resume().catch(() => { }); if (this.current.audio.paused) {
        void this.current.audio.play().catch(() => this.emit({ message: "Не удалось начать воспроизведение. Повторите попытку." }));
    }
    else {
        this.cancelFade();
        this.current.audio.pause();
    } }
    seek(time) { if (!this.current)
        return; this.cancelFade(); const d = this.current.audio.duration; if (Number.isFinite(d)) {
        this.current.audio.currentTime = Math.max(0, Math.min(time, d));
        this.emit({ elapsed: this.current.audio.currentTime });
    } }
    setSleep(minutes) { if (minutes === -1) {
        this.cancelFade();
        this.sleepUntil = -1;
        return;
    } this.sleepUntil = minutes > 0 ? Date.now() + minutes * 60000 : 0; }
    tick() {
        const c = this.current;
        if (!c)
            return;
        if (this.sleepUntil > 0 && Date.now() >= this.sleepUntil) {
            this.sleepUntil = 0;
            this.cancelFade();
            c.audio.pause();
            this.emit({ message: "Таймер сна остановил музыку." });
            return;
        }
        if (c.audio.paused) {
            c.last = 0;
            if (Math.abs(this.state.elapsed - c.audio.currentTime) > .05)
                this.emit({ elapsed: c.audio.currentTime });
            return;
        }
        const now = performance.now(), d = c.audio.duration, t = c.audio.currentTime;
        if (this.leveling) {
            this.normalize(c, now);
            if (this.incoming)
                this.normalize(this.incoming, now);
        }
        if (c.audio.readyState >= 3 && !c.audio.seeking) {
            if (c.last)
                c.listened += Math.min((now - c.last) / 1000, .5);
            c.last = now;
        }
        else
            c.last = 0;
        if (!c.reported && c.listened >= Math.min(30, (Number.isFinite(d) ? d : c.track.duration_sec) / 2)) {
            c.reported = true;
            this.onListen(c.track);
        }
        this.emit({ elapsed: t, length: Number.isFinite(d) ? d : c.track.duration_sec, paused: false });
        if (this.incoming && !this.fadePending) {
            const p = Math.max(0, Math.min(1, (t - this.fadeStart) / this.fadeSeconds));
            [c.gain, this.incoming.gain] = fadeLevels(p);
            c.audio.volume = this.volume * c.gain;
            this.incoming.audio.volume = this.volume * this.incoming.gain;
        }
        else if (!this.incoming && !this.fadePending && this.sleepUntil !== -1 && this.crossfade > 0 && !this.repeatTrack && this.next && this.next.id !== c.track.id && Number.isFinite(d) && d - t > 0 && d - t <= Math.min(this.crossfade, d / 2) && c.audio.readyState >= 3) {
            const token = ++this.generation;
            const incoming = this.create(this.next, 0);
            this.incoming = incoming;
            this.fadePending = true;
            void incoming.audio.play().then(() => { if (token !== this.generation || this.current !== c) {
                this.stop(incoming);
                return;
            } this.fadeStart = c.audio.currentTime; this.fadeSeconds = Math.max(.1, d - this.fadeStart); this.fadePending = false; }).catch(() => { if (token === this.generation)
                this.cancelFade(); });
        }
    }
    retry() { const c = this.current; if (c)
        this.begin(c.track, true, c.audio.currentTime, true); }
    destroy() { clearInterval(this.timer); this.generation++; this.stop(this.current); this.stop(this.incoming); this.current = null; this.incoming = null; this.onAudio(null); void this.context?.close().catch(() => { }); }
}
