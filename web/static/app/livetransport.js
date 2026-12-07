import { post, api } from "./api.js";
async function gathered(pc) {
    if (pc.iceGatheringState === "complete")
        return;
    await new Promise((resolve, reject) => {
        const finish = (error) => { clearTimeout(timer); pc.removeEventListener("icegatheringstatechange", change); pc.removeEventListener("connectionstatechange", change); error ? reject(error) : resolve(); };
        const change = () => { if (pc.connectionState === "closed")
            finish(new Error("Подключение отменено"));
        else if (pc.iceGatheringState === "complete")
            finish(); };
        const timer = setTimeout(() => finish(new Error("Не удалось собрать сетевые адреса. Проверьте TURN и доступ к сети.")), 10000);
        pc.addEventListener("icegatheringstatechange", change);
        pc.addEventListener("connectionstatechange", change);
        change();
    });
}
// One serialized negotiation loop per room. Stale callbacks cannot revive a
// connection after leave/unmount. Viewer rejoin increments the server generation.
export class LiveTransport {
    id;
    user;
    config;
    media;
    receive;
    report;
    peers = new Map();
    stopped = false;
    busy = false;
    retryAt = 0;
    failures = 0;
    joinedAt = Date.now();
    constructor(id, user, config, media, receive, report) {
        this.id = id;
        this.user = user;
        this.config = config;
        this.media = media;
        this.receive = receive;
        this.report = report;
    }
    stop() { this.stopped = true; this.closePeers(); }
    closePeers() { for (const { pc } of this.peers.values())
        pc.close(); this.peers.clear(); }
    request(action, data = {}) { return post(`/live/${this.id}/action`, { action, ...data }); }
    peer(key) {
        const pc = new RTCPeerConnection(this.config);
        const entry = { pc, created: Date.now(), disconnected: 0 };
        this.peers.set(key, entry);
        pc.ontrack = e => { if (!this.stopped)
            this.receive(e.streams[0] ?? new MediaStream([e.track])); };
        pc.onconnectionstatechange = () => { if (this.stopped)
            return; if (pc.connectionState === "connected") {
            this.failures = 0;
            entry.disconnected = 0;
            this.report("Видео подключено");
        }
        else if (pc.connectionState === "disconnected") {
            entry.disconnected = Date.now();
            this.report("Связь прервана. Восстанавливаем…");
        } };
        return pc;
    }
    broken(entry) {
        const state = entry.pc.connectionState;
        return state === "failed" || state === "closed" || (entry.disconnected > 0 && Date.now() - entry.disconnected > 8000) || (state !== "connected" && Date.now() - entry.created > 25000);
    }
    async sync(room) {
        if (this.stopped || this.busy || room.stream.status !== "live" || room.stream.external_url || Date.now() < this.retryAt)
            return;
        this.busy = true;
        try {
            const owner = room.stream.owner_id === this.user;
            if (room.stream.transport === "server") {
                const entry = this.peers.get("server");
                if (entry && !this.broken(entry))
                    return;
                this.closePeers();
                const pc = this.peer("server");
                if (owner) {
                    this.media?.getTracks().forEach(t => pc.addTrack(t, this.media));
                    // fMP4 recording supports H264/VP9, not VP8.
                    const codecs = RTCRtpSender.getCapabilities("video")?.codecs.filter(c => /video\/(H264|VP9)/i.test(c.mimeType)) ?? [];
                    if (codecs.length)
                        for (const tr of pc.getTransceivers())
                            if (tr.sender.track?.kind === "video")
                                tr.setCodecPreferences(codecs);
                }
                else {
                    pc.addTransceiver("video", { direction: "recvonly" });
                    pc.addTransceiver("audio", { direction: "recvonly" });
                }
                await pc.setLocalDescription(await pc.createOffer());
                await gathered(pc);
                if (this.stopped)
                    return;
                const answer = await post(`/live/${this.id}/media`, { sdp: pc.localDescription.sdp });
                if (this.stopped) {
                    void api("DELETE", `/live/${this.id}/media`).catch(() => { });
                    return;
                }
                await pc.setRemoteDescription({ type: "answer", sdp: answer.sdp });
                return;
            }
            if (owner) {
                const keys = new Set(room.signals.map(s => `${s.user_id}:${s.generation}`));
                for (const [key, { pc }] of this.peers)
                    if (!keys.has(key)) {
                        pc.close();
                        this.peers.delete(key);
                    }
                for (const sig of room.signals) {
                    if (this.stopped)
                        return;
                    const key = `${sig.user_id}:${sig.generation}`;
                    let entry = this.peers.get(key);
                    if (!entry) {
                        const pc = this.peer(key);
                        entry = this.peers.get(key);
                        try {
                            this.media?.getTracks().forEach(t => pc.addTrack(t, this.media));
                            await pc.setLocalDescription(await pc.createOffer());
                            await gathered(pc);
                            if (this.stopped)
                                return;
                            await this.request("offer", { user_id: sig.user_id, generation: sig.generation, sdp: pc.localDescription.sdp });
                        }
                        catch (e) {
                            pc.close();
                            this.peers.delete(key);
                            throw e;
                        }
                    }
                    if (sig.answer && !entry.pc.remoteDescription)
                        await entry.pc.setRemoteDescription({ type: "answer", sdp: sig.answer });
                }
            }
            else {
                const sig = room.signals.find(s => s.user_id === this.user);
                const key = sig ? `${sig.user_id}:${sig.generation}` : "";
                const old = this.peers.get(key);
                if (old && this.broken(old) || !sig || (!sig.offer && Date.now() - this.joinedAt > 25000)) {
                    this.closePeers();
                    await this.request("join");
                    this.joinedAt = Date.now();
                    this.report("Переподключаемся к ведущему…");
                    return;
                }
                if (!sig?.offer || old)
                    return;
                this.closePeers();
                const pc = this.peer(key);
                try {
                    await pc.setRemoteDescription({ type: "offer", sdp: sig.offer });
                    await pc.setLocalDescription(await pc.createAnswer());
                    await gathered(pc);
                    if (!this.stopped)
                        await this.request("answer", { generation: sig.generation, sdp: pc.localDescription.sdp });
                }
                catch (e) {
                    pc.close();
                    this.peers.delete(key);
                    throw e;
                }
            }
        }
        catch (e) {
            if (!this.stopped) {
                this.failures++;
                this.retryAt = Date.now() + Math.min(30000, 2000 * 2 ** Math.min(this.failures, 4));
                this.report(`Повтор подключения через ${Math.round((this.retryAt - Date.now()) / 1000)} с. ${e instanceof Error ? e.message : "Сеть недоступна"}`);
            }
        }
        finally {
            this.busy = false;
        }
    }
}
