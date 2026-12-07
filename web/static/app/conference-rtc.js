import { list } from "./conference-types.js";
export class ConferenceRTC {
    client;
    config;
    local;
    broadcast;
    send;
    changed;
    report;
    peers = new Map();
    stopped = false;
    syncing = false;
    constructor(client, config, local, broadcast, send, changed, report) {
        this.client = client;
        this.config = config;
        this.local = local;
        this.broadcast = broadcast;
        this.send = send;
        this.changed = changed;
        this.report = report;
    }
    setBroadcast(media) { if (this.broadcast === media)
        return; this.broadcast = media; for (const [id, p] of this.peers)
        if (p.viewer) {
            p.pc.close();
            this.peers.delete(id);
        } this.emit(); }
    reset() { for (const p of this.peers.values())
        p.pc.close(); this.peers.clear(); this.emit(); }
    stop() { this.stopped = true; this.reset(); }
    emit() { this.changed(new Map([...this.peers].map(([id, p]) => [id, p.remote]))); }
    async sync(room) {
        if (this.stopped || this.syncing)
            return;
        this.syncing = true;
        try {
            const mine = list(room.people).find(p => p.client === this.client);
            if (!mine)
                return;
            const others = list(room.people).filter(p => p.client !== this.client && (mine.viewer ? p.client === room.broadcast : p.viewer ? this.client === room.broadcast : p.zone === mine.zone));
            for (const [id, p] of this.peers)
                if (!others.some(q => q.client === id)) {
                    p.pc.close();
                    this.peers.delete(id);
                    this.emit();
                }
            for (const person of others) {
                if (this.stopped)
                    return;
                const initiator = person.viewer || (!mine.viewer && this.client < person.client);
                let peer = this.peers.get(person.client);
                const signal = list(room.signals).find(s => s.from === person.client && s.type === (initiator ? "answer" : "offer"));
                if (peer && ((!initiator && signal && signal.key !== peer.key) || (initiator && (peer.pc.connectionState === "failed" || Date.now() - peer.since > 45000 && peer.pc.connectionState !== "connected")))) {
                    peer.pc.close();
                    this.peers.delete(person.client);
                    peer = undefined;
                }
                if (!peer && (initiator || signal)) {
                    const pc = new RTCPeerConnection(this.config);
                    const media = person.viewer ? this.broadcast : this.local;
                    peer = { pc, key: initiator ? crypto.randomUUID() : signal.key, remote: new MediaStream(), outgoing: media, initiator, viewer: person.viewer, busy: false, since: Date.now() };
                    this.peers.set(person.client, peer);
                    // Fixed audio/video transceivers allow camera and screen changes without renegotiation.
                    if (initiator)
                        for (const kind of ["audio", "video"]) {
                            const track = media?.getTracks().find(t => t.kind === kind);
                            if (track)
                                pc.addTransceiver(track, { direction: person.viewer ? "sendonly" : "sendrecv", streams: [media] });
                            else
                                pc.addTransceiver(kind, { direction: "sendrecv" });
                        }
                    const owned = peer;
                    pc.ontrack = e => { if (this.peers.get(person.client) !== owned)
                        return; if (!owned.remote.getTracks().some(t => t.id === e.track.id))
                        owned.remote.addTrack(e.track); this.emit(); };
                    pc.onconnectionstatechange = () => { if (pc.connectionState === "failed")
                        this.report("Соединение прервалось. Пробуем подключиться снова; проверьте TURN в настройках сервера."); };
                    this.emit();
                }
                if (!peer || peer.busy)
                    continue;
                peer.busy = true;
                try {
                    if (initiator && !peer.pc.localDescription) {
                        await peer.pc.setLocalDescription(await peer.pc.createOffer());
                        await this.gather(peer.pc);
                        if (this.stopped)
                            return;
                        await this.send({ action: "signal", to: person.client, type: "offer", sdp: peer.pc.localDescription.sdp, key: peer.key });
                    }
                    if (signal && signal.key === peer.key)
                        await this.accept(peer, signal, person.client);
                }
                catch (e) {
                    if (!this.stopped) {
                        this.report(e instanceof Error ? e.message : String(e));
                        peer.pc.close();
                        this.peers.delete(person.client);
                    }
                }
                finally {
                    peer.busy = false;
                }
            }
        }
        finally {
            this.syncing = false;
        }
    }
    async accept(p, s, to) {
        if (p.pc.remoteDescription)
            return;
        await p.pc.setRemoteDescription({ type: s.type, sdp: s.sdp });
        if (s.type === "offer") {
            // Bind local tracks to the OFFER's transceivers. Pre-creating separate transceivers
            // on the answerer leaves its tracks on unnegotiated m-lines (one-way media).
            for (const transceiver of p.pc.getTransceivers()) {
                const track = p.outgoing?.getTracks().find(t => t.kind === transceiver.receiver.track.kind) || null;
                await transceiver.sender.replaceTrack(track);
                transceiver.direction = track ? "sendrecv" : "recvonly";
                if (p.outgoing)
                    transceiver.sender.setStreams(p.outgoing);
            }
            await p.pc.setLocalDescription(await p.pc.createAnswer());
            await this.gather(p.pc);
            if (!this.stopped)
                await this.send({ action: "signal", to, type: "answer", sdp: p.pc.localDescription.sdp, key: p.key });
        }
    }
    async gather(pc) {
        if (pc.iceGatheringState === "complete")
            return;
        await new Promise((resolve, reject) => { const done = () => { clearTimeout(timer); pc.removeEventListener("icegatheringstatechange", change); }; const change = () => { if (pc.iceGatheringState === "complete") {
            done();
            resolve();
        } }; const timer = setTimeout(() => { done(); reject(new Error("Не удалось подготовить медиасоединение")); }, 12000); pc.addEventListener("icegatheringstatechange", change); change(); });
    }
}
