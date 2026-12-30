import { ActionMenu, MotionList } from "./creator-surfaces.js";
import { reorder, MangoStatus } from "./mango-ui.js";
import { CoverPrompt, PlaylistArt } from "./musicprompt.js";
import { MusicList } from "./musiclist.js";
import { MusicYearBanner, PlayMark, HomeTracks } from "./musichome.js";
import { MusicDeck } from "./musicdeck.js";
import { musicFragment } from "./musicfragment.js";
import { waveBatch } from "./musicrecommendations.js";
import { MusicDiscovery, YearInMusic } from "./musicdiscovery.js";
import { MusicArtist, ArtistLink, artistHref } from "./musicartist.js";
import { connectPlayback, publishPlayback } from "./playback.js";
import { ListenControls } from "./listen.js";
import { MusicFriends } from "./musicfriends.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { del, get, post } from "./api.js";
import { Empty, ErrorLine, Loading, duration, useLoad } from "./ui.js";
import { MediaUpload } from "./uploads.js";
import { Icon } from "./shellparts.js";
import { navigate, usePath } from "./router.js";
import { MusicDownloads, OfflineMusic } from "./offlinemusic.js";
import { MusicImport } from "./musicimport.js";
import { VKMusicImport } from "./browsermusicimport.js";
const primaryTabs = [
    ["home", "Главная"], ["mine", "Моя музыка"],
];
const discoveryTabs = [
    ["browse", "Обзор", "grid"], ["radio", "Радио", "music"], ["updates", "Обновления", "bell"],
];
const extraTabs = [
    ["playlists", "Плейлисты", "feeds"], ["offline", "Офлайн", "download"], ["year", "Музыкальный профиль", "calendar"],
];
const mainTabs = [...primaryTabs, ...discoveryTabs];
function MusicTabs({ tab, select, listen }) {
    const more = useRef(null);
    const current = extraTabs.find(([id]) => id === tab);
    const compact = discoveryTabs.find(([id]) => id === tab);
    function close() {
        if (more.current)
            more.current.open = false;
    }
    function returnFocus() {
        close();
        more.current?.querySelector("summary")?.focus();
    }
    useEffect(() => {
        const outside = (e) => {
            if (more.current?.open && !more.current.contains(e.target))
                close();
        };
        document.addEventListener("pointerdown", outside);
        document.addEventListener("focusin", outside);
        window.addEventListener("sn-navigate", close);
        return () => {
            document.removeEventListener("pointerdown", outside);
            document.removeEventListener("focusin", outside);
            window.removeEventListener("sn-navigate", close);
        };
    }, []);
    return h("nav", { "aria-label": "\u0420\u0430\u0437\u0434\u0435\u043B\u044B \u043C\u0443\u0437\u044B\u043A\u0438" },
        mainTabs.map(([id, label]) => h("button", { key: id, "data-section": id, type: "button", class: tab === id ? "music-tab active" : "music-tab", "aria-pressed": tab === id, onClick: () => select(id) }, label)),
        h("details", { class: "music-more", ref: more, onKeyDown: e => {
                if (e.key === "Escape" && more.current?.open) {
                    e.preventDefault();
                    e.stopPropagation();
                    returnFocus();
                }
            } },
            h("summary", { class: current ? "music-tab active" : compact ? "music-tab compact-current" : "music-tab", "aria-label": current ? "Ещё разделы музыки · " + current[1] : "Ещё" },
                h("span", { class: "more-tab-name" }, current ? (tab === "year" ? "Профиль" : current[1]) : "Ещё"),
                compact && h("span", { class: "compact-tab-name" }, compact[1]),
                h(Icon, { name: "chevron" })),
            h("div", { class: "music-more-list" },
                [...discoveryTabs, ...extraTabs].map(([id, label, icon]) => h("button", { key: id, "data-section": id, class: "music-more-item", type: "button", "aria-pressed": tab === id, onClick: () => { returnFocus(); select(id); } },
                    h(Icon, { name: icon }),
                    label)),
                h("button", { type: "button", class: "music-more-item listen-together", "aria-haspopup": "dialog", onClick: () => { returnFocus(); listen(); } },
                    h(Icon, { name: "people" }),
                    "\u0421\u043B\u0443\u0448\u0430\u0442\u044C \u0432\u043C\u0435\u0441\u0442\u0435 \u00B7 \u041C\u043E\u0438 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0430"))));
}
export function MusicPage({ userId, active = true, onPlayerChange }) {
    const [tab, setTab] = useState("home");
    useEffect(() => {
        const home = (event) => {
            if (event.detail !== "/music")
                return;
            setTab("home");
            setSelected(null);
            setQuery("");
            setSearch("");
            transferDialog.current?.close();
            uploadDialog.current?.close();
        };
        window.addEventListener("sn-navigate", home);
        return () => window.removeEventListener("sn-navigate", home);
    }, []);
    const [tracks, setTracks] = useState([]);
    const [cursor, setCursor] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const playlists = useLoad(() => get(`/users/${userId}/playlists`), [userId]);
    const [selected, setSelected] = useState(null);
    const [query, setQuery] = useState("");
    const [search, setSearch] = useState("");
    const results = useLoad(() => search.length >= 2 ? get(`/search?type=tracks&q=${encodeURIComponent(search)}`) : Promise.resolve(null), [search]);
    const openListening = useRef(null);
    const uploadDialog = useRef(null);
    const transferDialog = useRef(null);
    function openTransfer() { transferDialog.current?.showModal(); }
    const createDialog = useRef(null);
    const mixDialog = useRef(null);
    const addDialog = useRef(null);
    const [title, setTitle] = useState("");
    const [saving, setSaving] = useState(false);
    const [dialogError, setDialogError] = useState(null);
    const [addTrack, setAddTrack] = useState(null);
    const [queue, setQueue] = useState([]);
    const [position, setPosition] = useState(0);
    const [source, setSource] = useState("mine");
    const [order, setOrder] = useState("shuffle");
    const [draftSource, setDraftSource] = useState("mine");
    const [draftOrder, setDraftOrder] = useState("shuffle");
    const audio = useRef(null);
    const playing = queue[position];
    const [paused, setPaused] = useState(true);
    const [elapsed, setElapsed] = useState(0);
    const [length, setLength] = useState(0);
    const [repeat, setRepeat] = useState("off");
    const [shuffle, setShuffle] = useState(false);
    const [autoplay, setAutoplay] = useState(true), [resumeAt, setResumeAt] = useState(0), [restored, setRestored] = useState(false);
    const [restoreNotice, setRestoreNotice] = useState("");
    const [sharedLinkError, setSharedLinkError] = useState("");
    const userStarted = useRef(false);
    const selectionVersion = useRef(0);
    const path = usePath();
    const artistPage = path.split("?")[0] === "/music/artist";
    const artistName = new URLSearchParams(path.split("?")[1] ?? "").get("name")?.trim() ?? "";
    const sharedParams = new URLSearchParams(path.split("?")[1] ?? "");
    const [fragment, setFragment] = useState(null);
    useEffect(() => {
        if (fragment && !paused && elapsed >= fragment.end) {
            audio.current?.pause();
            setFragment(null);
            setRestoreNotice("Фрагмент завершён. Нажмите воспроизведение, чтобы слушать дальше.");
        }
    }, [elapsed, fragment, paused]);
    const sharedValue = sharedParams.get("track") ?? "";
    const sharedTrackId = path.split("?")[0] === "/music" && sharedParams.getAll("track").length === 1 && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sharedValue) ? sharedValue.toLowerCase() : "";
    useEffect(() => {
        let alive = true;
        userStarted.current = false;
        setRestored(false);
        setQueue([]);
        setPosition(0);
        setRestoreNotice("");
        async function restore() {
            try {
                if (sharedTrackId)
                    return;
                const raw = localStorage.getItem("sn-player-state-" + userId);
                if (!raw)
                    return;
                const data = JSON.parse(raw);
                if (!Array.isArray(data.ids) || data.ids.length > 200 || !data.ids.every((x) => typeof x === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(x)))
                    return;
                const savedIndex = Number.isSafeInteger(data.position) ? Math.max(0, Math.min(data.ids.length - 1, data.position)) : 0;
                const fetched = [];
                let currentFound = false;
                let newIndex = 0;
                for (let start = 0; start < data.ids.length; start += 8) {
                    const batch = await Promise.all(data.ids.slice(start, start + 8).map((id) => get("/tracks/" + encodeURIComponent(id)).catch(() => null)));
                    for (let j = 0; j < batch.length; j++) {
                        const t = batch[j];
                        if (t) {
                            if (start + j === savedIndex) {
                                newIndex = fetched.length;
                                currentFound = true;
                            }
                            fetched.push(t);
                        }
                    }
                    if (!alive || userStarted.current)
                        return;
                }
                if (fetched.length && alive && !userStarted.current) {
                    setAutoplay(false);
                    setResumeAt(currentFound && Number.isFinite(data.elapsed) ? Math.max(0, data.elapsed) : 0);
                    setPosition(newIndex);
                    setQueue(fetched);
                    setRepeat(["off", "track", "queue"].includes(data.repeat) ? data.repeat : "off");
                    setShuffle(data.shuffle === true);
                    setRestoreNotice(fetched.length === data.ids.length ? "Очередь восстановлена. Нажмите воспроизведение, чтобы продолжить." : "Очередь восстановлена частично: некоторые треки сейчас недоступны.");
                }
            }
            catch { }
            finally {
                if (alive && !sharedTrackId)
                    setRestored(true);
            }
        }
        void restore();
        return () => { alive = false; };
    }, [userId]);
    useEffect(() => {
        setSharedLinkError("");
        if (!sharedTrackId)
            return;
        let alive = true;
        const version = ++selectionVersion.current;
        userStarted.current = true;
        setError(null);
        void get("/tracks/" + encodeURIComponent(sharedTrackId)).then(track => {
            if (!alive || version !== selectionVersion.current)
                return;
            const clip = musicFragment(sharedParams, track.duration_sec);
            const start = clip?.start ?? 0;
            setWave(null);
            setRepeat("off");
            setFragment(clip);
            audio.current?.pause();
            if (audio.current && playing?.id === track.id)
                audio.current.currentTime = start;
            setAutoplay(false);
            setResumeAt(start);
            setElapsed(start);
            setPaused(true);
            setShuffle(false);
            setPosition(0);
            setQueue([track]);
            setRestored(true);
            setRestoreNotice(clip ? `Фрагмент ${duration(start)} — ${duration(clip.end)}. Нажмите воспроизведение.` : "Трек по ссылке. Нажмите воспроизведение.");
        }).catch(() => { if (alive && version === selectionVersion.current)
            setSharedLinkError("Трек по ссылке недоступен. Проверьте подключение или откройте ссылку повторно."); });
        return () => { alive = false; };
    }, [userId, sharedTrackId, sharedParams.getAll("start").join(","), sharedParams.getAll("end").join(",")]);
    useEffect(() => { if (!restored)
        return; try {
        if (queue.length)
            localStorage.setItem("sn-player-state-" + userId, JSON.stringify({ ids: queue.slice(Math.max(0, position - 50), Math.max(0, position - 50) + 200).map(t => t.id), position: position - Math.max(0, position - 50), elapsed, repeat, shuffle }));
        else
            localStorage.removeItem("sn-player-state-" + userId);
    }
    catch { } }, [restored, userId, queue, position, Math.floor(elapsed / 5), paused, repeat, shuffle]);
    const resumeSnapshot = useRef({ userId, queue, position, elapsed, repeat, shuffle, restored });
    resumeSnapshot.current = { userId, queue, position, elapsed, repeat, shuffle, restored };
    useEffect(() => { const save = () => { const v = resumeSnapshot.current; if (!v.restored || !v.queue.length)
        return; const start = Math.max(0, v.position - 50); try {
        localStorage.setItem("sn-player-state-" + v.userId, JSON.stringify({ ids: v.queue.slice(start, start + 200).map(t => t.id), position: v.position - start, elapsed: audio.current?.currentTime ?? v.elapsed, repeat: v.repeat, shuffle: v.shuffle }));
    }
    catch { } }; window.addEventListener("pagehide", save); return () => { save(); window.removeEventListener("pagehide", save); }; }, []);
    const [recent, setRecent] = useState(() => { try {
        const data = JSON.parse(localStorage.getItem(`sn-listening-${userId}`) ?? "[]");
        return Array.isArray(data) ? data.filter(t => typeof t?.id === "string" && typeof t?.title === "string" && typeof t?.url === "string").slice(0, 24) : [];
    }
    catch {
        return [];
    } });
    const [wave, setWave] = useState(null);
    const waveRound = useRef(0);
    useEffect(() => {
        if (!wave || repeat !== "off")
            return;
        if (!queue.length) {
            setWave(null);
            return;
        }
        if (queue.length - position > 3)
            return;
        const batch = waveBatch(wave, tracks, recent, queue, ++waveRound.current);
        if (!batch.length) {
            setWave(null);
            return;
        }
        const trim = Math.max(0, position - 50);
        setQueue([...queue.slice(trim), ...batch]);
        setPosition(position - trim);
    }, [wave, queue, position, repeat]);
    function updateHidden(id, hidden) {
        if (!wave)
            return;
        const ids = wave.hidden.filter(value => value !== id);
        if (hidden)
            ids.push(id);
        setWave({ ...wave, hidden: ids });
        if (hidden)
            setQueue(q => q.filter((track, i) => i <= position || track.id !== id));
    }
    function startWave(w) {
        if (!w) {
            setWave(null);
            return;
        }
        waveRound.current = 0;
        const batch = waveBatch(w, tracks, recent, [], 0);
        if (batch.length) {
            if (playing?.id === batch[0].id && audio.current?.paused)
                void audio.current.play().catch(() => setRestoreNotice("Нажмите воспроизведение, чтобы продолжить."));
            play(batch);
            setWave(w);
            setRepeat("off");
        }
    }
    function heard(t) { setRecent(old => { const next = [t, ...old.filter(x => x.id !== t.id)].slice(0, 24); try {
        localStorage.setItem(`sn-listening-${userId}`, JSON.stringify(next));
    }
    catch { } return next; }); }
    function nextTrack() { setAutoplay(true); setResumeAt(0); if (position + 1 < queue.length)
        setPosition(position + 1);
    else if (repeat === "queue")
        setPosition(0); }
    function choosePosition(index) { selectionVersion.current++; userStarted.current = true; setSharedLinkError(""); setRestored(true); setAutoplay(true); setResumeAt(0); setRestoreNotice(""); if (index === position)
        void audio.current?.play().catch(() => { });
    else
        setPosition(index); }
    function moveQueue(index, offset) {
        const next = reorder(queue, index, index + offset, position);
        if (next.rows === queue)
            return;
        setQueue(next.rows);
        setPosition(next.current);
        setShuffle(false);
    }
    function removeQueue(index) { setQueue(queue.filter((_, i) => i !== index)); if (index < position)
        setPosition(position - 1);
    else if (index === position) {
        setAutoplay(!paused);
        setResumeAt(0);
        setPosition(Math.min(position, Math.max(0, queue.length - 2)));
    } }
    function toggleShuffle() { if (shuffle) {
        setShuffle(false);
        return;
    } const seen = new Set(queue.slice(0, position + 1).map(t => t.id)); const rest = queue.slice(position + 1).filter(t => { if (seen.has(t.id))
        return false; seen.add(t.id); return true; }); for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rest[i], rest[j]] = [rest[j], rest[i]];
    } setQueue([...queue.slice(0, position + 1), ...rest]); setShuffle(true); }
    async function load(after) {
        setBusy(true);
        setError(null);
        try {
            const page = await get(`/users/${userId}/music?limit=50${after ? `&before=${after}` : ""}`);
            setTracks((old) => after ? [...old, ...page.items] : page.items);
            setCursor(page.next_cursor);
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    useEffect(() => { void load(); }, [userId]);
    useEffect(() => { const timer = setTimeout(() => setSearch(query.trim()), 300); return () => clearTimeout(timer); }, [query]);
    const act = async (fn) => { setError(null); try {
        await fn();
    }
    catch (e) {
        setError(e);
    } };
    const play = (items, index = 0) => { setFragment(null); setWave(null); selectionVersion.current++; userStarted.current = true; setSharedLinkError(""); setRestored(true); setAutoplay(true); setResumeAt(0); setRestoreNotice(""); setShuffle(false); setQueue(items); setPosition(index); };
    const toggleTrack = (items, index) => {
        const el = audio.current;
        if (playing?.id !== items[index].id || !el) {
            setPaused(true);
            play(items, index);
            return;
        }
        if (el.paused)
            void el.play().catch(() => setError(new Error("Нажмите воспроизведение в плеере.")));
        else
            el.pause();
    };
    useEffect(() => {
        connectPlayback({ toggle: toggleTrack, mix: mixFromTrack, playlistChanged: playlists.reload,
            libraryRemoved: id => {
                setTracks(old => old.filter(t => t.id !== id));
                setQueue(old => old.map(t => t.id === id ? { ...t, in_my_music: false } : t));
            },
            next: (track) => { if (!playing)
                play([track]);
            else {
                setShuffle(false);
                setQueue(q => [...q.slice(0, position + 1), track, ...q.slice(position + 1)]);
            } },
            seek: (time) => { if (audio.current)
                audio.current.currentTime = time; } });
        return () => connectPlayback(null);
    }, [queue, position]);
    useEffect(() => { publishPlayback(playing ? { id: String(playing.id), paused, elapsed, length } : null); }, [playing?.id, paused, elapsed, length]);
    useEffect(() => () => publishPlayback(null), []);
    useEffect(() => { onPlayerChange?.(playing ? { id: playing.id, title: playing.title, artist: playing.artist, paused, previousEnabled: position > 0, nextEnabled: position + 1 < queue.length || repeat === "queue", previous: () => choosePosition(Math.max(0, position - 1)), toggle: () => toggleTrack(queue, position), next: nextTrack } : null); }, [queue, position, paused, shuffle, repeat, onPlayerChange]);
    useEffect(() => () => onPlayerChange?.(null), [onPlayerChange]);
    useEffect(() => {
        if (!playing)
            return;
        const onCommand = (event) => {
            const { op, report } = event.detail;
            if (op === "toggle")
                toggleTrack(queue, position);
            if (op === "previous" && position > 0)
                choosePosition(position - 1);
            if (op === "next")
                nextTrack();
            const index = op === "next" ? (queue[position + 1] ? position + 1 : repeat === "queue" ? 0 : position) : op === "previous" ? Math.max(0, position - 1) : position;
            const track = queue[index] || playing;
            report(track.artist + " · " + track.title);
        };
        window.addEventListener("mango-player-command", onCommand);
        return () => window.removeEventListener("mango-player-command", onCommand);
    }, [playing, queue, position, repeat, paused]);
    useEffect(() => { if (!active) {
        for (const ref of [uploadDialog, transferDialog, createDialog, mixDialog, addDialog])
            ref.current?.close();
    } }, [active]);
    async function mix() {
        setBusy(true);
        setError(null);
        try {
            let items;
            if (source === "mine") {
                items = [];
                let before = null;
                do {
                    const page = await get(`/users/${userId}/music?limit=50${before ? `&before=${before}` : ""}`);
                    items.push(...page.items);
                    before = page.next_cursor;
                } while (before !== null);
            }
            else
                items = (await get(`/playlists/${source}`)).tracks ?? [];
            if (order === "shuffle")
                for (let i = items.length - 1; i > 0; i--) {
                    const j = Math.floor(Math.random() * (i + 1));
                    [items[i], items[j]] = [items[j], items[i]];
                }
            if (!items.length)
                throw new Error("В выбранной коллекции пока нет треков. Добавьте музыку и попробуйте снова.");
            play(items);
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    async function create(e) {
        e.preventDefault();
        if (saving)
            return;
        setSaving(true);
        setDialogError(null);
        try {
            const pl = await post("/playlists", { title });
            playlists.reload();
            setSelected(pl);
            setTab("playlists");
            setQuery("");
            createDialog.current?.close();
            setTitle("");
        }
        catch (err) {
            setDialogError(err);
        }
        finally {
            setSaving(false);
        }
    }
    async function mixFromTrack(track) {
        setBusy(true);
        setError(null);
        try {
            const collection = [];
            let before = null;
            do {
                const page = await get(`/users/${userId}/music?limit=50${before ? `&before=${before}` : ""}`);
                collection.push(...page.items);
                before = page.next_cursor;
            } while (before !== null);
            const unique = [...new Map(collection.filter(t => t.id !== track.id).map(t => [t.id, t])).values()];
            const artist = track.artist.trim().toLocaleLowerCase();
            const related = unique.filter(t => artist && t.artist.trim().toLocaleLowerCase() === artist);
            const others = unique.filter(t => !related.includes(t));
            for (const group of [related, others])
                for (let i = group.length - 1; i > 0; i--) {
                    const j = Math.floor(Math.random() * (i + 1));
                    [group[i], group[j]] = [group[j], group[i]];
                }
            setShuffle(false);
            setRepeat("off");
            play([track, ...related, ...others]);
            return true;
        }
        catch (e) {
            setError(e);
            return false;
        }
        finally {
            setBusy(false);
        }
    }
    const openPlaylist = (id) => act(async () => { setSelected(await get(`/playlists/${id}`)); setTab("playlists"); setQuery(""); });
    useEffect(() => {
        if (!active || path.split("?")[0] !== "/music")
            return;
        const section = sharedParams.get("section");
        const playlist = sharedParams.get("playlist");
        if (section === "year" || section === "mine") {
            setTab(section);
            setSelected(null);
            setQuery("");
            setSearch("");
        }
        else if (playlist && /^[1-9]\d*$/.test(playlist)) {
            const abort = new AbortController();
            setQuery("");
            setSearch("");
            setSelected(null);
            setTab("playlists");
            setError(null);
            get(`/playlists/${playlist}`, abort.signal).then(p => { if (!abort.signal.aborted)
                setSelected(p); }, e => { if (!abort.signal.aborted)
                setError(e); });
            return () => abort.abort();
        }
        return undefined;
    }, [active, path]);
    const available = selected && tab === "playlists" ? selected.tracks ?? [] : tracks;
    const visible = search.length >= 2 ? results.data?.items ?? [] : available;
    function changeTab(id) {
        if (id === "offline")
            audio.current?.pause();
        setTab(id);
        setSelected(null);
        setQuery("");
        setSearch("");
        setError(null);
    }
    function trackCommands(t, close) {
        return h(Fragment, null,
            h("button", { disabled: busy, onClick: e => {
                    e.currentTarget.closest("details")?.removeAttribute("open");
                    close?.();
                    void mixFromTrack(t);
                } }, "\u041C\u0438\u043A\u0441 \u043F\u043E \u0442\u0440\u0435\u043A\u0443"),
            h("button", { onClick: () => {
                    close?.();
                    if (!playing)
                        play([t]);
                    else {
                        setShuffle(false);
                        setQueue(q => [...q.slice(0, position + 1), t, ...q.slice(position + 1)]);
                    }
                } }, "\u0412\u043E\u0441\u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0441\u0442\u0438 \u0441\u043B\u0435\u0434\u0443\u044E\u0449\u0435\u0439"),
            h("button", { onClick: () => { close?.(); setAddTrack(t); setDialogError(null); addDialog.current?.showModal(); } }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0432 \u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442"),
            h("button", { onClick: () => { close?.(); setDialogError(null); createDialog.current?.showModal(); } }, "\u041D\u043E\u0432\u044B\u0439 \u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442"),
            tracks.some(x => x.id === t.id) && h("button", { class: "danger", onClick: () => {
                    if (!confirm("Убрать «" + t.title + "» из моей музыки?"))
                        return;
                    close?.();
                    void act(async () => { await del(`/tracks/${t.id}/my-music`); await load(); results.reload(); });
                } }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0438\u0437 \u043C\u043E\u0435\u0439 \u043C\u0443\u0437\u044B\u043A\u0438"),
            h(MusicDownloads, { track: t, userId: userId }));
    }
    const rows = (items) => h(MotionList, { as: "ol", class: "tracks music-tracks" }, items.map((t, i) => h("li", { key: t.id },
        h("button", { class: playing?.id === t.id ? "track-btn on" : "track-btn", "aria-label": `${playing?.id === t.id && !paused ? "Пауза" : "Слушать"}: ${t.artist} — ${t.title}`, onClick: () => toggleTrack(items, i) },
            t.cover_url && h("img", { class: "music-track-cover", src: t.cover_thumb_url || t.cover_url, alt: "", loading: "lazy" }),
            h("span", { class: "track-play-symbol" }, playing?.id === t.id && !paused ? "Ⅱ" : "▶")),
        h("span", { class: "music-track-title" },
            h("strong", null, t.title),
            h("small", null,
                h(ArtistLink, { name: t.artist })),
            h("span", { class: "sr-only" },
                t.artist,
                " \u2014 ",
                t.title)),
        h("span", { class: "muted" }, duration(t.duration_sec)),
        h("div", { class: "music-track-actions" },
            h("button", { class: "icon-btn", title: "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0432 \u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442", "aria-label": `Добавить в плейлист: ${t.title}`, onClick: () => { setAddTrack(t); setDialogError(null); addDialog.current?.showModal(); } },
                h(Icon, { name: "plus" })),
            !t.in_my_music && !tracks.some((x) => x.id === t.id) && h("button", { class: "link", onClick: () => act(async () => { await post(`/tracks/${t.id}/my-music`); await load(); results.reload(); }) }, "\u0421\u0435\u0431\u0435"),
            selected && tab === "playlists" && search.length < 2 && h("button", { class: "icon-btn", "aria-label": `Убрать из плейлиста: ${t.title}`, onClick: () => act(async () => { await del(`/playlists/${selected.id}/tracks/${t.id}`); setSelected(await get(`/playlists/${selected.id}`)); playlists.reload(); }) }, "\u00D7"),
            h("button", { class: "icon-btn", disabled: busy, title: "\u041C\u0438\u043A\u0441 \u043F\u043E \u0442\u0440\u0435\u043A\u0443", "aria-label": `Микс по треку: ${t.title}`, onClick: () => void mixFromTrack(t) },
                h(Icon, { name: "music" })),
            h(ActionMenu, { class: "track-menu" },
                h("summary", { "aria-label": `Действия: ${t.title}`, title: "\u0414\u0435\u0439\u0441\u0442\u0432\u0438\u044F \u0441 \u0442\u0440\u0435\u043A\u043E\u043C" }, "\u2022\u2022\u2022"),
                h("div", { class: "track-menu-panel" }, trackCommands(t)))))));
    const cards = h("div", { class: "music-playlists" }, playlists.data?.items.map((pl, i) => h("button", { key: pl.id, class: `playlist-card tone-${i % 4}`, onClick: () => openPlaylist(pl.id) },
        h(PlaylistArt, { user: userId, list: pl.id, cover: pl.cover_url }),
        h("strong", null, pl.title),
        h("small", null,
            "\u0422\u0440\u0435\u043A\u043E\u0432: ",
            pl.track_count))));
    const dialogClose = (ref) => h("button", { type: "button", class: "music-dialog-close", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u043E\u043A\u043D\u043E", onClick: () => ref.current?.close() }, "\u00D7");
    return h("section", { class: "music-page" },
        h("h1", { class: "sr-only" }, "\u041C\u0443\u0437\u044B\u043A\u0430"),
        restoreNotice && h("p", { class: "music-restore-notice", role: "status" },
            restoreNotice,
            h("button", { class: "link", onClick: () => setRestoreNotice("") }, "\u0421\u043A\u0440\u044B\u0442\u044C")),
        playing && h(MusicDeck, { userId: userId, onPlaylist: () => { setAddTrack(playing); setDialogError(null); addDialog.current?.showModal(); }, onArtist: () => navigate(artistHref(playing.artist)), onMix: () => void mixFromTrack(playing), track: playing, queue: queue, position: position, audioRef: audio, repeat: repeat, shuffle: shuffle, autoplay: autoplay, resumeAt: resumeAt, onTransfer: openTransfer, onState: s => { setPaused(s.paused); setElapsed(s.elapsed); setLength(s.length); }, onHeard: heard, onListen: t => { void post("/tracks/" + t.id + "/listen", {}).catch(() => { }); }, next: nextTrack, previous: () => choosePosition(Math.max(0, position - 1)), choose: choosePosition, move: moveQueue, remove: removeQueue, setRepeat: setRepeat, toggleShuffle: toggleShuffle, retry: async () => { try {
                const fresh = await get("/tracks/" + playing.id);
                setQueue(q => q.map(t => t.id === fresh.id ? fresh : t));
            }
            catch {
                setError(new Error("Не удалось обновить ссылку на трек."));
            } } }),
        h(ListenControls, { key: userId, owner: userId, openFromMenu: artistPage ? undefined : openListening, autoAllowed: !sharedTrackId && !userStarted.current, promote: id => {
                setQueue(q => {
                    const index = q.findIndex((t, i) => i > position && t.id === id);
                    if (index <= position + 1)
                        return q;
                    const next = q.slice();
                    next.splice(position + 1, 0, ...next.splice(index, 1));
                    return next;
                });
            }, active: active, queue: queue, position: position, audio: audio, restore: v => {
                selectionVersion.current++;
                userStarted.current = true;
                setRestored(true);
                setSharedLinkError("");
                setRestoreNotice("");
                setFragment(null);
                setWave(null);
                const at = v.position_ms / 1000, el = audio.current;
                if (el && playing?.id === v.tracks[v.index].id) {
                    el.currentTime = at;
                    if (v.playing)
                        void el.play().catch(() => setRestoreNotice("Нажмите воспроизведение, чтобы продолжить."));
                    else
                        el.pause();
                }
                else
                    el?.pause();
                setRepeat("off");
                setShuffle(false);
                setAutoplay(v.playing);
                setResumeAt(at);
                setElapsed(at);
                setQueue(v.tracks);
                setPosition(v.index);
            } }),
        artistPage ? h(Fragment, null,
            h(ErrorLine, { error: error ?? playlists.error }),
            h(MusicArtist, { key: artistName, name: artistName, play: play, rows: rows })) : h(Fragment, null,
            active && tab === "home" && h(MusicYearBanner, { userId: userId, open: () => changeTab("year") }),
            h("div", { class: "music-panel music-top" },
                h("div", { class: "music-navigation" },
                    h(MusicTabs, { tab: tab, select: changeTab, listen: () => openListening.current?.() }),
                    h("div", { class: "music-tools" },
                        h("button", { class: "icon-btn", title: "\u0417\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0430\u0443\u0434\u0438\u043E\u0437\u0430\u043F\u0438\u0441\u044C", "aria-label": "\u0417\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0430\u0443\u0434\u0438\u043E\u0437\u0430\u043F\u0438\u0441\u044C", onClick: () => uploadDialog.current?.showModal() },
                            h(Icon, { name: "upload" })),
                        h("button", { class: "icon-btn", title: "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442", "aria-label": "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442", onClick: () => { setDialogError(null); createDialog.current?.showModal(); } },
                            h("svg", { class: "nav-icon", "aria-hidden": "true", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round" },
                                h("path", { d: "M3 5h16M3 11h10M3 17h7m7-6v10m-5-5h10" }))),
                        !playing && h("button", { type: "button", class: "icon-btn", title: "\u041F\u0435\u0440\u0435\u043D\u043E\u0441 \u0438\u0437 \u0434\u0440\u0443\u0433\u0438\u0445 \u0441\u0435\u0440\u0432\u0438\u0441\u043E\u0432", "aria-label": "\u041F\u0435\u0440\u0435\u043D\u043E\u0441 \u0438\u0437 \u0434\u0440\u0443\u0433\u0438\u0445 \u0441\u0435\u0440\u0432\u0438\u0441\u043E\u0432", "aria-haspopup": "dialog", "aria-controls": "music-transfer-dialog", onClick: openTransfer },
                            h(Icon, { name: "download" }))),
                    h("div", { class: "music-search" },
                        h(Icon, { name: "search" }),
                        h("input", { type: "search", placeholder: "\u041F\u043E\u0438\u0441\u043A \u043C\u0443\u0437\u044B\u043A\u0438", "aria-label": "\u041F\u043E\u0438\u0441\u043A \u043C\u0443\u0437\u044B\u043A\u0438", value: query, onInput: e => setQuery(e.currentTarget.value) }))),
                tab === "home" && !query && h("div", { class: "music-mix" },
                    h("button", { type: "button", class: "mix-play", "aria-label": "\u0421\u043B\u0443\u0448\u0430\u0442\u044C \u043C\u043E\u0439 \u043C\u0438\u043A\u0441", disabled: busy, onClick: mix },
                        h(PlayMark, null)),
                    h("h2", null, "\u0421\u043B\u0443\u0448\u0430\u0442\u044C SocialNet \u041C\u0438\u043A\u0441"),
                    h("p", null,
                        source === "mine" ? "Моя музыка" : playlists.data?.items.find(p => String(p.id) === source)?.title || "Плейлист",
                        " \u00B7 ",
                        order === "shuffle" ? "вперемешку" : "по порядку"),
                    h("button", { class: "mix-settings", onClick: () => { setDraftSource(source); setDraftOrder(order); mixDialog.current?.showModal(); } },
                        h("svg", { "aria-hidden": "true", width: "20", height: "20", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" },
                            h("path", { d: "M2 6h4m6 0h10M2 18h10m6 0h4" }),
                            h("circle", { cx: "9", cy: "6", r: "3" }),
                            h("circle", { cx: "15", cy: "18", r: "3" })),
                        "\u041D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C"))),
            tab !== "offline" && (error ? h(ErrorLine, { error: error }) : h(ErrorLine, { page: "music", retry: () => { results.reload(); playlists.reload(); }, error: results.error ?? playlists.error })),
            sharedLinkError && h(MangoStatus, { kind: "music", detail: sharedLinkError }),
            active && !query && tab === "year" && h(Fragment, null,
                h("section", { class: "music-panel" },
                    h("h2", null, "\u041C\u0443\u0437\u044B\u043A\u0430\u043B\u044C\u043D\u044B\u0439 \u043F\u0440\u043E\u0444\u0438\u043B\u044C"),
                    h("p", null, "\u041B\u044E\u0431\u0438\u043C\u044B\u0435 \u0438\u0441\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u0438 \u043F\u043E \u0447\u0438\u0441\u043B\u0443 \u0442\u0440\u0435\u043A\u043E\u0432 \u0432 \u0432\u0430\u0448\u0435\u0439 \u043C\u0443\u0437\u044B\u043A\u0435"),
                    h("ol", null, Array.from(tracks.reduce((artists, t) => artists.set(t.artist, (artists.get(t.artist) || 0) + 1), new Map())).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, n]) => h("li", { key: name },
                        name,
                        " \u00B7 ",
                        n)))),
                h(MusicFriends, { mine: tracks, userId: userId, rows: rows }),
                h(YearInMusic, null)),
            active && !query && tab === "home" && h(HomeTracks, { tracks: tracks, current: playing?.id, paused: paused, busy: busy, showAll: () => changeTab("mine"), toggle: toggleTrack, actions: trackCommands }),
            tab === "mine" && !query && recent.length > 0 && h("div", { class: "music-panel music-history" },
                h("div", { class: "music-section-head" },
                    h("h2", null, "\u041D\u0435\u0434\u0430\u0432\u043D\u043E \u043F\u0440\u043E\u0441\u043B\u0443\u0448\u0430\u043D\u043D\u044B\u0435"),
                    h("button", { class: "link", onClick: () => { setRecent([]); try {
                            localStorage.removeItem(`sn-listening-${userId}`);
                        }
                        catch { } } }, "\u041E\u0447\u0438\u0441\u0442\u0438\u0442\u044C \u0438\u0441\u0442\u043E\u0440\u0438\u044E")),
                rows(recent)),
            tab === "offline" ? h(OfflineMusic, { userId: userId }) : search.length >= 2 ? h("div", { class: "music-panel" },
                h("h2", null, "\u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u044B \u043F\u043E\u0438\u0441\u043A\u0430"),
                !results.data ? h(Loading, null) : visible.length ? rows(visible) : h(Empty, null, "\u041D\u0438\u0447\u0435\u0433\u043E \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E.")) : h(Fragment, null,
                tab === "mine" && !query && h("div", { class: "music-panel" },
                    h("div", { class: "music-section-head" },
                        h("h2", null, "\u041C\u043E\u044F \u043C\u0443\u0437\u044B\u043A\u0430")),
                    busy && !tracks.length ? h(Loading, null) : tracks.length ? rows(tracks) : h(Empty, null, "\u0414\u043E\u0431\u0430\u0432\u044C\u0442\u0435 \u043F\u0435\u0440\u0432\u044B\u0435 \u0442\u0440\u0435\u043A\u0438 \u0447\u0435\u0440\u0435\u0437 \u043A\u043D\u043E\u043F\u043A\u0443 \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0438 \u0438\u043B\u0438 \u043F\u043E\u0438\u0441\u043A."),
                    cursor !== null && h("button", { class: "ghost", disabled: busy, onClick: () => load(cursor) }, "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0435\u0449\u0451")),
                !query && (tab === "home" || tab === "playlists") && h("div", { class: "music-panel" },
                    h("div", { class: "music-section-head" },
                        h("h2", null, selected && tab === "playlists" ? selected.title : "Мои плейлисты"),
                        selected && h("button", { class: "link", onClick: () => setSelected(null) }, "\u0412\u0441\u0435 \u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442\u044B")),
                    selected && tab === "playlists" && h(CoverPrompt, { key: userId + "-" + selected.id, list: selected.id, user: userId }),
                    selected && tab === "playlists" ? (available.length ? rows(available) : h(Empty, null, "\u041F\u043B\u0435\u0439\u043B\u0438\u0441\u0442 \u043F\u0443\u0441\u0442. \u041D\u0430\u0436\u043C\u0438\u0442\u0435 \u00AB+\u00BB \u0440\u044F\u0434\u043E\u043C \u0441 \u0442\u0440\u0435\u043A\u043E\u043C, \u0447\u0442\u043E\u0431\u044B \u0434\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0435\u0433\u043E.")) : playlists.data?.items.length ? cards : h(Empty, null, "\u0421\u043E\u0437\u0434\u0430\u0439\u0442\u0435 \u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442 \u043A\u043D\u043E\u043F\u043A\u043E\u0439 \u00AB+\u00BB \u0432\u0432\u0435\u0440\u0445\u0443 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u044B."))),
            active && !query && ["home", "browse", "radio", "updates"].includes(tab) && h(MusicDiscovery, { current: playing, onHidden: updateHidden, startWave: startWave, waving: !!wave, key: userId, userId: userId, mine: tracks, recent: recent, tab: tab, play: play, rows: rows }),
            active && (tab === "home" || tab === "mine") && !query && h(MusicFriends, { mine: tracks, userId: userId, rows: rows }),
            tab !== "offline" && query && search.length < 2 && h("p", { class: "muted" }, "\u0412\u0432\u0435\u0434\u0438\u0442\u0435 \u0445\u043E\u0442\u044F \u0431\u044B \u0434\u0432\u0430 \u0441\u0438\u043C\u0432\u043E\u043B\u0430 \u0434\u043B\u044F \u043F\u043E\u0438\u0441\u043A\u0430 \u043C\u0443\u0437\u044B\u043A\u0438.")),
        h("dialog", { id: "music-transfer-dialog", ref: transferDialog, class: "music-dialog music-transfer-dialog", "aria-labelledby": "music-transfer-title", "aria-describedby": "music-transfer-description" },
            dialogClose(transferDialog),
            h("header", { class: "music-transfer-heading" },
                h("span", { class: "music-transfer-badge" },
                    h(Icon, { name: "download" })),
                h("div", null,
                    h("h2", { id: "music-transfer-title" }, "\u041F\u0435\u0440\u0435\u043D\u043E\u0441 \u043C\u0443\u0437\u044B\u043A\u0438"),
                    h("p", { id: "music-transfer-description" }, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0441\u043F\u043E\u0441\u043E\u0431 \u0434\u043E\u0431\u0430\u0432\u043B\u0435\u043D\u0438\u044F \u0442\u0440\u0435\u043A\u043E\u0432 \u0438 \u043E\u0431\u043B\u043E\u0436\u0435\u043A \u0432 \u0441\u0432\u043E\u044E \u0431\u0438\u0431\u043B\u0438\u043E\u0442\u0435\u043A\u0443."))),
            h("div", { class: "music-transfer-body" },
                h(MusicList, { key: userId, owner: userId, done: () => playlists.reload() }),
                h(MusicImport, { done: () => { void load(); playlists.reload(); } }),
                h(VKMusicImport, { done: () => { void load(); playlists.reload(); } }))),
        h("dialog", { ref: uploadDialog, class: "music-dialog music-upload-dialog", "aria-label": "\u0417\u0430\u0433\u0440\u0443\u0437\u043A\u0430 \u043C\u0443\u0437\u044B\u043A\u0438" },
            dialogClose(uploadDialog),
            h(MediaUpload, { kind: "music", onUploaded: () => { void load(); setTab("mine"); setQuery(""); } }),
            h("footer", { class: "upload-dialog-footer" },
                h("button", { class: "primary", onClick: () => uploadDialog.current?.close() }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C"))),
        h("dialog", { ref: createDialog, class: "music-dialog", "aria-label": "\u0421\u043E\u0437\u0434\u0430\u043D\u0438\u0435 \u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442\u0430" },
            dialogClose(createDialog),
            h("form", { onSubmit: create },
                h("h2", null, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442"),
                h("label", null,
                    "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442\u0430",
                    h("input", { required: true, maxLength: 100, value: title, onInput: (e) => setTitle(e.currentTarget.value) })),
                h(ErrorLine, { error: dialogError }),
                h("button", { class: "primary", disabled: saving || !title.trim() }, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C"))),
        h("dialog", { ref: addDialog, class: "music-dialog", "aria-label": "\u0414\u043E\u0431\u0430\u0432\u043B\u0435\u043D\u0438\u0435 \u0432 \u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442" },
            dialogClose(addDialog),
            h("h2", null, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0432 \u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442"),
            h("p", null, addTrack?.title),
            h(ErrorLine, { error: dialogError }),
            playlists.data?.items.length ? playlists.data.items.map((pl) => h("button", { class: "playlist-choice", disabled: saving, onClick: async () => { if (!addTrack || saving)
                    return; setSaving(true); setDialogError(null); try {
                    await post(`/playlists/${pl.id}/tracks`, { track_id: addTrack.id });
                    playlists.reload();
                    if (selected?.id === pl.id)
                        setSelected(await get(`/playlists/${pl.id}`));
                    addDialog.current?.close();
                }
                catch (e) {
                    setDialogError(e);
                }
                finally {
                    setSaving(false);
                } } }, pl.title)) : h(Empty, null, "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0441\u043E\u0437\u0434\u0430\u0439\u0442\u0435 \u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442 \u043A\u043D\u043E\u043F\u043A\u043E\u0439 \u00AB+\u00BB \u0432\u0432\u0435\u0440\u0445\u0443 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u044B.")),
        h("dialog", { ref: mixDialog, class: "music-dialog", "aria-label": "\u041D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u043C\u0438\u043A\u0441" },
            dialogClose(mixDialog),
            h("h2", null, "\u041D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u043C\u043E\u0439 \u043C\u0438\u043A\u0441"),
            h("fieldset", null,
                h("legend", null, "\u041A\u043E\u043B\u043B\u0435\u043A\u0446\u0438\u044F"),
                h("label", null,
                    h("input", { type: "radio", name: "mix-source", checked: draftSource === "mine", onChange: () => setDraftSource("mine") }),
                    " \u041C\u043E\u044F \u043C\u0443\u0437\u044B\u043A\u0430"),
                playlists.data?.items.map((pl) => h("label", { key: pl.id },
                    h("input", { type: "radio", name: "mix-source", checked: draftSource === String(pl.id), onChange: () => setDraftSource(String(pl.id)) }),
                    " ",
                    pl.title))),
            h("fieldset", null,
                h("legend", null, "\u041F\u043E\u0440\u044F\u0434\u043E\u043A \u0432\u043E\u0441\u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0434\u0435\u043D\u0438\u044F"),
                h("button", { class: draftOrder === "shuffle" ? "chip active" : "chip", "aria-pressed": draftOrder === "shuffle", onClick: () => setDraftOrder("shuffle") }, "\u0412\u043F\u0435\u0440\u0435\u043C\u0435\u0448\u043A\u0443"),
                " ",
                h("button", { class: draftOrder === "list" ? "chip active" : "chip", "aria-pressed": draftOrder === "list", onClick: () => setDraftOrder("list") }, "\u041F\u043E \u0441\u043F\u0438\u0441\u043A\u0443")),
            h("footer", null,
                h("button", { class: "ghost", onClick: () => { setDraftSource("mine"); setDraftOrder("shuffle"); } }, "\u0421\u0431\u0440\u043E\u0441\u0438\u0442\u044C"),
                h("button", { class: "primary", onClick: () => { setSource(draftSource); setOrder(draftOrder); mixDialog.current?.close(); } }, "\u041F\u0440\u0438\u043C\u0435\u043D\u0438\u0442\u044C"))));
}
