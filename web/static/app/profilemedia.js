import { photoUploaded } from "./attachment-files.js";
import { PlaylistArt } from "./musicprompt.js";
import { me } from "./session.js";
import { usePlayback, togglePlayback, seekPlayback, startProfileMix, queueNext, notifyPlaylistChange, notifyLibraryRemoval } from "./playback.js";
import { h, Fragment } from '../vendor/preact/index.js';
import { useState, useRef, useEffect } from '../vendor/preact/hooks.js';
import { del, get, post } from './api.js';
import { ErrorLine, duration, useLoad } from './ui.js';
import { Icon } from './shellparts.js';
import { Video } from './posts.js';
import { LibraryViewer } from './libraryviewer.js';
const tabs = [['music', 'music', 'Музыка'], ['photos', 'photo', 'Фото'], ['videos', 'video', 'Видео'], ['albums', 'photo', 'Альбомы'], ['clips', 'clips', 'Клипы'], ['articles', 'file', 'Статьи']];
function ProfileTrack({ item, items, onRemoved, onPlaylistChange }) {
    const playback = usePlayback();
    const current = playback?.id === String(item.id);
    const playing = current && !playback.paused;
    const elapsed = current ? playback.elapsed : 0;
    const length = current ? (playback.length || item.duration_sec || 0) : (item.duration_sec || 0);
    const [broken, setBroken] = useState(false);
    const cover = item.cover_thumb_url || item.cover_url || item.thumb_url || item.cover_large_url;
    useEffect(() => setBroken(false), [cover]);
    const modal = useRef(null);
    const [mode, setMode] = useState("actions"), [busy, setBusy] = useState(false);
    const choose = mode === "playlist";
    const removing = mode === "remove";
    const [playlists, setPlaylists] = useState([]);
    const [error, setError] = useState(null), [notice, setNotice] = useState("");
    useEffect(() => {
        if (!notice)
            return;
        const timer = setTimeout(() => setNotice(""), 4500);
        return () => clearTimeout(timer);
    }, [notice]);
    const tracks = items.filter(x => !!x.url).map(x => ({ id: String(x.id), title: x.title || '', artist: x.artist || '', duration_sec: x.duration_sec || 0, url: x.url, cover_url: x.cover_url || x.cover_thumb_url, cover_thumb_url: x.cover_thumb_url, in_my_music: x.in_my_music ?? true }));
    const index = tracks.findIndex(x => x.id === String(item.id));
    const track = tracks[index];
    const disabled = busy || !track;
    function open(next) {
        if (disabled)
            return;
        setError(null);
        setNotice("");
        setMode(next);
        if (!modal.current?.open)
            modal.current?.showModal();
        if (next !== "playlist")
            return;
        const user = me();
        if (!user)
            return;
        setPlaylists([]);
        setBusy(true);
        get(`/users/${user.id}/playlists`).then(r => setPlaylists(r.items || []), setError).finally(() => setBusy(false));
    }
    async function add(id) {
        if (busy || !track)
            return;
        setBusy(true);
        setError(null);
        try {
            await post(`/playlists/${id}/tracks`, { track_id: track.id });
            notifyPlaylistChange();
            onPlaylistChange();
            modal.current?.close();
            setNotice("Добавлено в плейлист");
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    async function mix() {
        if (disabled)
            return;
        setBusy(true);
        setNotice("");
        try {
            if (!await startProfileMix(track))
                setNotice("Не удалось включить микс. Повторите попытку.");
        }
        finally {
            setBusy(false);
        }
    }
    async function remove() {
        if (disabled)
            return;
        setBusy(true);
        setError(null);
        try {
            await del(`/tracks/${encodeURIComponent(track.id)}/my-music`);
            modal.current?.close();
            notifyLibraryRemoval(track.id);
            onRemoved(track.id);
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    const toggle = () => togglePlayback(tracks, index);
    const action = (playing ? "Пауза" : "Слушать") + ": " + item.title;
    const hasCover = !!cover && !broken;
    const version = item.title?.match(/\s+(?:Radio Edit|Original(?: Mix)?|Extended Mix|Radio Mix)$/i)?.[0];
    return h("div", { class: "profile-track" + (current ? " is-current" : "") },
        h("button", { type: "button", class: "profile-track-play", disabled: !track, "aria-label": action, onClick: toggle },
            hasCover && h("img", { loading: "lazy", src: cover, alt: "", onError: () => setBroken(true) }),
            h("svg", { width: "20", height: "20", viewBox: "0 0 24 24", fill: "currentColor", "aria-hidden": "true" },
                h("path", { d: playing ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4v16l14-8z' }))),
        h("button", { type: "button", class: "profile-track-info", disabled: !track, tabIndex: -1, onClick: toggle, title: [item.title, item.artist].filter(Boolean).join(" — ") },
            h("span", { class: "profile-track-title" },
                h("strong", null, version ? h(Fragment, null,
                    item.title?.slice(0, -version.length),
                    h("span", { class: "profile-track-version" }, version)) : item.title),
                item.explicit && h("span", { class: "profile-track-explicit", role: "img", "aria-label": "\u041D\u0435\u043D\u043E\u0440\u043C\u0430\u0442\u0438\u0432\u043D\u0430\u044F \u043B\u0435\u043A\u0441\u0438\u043A\u0430", title: "\u041D\u0435\u043D\u043E\u0440\u043C\u0430\u0442\u0438\u0432\u043D\u0430\u044F \u043B\u0435\u043A\u0441\u0438\u043A\u0430" }, "!")),
            h("span", { class: "muted", role: notice ? "status" : undefined, title: notice || item.artist }, notice || item.artist || 'Неизвестный исполнитель')),
        h("span", { class: "profile-track-duration" }, duration(length)),
        h("div", { class: "sn-track-tools" },
            h("button", { type: "button", class: "profile-track-remove", "aria-haspopup": "dialog", disabled: disabled, title: "\u0423\u0431\u0440\u0430\u0442\u044C \u0438\u0437 \u043C\u043E\u0435\u0439 \u043C\u0443\u0437\u044B\u043A\u0438", "aria-label": `Убрать из моей музыки: ${item.title}`, onClick: () => open("remove") },
                h(Icon, { name: "close" })),
            h("button", { type: "button", class: "profile-track-more", disabled: disabled, title: "\u0415\u0449\u0451", "aria-label": `Действия: ${item.title}`, "aria-haspopup": "dialog", onClick: () => open("actions") },
                h(Icon, { name: "more" }))),
        current && h("div", { class: "profile-track-progress" },
            h("input", { "aria-label": "\u041F\u043E\u0437\u0438\u0446\u0438\u044F \u0442\u0440\u0435\u043A\u0430", type: "range", min: "0", max: length || 1, step: "1", value: elapsed, "aria-valuetext": duration(elapsed) + " из " + duration(length), title: duration(elapsed), style: { "--played": Math.min(100, elapsed * 100 / (length || 1)) + "%" }, onInput: e => seekPlayback(Number(e.currentTarget.value)) })),
        h("dialog", { ref: modal, class: "music-dialog", "aria-label": removing ? "Убрать из моей музыки" : choose ? "Добавить в плейлист" : "Действия с треком" },
            h("button", { class: "music-dialog-close", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u043E\u043A\u043D\u043E", onClick: () => modal.current?.close() }, "\u00D7"),
            h("h2", null, removing ? "Убрать из моей музыки?" : choose ? "Добавить в плейлист" : item.title),
            h("p", null, removing ? [item.title, item.artist].filter(Boolean).join(" — ") : choose ? item.title : item.artist),
            h(ErrorLine, { error: error }),
            removing ? h("div", { class: "profile-track-confirm" },
                h("button", { type: "button", class: "ghost", disabled: busy, onClick: () => modal.current?.close() }, "\u041E\u0442\u043C\u0435\u043D\u0430"),
                h("button", { type: "button", class: "danger", disabled: busy, onClick: () => void remove() }, "\u0423\u0431\u0440\u0430\u0442\u044C")) : choose ? busy ? h("p", { role: "status" }, "\u041F\u043E\u0434\u043E\u0436\u0434\u0438\u0442\u0435\u2026") : playlists.length ? playlists.map(list => h("button", { key: list.id, class: "playlist-choice", onClick: () => void add(list.id) }, list.title)) :
                !error && h("a", { href: "/music", onClick: () => modal.current?.close() }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043C\u0443\u0437\u044B\u043A\u0443 \u0438 \u0441\u043E\u0437\u0434\u0430\u0442\u044C \u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442") :
                h(Fragment, null,
                    h("button", { class: "playlist-choice", onClick: () => { queueNext(track); modal.current?.close(); } }, "\u0412\u043E\u0441\u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0441\u0442\u0438 \u0441\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u043C"),
                    h("button", { class: "playlist-choice", onClick: () => open("playlist") }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0432 \u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442"),
                    h("button", { class: "playlist-choice", onClick: () => { modal.current?.close(); void mix(); } }, "\u041C\u0438\u043A\u0441 \u043F\u043E \u0442\u0440\u0435\u043A\u0443"),
                    h("button", { class: "playlist-choice", onClick: () => open("remove") }, "\u0423\u0431\u0440\u0430\u0442\u044C \u0438\u0437 \u043C\u043E\u0435\u0439 \u043C\u0443\u0437\u044B\u043A\u0438"))));
}
function ProfilePlaylists({ user, version }) {
    const list = useLoad(() => get(`/users/${user}/playlists`), [user, version]);
    const [busy, start] = useState(null);
    const [error, fail] = useState(null);
    const shelf = useRef(null);
    const [edges, setEdges] = useState({ left: false, right: false });
    useEffect(() => {
        const el = shelf.current;
        if (!el)
            return;
        function measure() {
            if (el)
                setEdges({ left: el.scrollLeft > 1, right: el.scrollWidth - el.clientWidth - el.scrollLeft > 1 });
        }
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        el.addEventListener("scroll", measure);
        measure();
        return () => { observer.disconnect(); el.removeEventListener("scroll", measure); };
    }, [list.data]);
    async function play(id) {
        if (busy !== null)
            return;
        start(id);
        fail(null);
        try {
            const result = await get(`/playlists/${id}`);
            const items = result.tracks?.filter(track => track.url) ?? [];
            if (items.length)
                togglePlayback(items, 0);
            else
                fail(new Error("В плейлисте нет доступных треков."));
        }
        catch (e) {
            fail(e);
        }
        finally {
            start(null);
        }
    }
    if (!list.data?.items?.length)
        return h(ErrorLine, { error: list.error });
    return h("section", { class: "profile-shelf", "aria-label": "\u041F\u043B\u0435\u0439\u043B\u0438\u0441\u0442\u044B" },
        h("div", { class: "profile-shelf-scroll", ref: shelf }, list.data.items.map((pl, i) => h("div", { key: pl.id, class: `profile-album tone-${i % 5}` },
            h("a", { href: `/music?playlist=${pl.id}`, title: pl.title },
                h(PlaylistArt, { user: user, list: pl.id, cover: pl.cover_url }),
                h("span", { class: "profile-album-title" }, pl.title)),
            pl.track_count > 0 && h("button", { class: "profile-album-play", disabled: busy !== null, "aria-label": `Слушать плейлист: ${pl.title}`, onClick: () => void play(pl.id) },
                h("svg", { width: "20", height: "20", viewBox: "0 0 24 24", fill: "currentColor", "aria-hidden": "true" },
                    h("path", { d: "M7 4v16l14-8z" }))),
            h("span", { class: "profile-album-count", "aria-label": `Треков: ${pl.track_count}` },
                h(Icon, { name: "music" }),
                pl.track_count)))),
        ["left", "right"].map(side => edges[side] && h("button", { key: side, class: "profile-shelf-arrow " + side, "aria-label": side === "left" ? "Предыдущие плейлисты" : "Следующие плейлисты", onClick: () => { const el = shelf.current; if (el)
                el.scrollBy({ left: (side === "left" ? -1 : 1) * el.clientWidth * .83, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }); } },
            h(Icon, { name: "chevron" }))),
        h(ErrorLine, { error: error }));
}
function ProfileVideo({ item }) {
    const dialog = useRef(null);
    const [opened, setOpened] = useState(false);
    const [error, setError] = useState(null);
    return h(Fragment, null,
        h("button", { class: "profile-video-card", onClick: () => { setOpened(true); dialog.current?.showModal(); } },
            h("span", { class: "profile-video-thumb" },
                item.poster_url ? h("img", { loading: "lazy", src: item.poster_url, alt: "" }) : h(Icon, { name: "video" }),
                h("span", { class: "profile-video-play", "aria-hidden": "true" }, "\u25B6"),
                h("span", { class: "profile-video-duration" }, duration(item.duration_sec ?? 0))),
            h("strong", null, item.title || 'Видео')),
        h("dialog", { ref: dialog, class: "profile-video-dialog", onClose: () => setOpened(false) },
            h("header", null,
                h("strong", null, item.title || 'Видео'),
                h("button", { class: "ghost", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u0432\u0438\u0434\u0435\u043E", onClick: () => dialog.current?.close() }, "\u00D7")),
            opened && h(Video, { src: item.hls_url ?? '', mp4: item.mp4_url, poster: item.poster_url ?? '', title: item.title, onPlay: () => { void post(`/videos/${item.id}/view`).catch(setError); } }),
            h(ErrorLine, { error: error })));
}
function mediaPath(id, tab) { return tab === 'music' ? `/users/${id}/music?limit=4` : tab === 'photos' ? '/photos?view=profile' : tab === 'albums' ? '/photo-albums' : tab === 'articles' ? '/articles/mine' : `/users/${id}/videos`; }
function readMedia(cache, path, force = false) {
    const old = cache.get(path);
    if (old?.pending)
        return old.pending;
    if (!force && old?.data && Date.now() - old.time < 60000)
        return Promise.resolve(old.data);
    const entry = old || { time: 0 };
    const pending = get(path).then(data => { entry.data = { items: data.items || [] }; entry.time = Date.now(); return entry.data; }).finally(() => { entry.pending = undefined; });
    entry.pending = pending;
    cache.set(path, entry);
    return pending;
}
export function ProfileMedia({ id }) {
    const [tab, setTab] = useState('music');
    const cache = useRef(new Map());
    const [photoVersion, refreshPhotos] = useState(0);
    useEffect(() => {
        const uploaded = () => {
            cache.current.delete(mediaPath(id, "photos"));
            refreshPhotos(v => v + 1);
        };
        window.addEventListener(photoUploaded, uploaded);
        return () => window.removeEventListener(photoUploaded, uploaded);
    }, [id]);
    useEffect(() => {
        let stopped = false;
        const connection = navigator.connection;
        if (connection?.saveData || connection?.effectiveType?.includes('2g'))
            return;
        const timer = setTimeout(() => { const paths = [...new Set(tabs.filter(([key]) => key !== "photos").map(([key]) => mediaPath(id, key)))]; async function warm() { while (paths.length && !stopped) {
            const path = paths.shift();
            await readMedia(cache.current, path).catch(() => { });
        } } void Promise.all([warm(), warm()]); }, 300);
        return () => { stopped = true; clearTimeout(timer); };
    }, [id]);
    const warm = (key) => { void readMedia(cache.current, mediaPath(id, key)).catch(() => { }); };
    return h("section", { class: "profile-media" },
        h("div", { class: "profile-media-tabs", role: "tablist", "aria-label": "\u041C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u044B \u043F\u0440\u043E\u0444\u0438\u043B\u044F" }, tabs.map(([key, icon, label]) => h("button", { id: `profile-tab-${key}`, role: "tab", "aria-label": label, title: label, "aria-selected": tab === key, "aria-controls": "profile-media-content", class: tab === key ? 'active' : '', onPointerEnter: () => warm(key), onFocus: () => warm(key), onClick: () => setTab(key) },
            h(Icon, { name: icon }),
            h("span", null, label)))),
        h("div", { id: "profile-media-content", role: "tabpanel", "aria-labelledby": `profile-tab-${tab}` },
            h(MediaContent, { key: `${id}-${tab}`, id: id, tab: tab, cache: cache.current, revision: tab === "photos" ? photoVersion : 0 })));
}
function MediaContent({ id, tab, cache, revision }) {
    const [current, setCurrent] = useState(null);
    const path = mediaPath(id, tab);
    const [data, setData] = useState(() => cache.get(path)?.data), [error, setError] = useState(null), [version, setVersion] = useState(0), [busy, setBusy] = useState(false);
    useEffect(() => { let active = true; setError(null); setBusy(true); readMedia(cache, path, version > 0).then(d => { if (active)
        setData(d); }, e => { if (active)
        setError(e); }).finally(() => { if (active)
        setBusy(false); }); return () => { active = false; }; }, [path, version, revision]);
    const [playlistVersion, refreshPlaylists] = useState(0);
    const load = { data, reload: () => setVersion(v => v + 1) };
    function trackRemoved(trackId) {
        cache.delete(path);
        setData(old => old && { items: old.items.filter(item => String(item.id) !== trackId) });
        load.reload();
    }
    if (!load.data)
        return error ? h("div", null,
            h(ErrorLine, { error: error }),
            h("button", { class: "ghost", onClick: load.reload }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0443")) : h("div", { class: "profile-media-loading", role: "status", "aria-label": "\u0417\u0430\u0433\u0440\u0443\u0436\u0430\u0435\u043C \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u044B" },
            h("span", null),
            h("span", null),
            h("span", null));
    let hidden = [];
    if (tab === "photos") {
        try {
            const ids = JSON.parse(localStorage.getItem("sn-photo-albums-" + id) ?? "[]");
            if (Array.isArray(ids))
                hidden = ids;
        }
        catch { }
    }
    const items = load.data.items.filter(x => tab === "photos" ? !x.archived && !hidden.includes(x.album_id ?? 0) : tab === 'clips' ? x.status === 'ready' && !!x.width && !!x.height && x.height > x.width && (x.duration_sec ?? Infinity) <= 60 : tab === 'videos' ? x.status === 'ready' : true).slice(0, tab === "music" ? 4 : 6);
    const link = tab === 'music' ? '/music?section=mine' : tab === 'photos' ? '/photos' : tab === 'albums' ? '/photos?tab=albums' : tab === 'articles' ? '/articles/new' : '/videos';
    return h("div", { class: "profile-media-body" },
        h(ErrorLine, { error: error }),
        h("button", { type: "button", class: "ghost profile-media-refresh" + (tab === "music" ? " sn-refresh" : ""), disabled: busy, onClick: load.reload }, tab === "music" ? h("span", { title: "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C", "aria-label": busy ? "Обновляем…" : "Обновить" }, "\u21BB") : busy ? "Обновляем…" : "Обновить"),
        tab === "music" && h(ProfilePlaylists, { user: id, version: version + playlistVersion }),
        tab === 'clips' && h("p", { class: "muted" }, "\u0412\u0435\u0440\u0442\u0438\u043A\u0430\u043B\u044C\u043D\u044B\u0435 \u0432\u0438\u0434\u0435\u043E \u0434\u043B\u0438\u0442\u0435\u043B\u044C\u043D\u043E\u0441\u0442\u044C\u044E \u0434\u043E \u043C\u0438\u043D\u0443\u0442\u044B"),
        !items.length ? h("div", { class: "profile-media-empty" },
            h("p", { class: "muted" }, tab === 'articles' ? 'Вы ещё не добавили статью' : 'Здесь пока нет материалов'),
            h("a", { class: "button ghost", href: link }, tab === 'articles' ? 'Создать статью' : tab === 'albums' ? 'Создать альбом' : tab === 'music' ? 'Добавить музыку' : tab === 'photos' ? 'Загрузить фото' : 'Загрузить видео')) : h(Fragment, null,
            h("div", { class: `profile-media-items ${tab}` }, items.map(x => h("article", { key: x.id }, tab === 'music' ? h(ProfileTrack, { item: x, items: items, onRemoved: trackRemoved, onPlaylistChange: () => refreshPlaylists(n => n + 1) }) : tab === 'photos' ? h("button", { class: "profile-photo-card", onClick: () => setCurrent(String(x.id)) },
                h("img", { src: x.thumb_url || x.url, alt: "\u0424\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u044F" })) : tab === 'albums' ? h("a", { href: "/photos?tab=albums" },
                x.cover_url && h("img", { src: x.cover_url, alt: "" }),
                h("strong", null, x.title),
                h("p", { class: "muted" },
                    x.count ?? 0,
                    " \u0444\u043E\u0442\u043E")) : tab === 'articles' ? h("a", { href: `/articles/${x.id}` },
                h("strong", null, x.title)) : h(ProfileVideo, { item: x })))),
            h("a", { class: "profile-media-all", href: tab === 'articles' ? '/articles' : link }, "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0432\u0441\u0451")),
        tab === 'photos' && current && items.some(x => String(x.id) === current) && h(LibraryViewer, { photos: items, photo: items.find(x => String(x.id) === current), index: items.findIndex(x => String(x.id) === current), total: items.length, album: "\u041C\u043E\u0438 \u0444\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u0438", onStep: n => setCurrent(String(items[(items.findIndex(x => String(x.id) === current) + n + items.length) % items.length].id)), onClose: () => setCurrent(null), onChanged: load.reload }));
}
