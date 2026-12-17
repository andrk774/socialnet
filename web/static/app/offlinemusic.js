import { MediaTransfer } from "./loaders.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { fetchBlob, fileSize } from "./api.js";
import { ErrorLine, Loading, duration } from "./ui.js";
import { OfflineLyrics } from "./musiclyrics.js";
const prefix = "sn-offline-music-";
const key = (id) => `/offline/music/${encodeURIComponent(id)}`;
const identity = (s) => s.cache + ":" + s.track.id;
const changed = "offline-music-change";
function download(blob, t) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${t.artist} - ${t.title}`.replace(/[\\/:*?"<>|]/g, "_") + ".mp3";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export function MusicDownloads({ track: t, userId }) {
    const [saved, setSaved] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const [progress, setProgress] = useState(null), [notice, setNotice] = useState("");
    const [removing, setRemoving] = useState(false);
    const name = prefix + userId;
    useEffect(() => {
        let alive = true;
        setSaved(false);
        if (typeof caches !== "undefined")
            void caches.open(name).then(c => c.match(key(t.id))).then(r => {
                if (alive)
                    setSaved(!!r);
            }).catch(() => { });
        const onChange = (e) => {
            const data = e.detail;
            if (data?.name === name && data.id === t.id)
                setSaved(data.saved);
        };
        window.addEventListener(changed, onChange);
        return () => { alive = false; window.removeEventListener(changed, onChange); };
    }, [t.id, name]);
    async function run(save) {
        if (busy)
            return;
        setBusy(true);
        setError(null);
        setNotice("");
        setProgress(null);
        setRemoving(save && saved);
        try {
            if (save && typeof caches === "undefined")
                throw new Error("Сохранение офлайн доступно по HTTPS или на localhost.");
            const cache = typeof caches !== "undefined" ? await caches.open(name) : null;
            const path = key(t.id);
            if (save && saved) {
                await cache.delete(path + "/lyrics");
                await cache.delete(path);
            }
            else {
                const hit = await cache?.match(path);
                const blob = hit ? await hit.blob() : await fetchBlob(t.url, true, setProgress);
                if (!blob.size || !blob.type.startsWith("audio/"))
                    throw new Error("Не удалось получить аудиофайл.");
                if (!save) {
                    download(blob, t);
                    setNotice("Файл передан браузеру");
                    return;
                }
                await cache.put(path, new Response(blob, { headers: {
                        "Content-Type": blob.type, "X-Track": encodeURIComponent(JSON.stringify(t)), "X-Track-Size": String(blob.size)
                    } }));
            }
            setNotice(saved ? "Офлайн-копия удалена" : "Сохранено на устройстве");
            setSaved(!saved);
            window.dispatchEvent(new CustomEvent(changed, { detail: { name, id: t.id, saved: !saved } }));
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("div", { class: "music-download-actions" },
        h("button", { class: "link", disabled: busy, onClick: () => void run(false) }, "\u0421\u043A\u0430\u0447\u0430\u0442\u044C \u0444\u0430\u0439\u043B"),
        h("button", { class: "link", disabled: busy, "aria-pressed": saved, onClick: () => void run(true) }, saved ? "Удалить офлайн" : "Сохранить офлайн"),
        busy && (saved && removing ? h("span", { role: "status" }, "\u0423\u0434\u0430\u043B\u044F\u0435\u043C \u043A\u043E\u043F\u0438\u044E\u2026") : h(MediaTransfer, { percent: progress })),
        notice && !error && h("span", { role: "status", class: "mango-done" }, notice),
        h(ErrorLine, { error: error }));
}
async function library(userId) {
    const result = [];
    if (!userId || typeof caches === "undefined")
        return result;
    const name = prefix + userId;
    const cache = await caches.open(name);
    for (const req of await cache.keys()) {
        if (new URL(req.url).pathname.endsWith("/lyrics"))
            continue;
        const r = await cache.match(req);
        const value = r?.headers.get("X-Track");
        if (!r || !value)
            continue;
        let track;
        try {
            track = JSON.parse(decodeURIComponent(value));
        }
        catch {
            continue;
        }
        if (!track || typeof track.id !== "string" || key(track.id) !== new URL(req.url).pathname)
            continue;
        // Read the full blob only for copies saved by older app versions.
        const size = Number(r.headers.get("X-Track-Size")) || (await r.blob()).size;
        result.push({ track, cache: name, size });
    }
    return result;
}
function OfflinePlayer({ item, previous, next, choose }) {
    const audio = useRef(null);
    const [url, setUrl] = useState(""), [elapsed, setElapsed] = useState(0), [error, setError] = useState(null);
    const path = key(item.track.id);
    useEffect(() => {
        let live = true, src = "";
        const player = audio.current;
        async function load() {
            const hit = await (await caches.open(item.cache)).match(path);
            if (!hit)
                throw new Error("Копия удалена. Сохраните трек заново при подключении к сети.");
            const blob = await hit.blob();
            if (live) {
                src = URL.createObjectURL(blob);
                setUrl(src);
            }
        }
        void load().catch(e => { if (live)
            setError(e); });
        return () => { live = false; player?.pause(); if (src)
            URL.revokeObjectURL(src); };
    }, [path, item.cache]);
    return h("section", { class: "offline-music-player" },
        h("strong", null,
            item.track.artist,
            " \u2014 ",
            item.track.title),
        h("audio", { ref: audio, src: url || undefined, controls: true, autoPlay: true, style: "width:100%", onTimeUpdate: e => setElapsed(e.currentTarget.currentTime), onEnded: () => { if (next)
                choose(next); }, onError: () => { if (url)
                setError(new Error("Не удалось воспроизвести копию. Сохраните трек повторно.")); } }),
        h("div", { class: "network-line" },
            h("button", { class: "ghost", disabled: !previous, onClick: () => previous && choose(previous) }, "\u041F\u0440\u0435\u0434\u044B\u0434\u0443\u0449\u0438\u0439"),
            h("button", { class: "ghost", disabled: !next, onClick: () => next && choose(next) }, "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0439")),
        h(ErrorLine, { error: error }),
        h(OfflineLyrics, { cache: item.cache, path: path, id: item.track.id, elapsed: elapsed, seek: seconds => { if (audio.current)
                audio.current.currentTime = seconds; } }));
}
export function OfflineMusic({ userId }) {
    const [items, setItems] = useState([]), [loading, setLoading] = useState(true);
    const [error, setError] = useState(null), [playing, setPlaying] = useState("");
    useEffect(() => {
        let version = 0;
        async function load() {
            const seq = ++version;
            try {
                const result = await library(userId);
                if (seq === version) {
                    setError(null);
                    setItems(result);
                    setPlaying(old => result.some(s => identity(s) === old) ? old : "");
                }
            }
            catch (e) {
                if (seq === version)
                    setError(e);
            }
            finally {
                if (seq === version)
                    setLoading(false);
            }
        }
        setPlaying("");
        setItems([]);
        setLoading(true);
        void load();
        window.addEventListener(changed, load);
        return () => { version++; window.removeEventListener(changed, load); };
    }, [userId]);
    const index = items.findIndex(s => identity(s) === playing);
    const choose = (s) => setPlaying(identity(s));
    return h("section", { class: "music-panel" },
        h("h2", null,
            "\u041C\u0443\u0437\u044B\u043A\u0430 \u043E\u0444\u043B\u0430\u0439\u043D \u00B7 ",
            items.length),
        h("p", { class: "muted" },
            "\u041A\u043E\u043F\u0438\u0438 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B \u043D\u0430 \u044D\u0442\u043E\u043C \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435 \u0432 \u0440\u0430\u0437\u0434\u0435\u043B\u0435 ",
            h("a", { href: "/offline" }, "\u041E\u0444\u043B\u0430\u0439\u043D"),
            ". \u041E\u043D\u0438 \u0443\u0434\u0430\u043B\u044F\u044E\u0442\u0441\u044F \u043F\u0440\u0438 \u0432\u044B\u0445\u043E\u0434\u0435 \u0438\u0437 \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430 \u0438\u043B\u0438 \u043E\u0447\u0438\u0441\u0442\u043A\u0435 \u0434\u0430\u043D\u043D\u044B\u0445 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0430. \u0411\u0440\u0430\u0443\u0437\u0435\u0440 \u0442\u0430\u043A\u0436\u0435 \u043C\u043E\u0436\u0435\u0442 \u043E\u0441\u0432\u043E\u0431\u043E\u0434\u0438\u0442\u044C \u043C\u0435\u0441\u0442\u043E \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438."),
        h(ErrorLine, { error: error }),
        loading ? h(Loading, null) : !items.length ? h("p", null, "\u041D\u0430\u0436\u043C\u0438\u0442\u0435 \u00AB\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043E\u0444\u043B\u0430\u0439\u043D\u00BB \u0440\u044F\u0434\u043E\u043C \u0441 \u0442\u0440\u0435\u043A\u043E\u043C \u043F\u0440\u0438 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0438 \u043A \u0438\u043D\u0442\u0435\u0440\u043D\u0435\u0442\u0443.") :
            index >= 0 ? h(OfflinePlayer, { key: playing, item: items[index], previous: items[index - 1], next: items[index + 1], choose: choose }) :
                h("button", { class: "primary", onClick: () => choose(items[0]) },
                    "\u0421\u043B\u0443\u0448\u0430\u0442\u044C \u0432\u0441\u0451 \u00B7 ",
                    fileSize(items.reduce((total, s) => total + s.size, 0))),
        h("ul", { class: "plain-list" }, items.map(s => h("li", { key: identity(s), class: "offline-music-row" },
            h("button", { class: "link", "aria-current": identity(s) === playing ? "true" : undefined, onClick: () => choose(s) },
                "\u25B6 ",
                s.track.artist,
                " \u2014 ",
                s.track.title),
            h("small", { class: "muted" },
                duration(s.track.duration_sec),
                " \u00B7 ",
                fileSize(s.size)),
            h(MusicDownloads, { track: s.track, userId: Number(s.cache.slice(prefix.length)) })))));
}
