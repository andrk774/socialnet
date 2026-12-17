import { Icon } from "./shellparts.js";
import { attachmentAccept, isPhotoFile, uploadAttachment } from "./attachment-files.js";
import { CommentStickers } from "./commentstickers.js";
import { tr, translate } from "./i18n.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, saveFile } from "./api.js";
import { me } from "./session.js";
import { ErrorLine, Loading, useLoad, duration } from "./ui.js";
import { MediaUpload } from "./uploads.js";
export const stickers = [["hello", "👋", "Привет!"], ["thanks", "🌟", "Спасибо!"], ["hug", "🤗", "Обнимаю"], ["wow", "🚀", "Вот это да!"], ["yes", "🐱", "Всё получится!"], ["sad", "🌧️", "Грустно"]];
export const emptyDraft = () => ({ photos: [], tracks: [], videos: [], documents: [], sticker: "" });
export function Sticker({ id }) { const s = stickers.find(s => s[0] === id); return s ? h("span", { class: `comment-sticker sticker-${s[0]}`, role: "img", "aria-label": s[2] },
    h("span", { "aria-hidden": "true" }, s[1]),
    h("strong", null, s[2])) : null; }
export function CommentMedia({ c }) {
    const [error, setError] = useState(null);
    return h("div", { class: "comment-media" },
        c.sticker && h(Sticker, { id: c.sticker }),
        !!c.photos?.length && h("div", { class: "comment-photo-grid" }, c.photos.map(p => h("a", { key: p.id, href: p.url, target: "_blank", rel: "noopener", "data-external": true },
            h("img", { src: p.thumb_url, alt: tr("Фото в комментарии"), loading: "lazy" })))),
        c.tracks?.map(t => h("div", { key: t.id },
            h("p", null,
                t.artist,
                " \u2014 ",
                t.title),
            h("audio", { controls: true, preload: "none", src: t.url }))),
        c.videos?.map(v => h("div", { key: v.id },
            h("p", null, v.title),
            h("video", { controls: true, playsInline: true, preload: "none", poster: v.poster_url },
                h("source", { src: v.mp4_url || v.hls_url, type: v.mp4_url ? "video/mp4" : "application/vnd.apple.mpegurl" })))),
        c.documents?.map(d => h("button", { key: d.id, class: "link", onClick: () => saveFile(d.url, `${d.title}.${d.ext}`).catch(setError) },
            "\uD83D\uDCCE ",
            d.title,
            ".",
            d.ext)),
        h(ErrorLine, { error: error }));
}
const attachmentIcons = { photos: "photo", tracks: "music", videos: "video", documents: "file", stickers: "sticker" };
export function CommentExtras({ value, onChange, disabled = false }) {
    const [kind, setKind] = useState(null), [error, setError] = useState(null), [busy, setBusy] = useState(false), [query, setQuery] = useState(""), [album, setAlbum] = useState("");
    const dialog = useRef(null);
    const [preview, setPreview] = useState("");
    useEffect(() => () => { if (preview)
        URL.revokeObjectURL(preview); }, [preview]);
    const total = value.photos.length + value.tracks.length + value.videos.length + value.documents.length + (value.personal ? 1 : 0);
    const urls = { photos: "/photos?limit=50", tracks: `/users/${me()?.id}/music?limit=50`, videos: `/users/${me()?.id}/videos?limit=50`, documents: "/documents?limit=50" };
    const library = useLoad(async () => { if (!kind || kind === "stickers")
        return { items: [], next_cursor: null }; const page = await get(urls[kind]); return { ...page, items: page.items ?? [] }; }, [kind]);
    const albums = useLoad(() => get("/photo-albums"), []);
    useEffect(() => { if (kind) {
        setQuery("");
        setAlbum("");
        dialog.current?.showModal();
    } }, [kind]);
    const close = () => { if (busy)
        return; dialog.current?.close(); setKind(null); setError(null); };
    function select(item, target = kind) { if (!target || target === "stickers" || total >= 10)
        return; const current = value[target]; if ((target === "photos" && item.id === value.personal?.id) || current.some(x => x.id === item.id))
        return; onChange({ ...value, [target]: [...current, item] }); }
    async function more() { if (!kind || kind === "stickers" || !library.data?.next_cursor || busy)
        return; setBusy(true); try {
        const old = library.data;
        const page = await get(urls[kind] + `&${kind === "photos" ? "after" : "before"}=${old.next_cursor}`);
        library.set({ ...page, items: [...old.items, ...page.items] });
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    async function add(file) {
        if (!file || busy || (kind !== "photos" && kind !== "documents") || total >= 10)
            return;
        setBusy(true);
        setError(null);
        const photo = kind === "photos" || isPhotoFile(file);
        try {
            if (photo)
                setPreview(URL.createObjectURL(file));
            const item = await uploadAttachment(photo ? "photo" : "document", file);
            select(item, photo ? "photos" : "documents");
            if (photo && kind === "documents")
                setKind("photos");
            else
                library.reload();
        }
        catch (e) {
            setError(e);
        }
        finally {
            setPreview("");
            setBusy(false);
        }
    }
    return h("div", { class: "comment-extras" },
        h("div", { class: "comment-attachment-toolbar", role: "group", "aria-label": tr("Вложения к комментарию") }, [["photos", tr("Фото")], ["tracks", tr("Музыка")], ["videos", tr("Видео")], ["documents", tr("Файл")], ["stickers", tr("Стикеры")]].map(([id, label]) => h("button", { type: "button", class: "chip", key: id, "aria-label": label, title: label, "aria-haspopup": "dialog", disabled: disabled, onClick: () => setKind(id) },
            h(Icon, { name: attachmentIcons[id] })))),
        h("div", { class: "comment-draft" },
            ["photos", "tracks", "videos", "documents"].flatMap(k => value[k].map(x => h("span", { class: "chip", key: x.id },
                "thumb_url" in x ? h("img", { src: x.thumb_url, alt: tr("Выбранное фото") }) : "title" in x ? x.title : k,
                h("button", { type: "button", disabled: disabled, "aria-label": tr("Убрать вложение"), onClick: () => onChange({ ...value, [k]: value[k].filter(y => y.id !== x.id) }) }, "\u00D7")))),
            value.personal && h("span", { class: "chip" },
                h("img", { src: value.personal.thumb_url || value.personal.url, alt: tr("Предпросмотр стикера") }),
                h("button", { type: "button", disabled: disabled, "aria-label": tr("Убрать стикер"), onClick: () => onChange({ ...value, personal: undefined }) }, "\u00D7")),
            value.sticker && h("span", null,
                h(Sticker, { id: value.sticker }),
                h("button", { type: "button", disabled: disabled, onClick: () => onChange({ ...value, sticker: "" }) }, tr("Убрать стикер")))),
        h("dialog", { class: "comment-attachment-dialog", ref: dialog, "aria-label": tr("Вложения к комментарию"), onCancel: e => { e.preventDefault(); close(); } },
            h("header", null,
                h("h2", null, kind === "stickers" ? tr("Стикеры socialnet") : tr("Прикрепить к комментарию")),
                h("button", { type: "button", disabled: busy, "aria-label": tr("Закрыть вложения"), onClick: close }, "\u00D7")),
            h(ErrorLine, { error: error || library.error }),
            kind === "stickers" ? h(CommentStickers, { busy: busy, working: setBusy, full: total >= 10 && !value.personal, attach: photo => {
                    if (value.photos.some(p => p.id === photo.id)) {
                        setError(new Error(tr("Это вложение уже выбрано")));
                        return;
                    }
                    onChange({ ...value, personal: photo, sticker: "" });
                    close();
                } },
                h("div", { class: "comment-sticker-grid" }, stickers.map(([id, , label]) => h("button", { type: "button", key: id, "aria-label": label, onClick: () => { onChange({ ...value, sticker: id, personal: undefined }); close(); } },
                    h(Sticker, { id: id }))))) : h(Fragment, null,
                h("input", { type: "search", "aria-label": tr("Поиск вложений"), placeholder: tr("Поиск по загруженным файлам"), value: query, onInput: e => setQuery(e.currentTarget.value) }),
                kind === "photos" && h("label", null,
                    tr("Альбом"),
                    h("select", { value: album, onChange: e => setAlbum(e.currentTarget.value) },
                        h("option", { value: "" }, tr("Все фотографии")),
                        albums.data?.items?.map(a => h("option", { value: a.id }, a.title)))),
                (kind === "photos" || kind === "documents") && h("label", { class: "file-btn" },
                    tr("Загрузить с устройства"),
                    h("input", { type: "file", "aria-label": tr("Файл для комментария"), disabled: busy || total >= 10, accept: kind === "photos" ? "image/jpeg,image/png,image/gif" : attachmentAccept, onChange: e => { void add(e.currentTarget.files?.[0]); e.currentTarget.value = ""; } })),
                kind === "documents" && h("small", { class: "muted" }, translate("upload.hint")),
                (kind === "tracks" || kind === "videos") && h("details", null,
                    h("summary", null, tr("Загрузить с устройства")),
                    h(MediaUpload, { kind: kind === "tracks" ? "music" : "video", onUploaded: library.reload })),
                kind === "videos" && h("p", { class: "muted" },
                    tr("Выбрать можно обработанные видео."),
                    h("button", { type: "button", class: "link", onClick: library.reload }, tr("Обновить список"))),
                preview && h("div", { class: "sn-inline-preview", role: "status" },
                    h("img", { src: preview, width: "72", height: "72", alt: "" }),
                    "\u0417\u0430\u0433\u0440\u0443\u0437\u043A\u0430 \u0444\u043E\u0442\u043E\u2026"),
                !library.data ? h(Loading, null) : h("div", { class: kind === "tracks" ? "comment-library sn-audio-list" : "comment-library" },
                    library.data.items.filter(x => (!("status" in x) || x.status === "ready") && (!album || x.album_id === Number(album)) && (!query || [("title" in x ? x.title : ""), ("artist" in x ? x.artist : "")].join(" ").toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))).map(x => h("button", { type: "button", key: x.id, disabled: total >= 10 || busy || (kind !== null && value[kind].some(y => y.id === x.id)), onClick: () => select(x) }, kind === "tracks" && "artist" in x ? h(Fragment, null,
                        x.cover_thumb_url || x.cover_url ? h("img", { src: x.cover_thumb_url || x.cover_url, loading: "lazy", alt: "" }) : h("span", { class: "sn-note" }, "\u266B"),
                        h("span", { class: "sn-audio-label" },
                            h("strong", null, x.title),
                            h("small", null, x.artist)),
                        h("small", null, duration(x.duration_sec)),
                        h("span", { "aria-hidden": "true" }, value.tracks.some(y => y.id === x.id) ? "✓" : "＋")) : h(Fragment, null,
                        "thumb_url" in x ? h("img", { src: x.thumb_url, alt: tr("Фотография") }) : "poster_url" in x ? h("img", { src: x.poster_url, alt: "" }) : null,
                        h("span", null, "title" in x ? x.title : tr("Фотография"))))),
                    !library.data.items.length && h("p", null, tr("В этой библиотеке пока ничего нет. Загрузите файл с устройства."))),
                library.data?.next_cursor && h("button", { type: "button", disabled: busy, onClick: more }, tr("Показать ещё")),
                h("p", { class: "muted" }, translate("comments.selected", { count: total }))),
            h("button", { type: "button", class: "primary", disabled: busy, onClick: close }, tr("Готово"))));
}
