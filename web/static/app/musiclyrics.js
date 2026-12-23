import { LearnMedia } from "./learn-media.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, put, post } from "./api.js";
import { useLocale } from "./i18n.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
import { Performance, lyricWord } from "./music-performance.js";
function TimedLines({ cues, elapsed, seek }) {
    const ref = useRef(null);
    const [follow, setFollow] = useState(true);
    const [karaoke, toggle] = useState(false), [offset, shift] = useState(0);
    const en = useLocale() === "en";
    let active = -1;
    for (let i = 0; i < cues.length && cues[i].ms <= elapsed * 1000 + (karaoke ? offset : 0); i++)
        active = i;
    useEffect(() => {
        const list = ref.current;
        if (!list || !follow || active < 0)
            return;
        const row = list.children[active];
        if (row)
            list.scrollTop = row.offsetTop - (list.clientHeight - row.clientHeight) / 2;
    }, [active, follow, cues, karaoke]);
    const current = cues[active], next = cues[active + 1];
    return h(Fragment, null,
        h("button", { type: "button", class: "ghost", "aria-pressed": karaoke, onClick: () => { toggle(!karaoke); setFollow(true); } }, en ? "Karaoke" : "Караоке"),
        karaoke ? h("section", { class: "karaoke-stage", style: { padding: "1rem", marginBlock: ".75rem", background: "#132a31", color: "white", textAlign: "center", borderRadius: "16px", overflowWrap: "anywhere" } },
            h("small", null, en ? "Sing along with the original recording" : "Пойте вместе с оригинальной записью"),
            h("p", { style: { fontSize: "clamp(22px,4vw,34px)", fontWeight: 700, lineHeight: 1.3, color: "#7af1cd" } }, current?.line ? lyricWord(current.line, (elapsed * 1000 + offset - current.ms) / Math.max(1, (next?.ms ?? current.ms + 4000) - current.ms)) : "♫"),
            h(Performance, { en: en }),
            current && next && h("progress", { style: { width: "100%" }, "aria-label": en ? "Line progress" : "Время строки", max: Math.max(1, next.ms - current.ms), value: Math.max(0, elapsed * 1000 + offset - current.ms) }),
            next && h("p", { style: { fontSize: "1.12rem" } },
                next.line || "♫",
                " \u00B7 ",
                Math.ceil((next.ms - offset) / 1000 - elapsed),
                " ",
                en ? "s" : "с"),
            h("div", { class: "row" },
                h("button", { type: "button", class: "ghost", disabled: active < 0, onClick: () => seek(Math.max(0, (current.ms - offset) / 1000)) }, en ? "Repeat line" : "Повторить строку"),
                h("button", { type: "button", class: "ghost", disabled: !next, onClick: () => seek(Math.max(0, (next.ms - offset) / 1000)) }, en ? "Next" : "Дальше")),
            h("label", { style: { color: "white" } },
                en ? "Lyrics advance" : "Опережение текста",
                " \u00B7 ",
                offset,
                " ",
                en ? "ms" : "мс",
                h("input", { type: "range", min: "-2000", max: "2000", step: "100", value: offset, onInput: e => shift(+e.currentTarget.value) }))) : h("div", { class: "lyrics-timed", ref: ref, onWheel: () => setFollow(false), onTouchMove: () => setFollow(false), onKeyDown: e => { if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Tab"].includes(e.key))
                setFollow(false); } }, cues.map((cue, i) => cue.line ?
            h("button", { key: cue.ms, type: "button", "aria-current": i === active ? "true" : undefined, onClick: () => { seek(cue.ms / 1000); setFollow(true); } }, cue.line) :
            h("div", { key: cue.ms, "aria-hidden": "true", class: "lyrics-pause" }))),
        !karaoke && !follow && h("button", { class: "ghost", onClick: () => setFollow(true) }, en ? "Follow lyrics" : "Следить за текстом"));
}
export function MusicLyrics({ id, title, artist, elapsed, seek }) {
    const retry = useRef("");
    const data = useLoad(() => {
        const manual = retry.current === id;
        retry.current = "";
        return get(`/tracks/${encodeURIComponent(id)}/lyrics${manual ? "?retry=1" : ""}`);
    }, [id]);
    const [editing, setEditing] = useState(false), [text, setText] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(null), [saved, setSaved] = useState(false);
    const en = useLocale() === "en", t = (ru, eng) => en ? eng : ru;
    const status = {
        instrumental: t("Инструментальная композиция — без текста.", "Instrumental track."),
        unavailable: t("Поиск текста временно недоступен. Попробуйте позже.", "Lyrics search is temporarily unavailable. Try again later."),
        not_found: t("Текст песни не найден.", "No matching lyrics found."),
        missing_metadata: t("Для поиска нужны название песни и исполнитель.", "Lyrics search needs a song title and artist.")
    };
    const song = data.data;
    return h("section", { class: "music-lyrics" },
        h("h3", null, title),
        h("p", { class: "muted" }, artist),
        h(ErrorLine, { error: data.error || error }),
        data.error ? h("button", { class: "ghost", onClick: data.reload }, t("Повторить загрузку", "Retry")) : !song ? h(Loading, null) : editing ?
            h("form", { onSubmit: async (e) => {
                    e.preventDefault();
                    if (busy)
                        return;
                    setBusy(true);
                    setError(null);
                    try {
                        data.set(await put(`/tracks/${id}/lyrics`, { text }));
                        setEditing(false);
                        setSaved(true);
                    }
                    catch (e) {
                        setError(e);
                    }
                    finally {
                        setBusy(false);
                    }
                } },
                h("label", null,
                    t("Текст песни", "Lyrics"),
                    h("textarea", { maxLength: 20000, rows: 14, value: text, disabled: busy, onInput: e => setText(e.currentTarget.value) })),
                h("p", { class: "muted" }, t("Добавьте текст, который вы вправе публиковать. Поддерживаются отметки времени LRC.", "Only add lyrics you have the right to publish. LRC timestamps are supported.")),
                h("button", { class: "primary", disabled: busy }, busy ? t("Сохраняем…", "Saving…") : t("Сохранить текст", "Save lyrics")),
                h("button", { type: "button", class: "ghost", disabled: busy, onClick: () => setEditing(false) }, t("Отмена", "Cancel"))) : h(Fragment, null,
            (song.text || song.cues?.length) && h(LearnMedia, { key: id, source: "\u043F\u0435\u0441\u043D\u0435", seek: seek, lines: song.cues?.length ? song.cues.map(c => ({ from: c.ms / 1000, text: c.line })) : song.text.split("\n").map(text => ({ text })) }),
            song.text && h(LyricsTranslation, { key: song.text, text: song.cues?.length ? song.cues.map(c => c.line).join("\n") : song.text }),
            song.cues?.length ? h(TimedLines, { cues: song.cues, elapsed: elapsed, seek: seek }) :
                song.text ? h("div", { class: "music-lyrics-text" }, song.text) : h("p", null, status[song.lookup_status || ""] || t("Текст этой песни пока не добавлен.", "No lyrics added yet.")),
            song.source === "LRCLIB" && h("p", { class: "muted" },
                t("Источник", "Source"),
                " \u00B7 ",
                h("a", { href: "https://lrclib.net", target: "_blank", rel: "noopener noreferrer" }, "LRCLIB")),
            (song.lookup_status === "unavailable" || song.lookup_status === "not_found") && h("button", { class: "ghost", onClick: () => { retry.current = id; data.reload(); } }, t("Повторить поиск", "Retry lookup")),
            song.can_edit && h("button", { class: "ghost", onClick: () => { setText(song.text); setEditing(true); setSaved(false); } }, song.text ? t("Редактировать текст", "Edit lyrics") : t("Добавить текст", "Add lyrics")),
            saved && h("p", { role: "status" }, t("Текст сохранён.", "Lyrics saved."))));
}
function LyricsTranslation({ text }) {
    const [busy, setBusy] = useState(false), [translation, setTranslation] = useState(""), [error, setError] = useState(null);
    const en = useLocale() === "en", alive = useRef(true);
    useEffect(() => () => { alive.current = false; }, []);
    async function translate(language) {
        if (busy)
            return;
        setBusy(true);
        setTranslation("");
        setError(null);
        try {
            const chars = Array.from(text);
            while (chars.length && alive.current) {
                const chunk = chars.slice(0, 3600);
                const split = chunk.lastIndexOf("\n");
                const part = chars.splice(0, chars.length > 3600 && split > 1800 ? split + 1 : chunk.length).join("");
                const prompt = "Переведи песню, сохрани переносы строк. Язык — " + language + ". Верни только перевод.\n\n" + part;
                const reply = await post("/ai/generate", { kind: "chat", prompt });
                if (alive.current)
                    setTranslation(value => value + reply.text.trim() + "\n");
            }
        }
        catch (e) {
            if (alive.current)
                setError(e);
        }
        finally {
            if (alive.current)
                setBusy(false);
        }
    }
    return h("details", null,
        h("summary", null, en ? "Translate lyrics" : "Перевести текст песни"),
        h("p", { class: "muted" }, en ? "Choosing a language sends the lyrics to the Mango AI provider. Long texts use multiple requests." : "При выборе языка провайдер Mango AI получит текст песни. Для длинных текстов потребуется несколько запросов."),
        h("div", { class: "network-line" },
            h("button", { disabled: busy, class: "ghost", onClick: () => void translate("русский") }, "\u0420\u0443\u0441\u0441\u043A\u0438\u0439"),
            h("button", { disabled: busy, class: "ghost", onClick: () => void translate("английский") }, "English")),
        busy && h(Loading, null),
        h(ErrorLine, { error: error }),
        translation && h("div", { class: "music-lyrics-text" }, translation));
}
// Saving audio never triggers external lyrics lookup. Only fetch on an explicit
// request and cache the displayed content, without account or edit permissions.
export function OfflineLyrics({ cache, path, id, elapsed, seek }) {
    const [song, setSong] = useState(null), [busy, setBusy] = useState(true), [error, setError] = useState(null);
    const key = path + "/lyrics";
    const live = useRef(true);
    useEffect(() => {
        if (!document.getElementById("music-deck-styles")) {
            const link = document.createElement("link");
            link.id = "music-deck-styles";
            link.rel = "stylesheet";
            link.href = "/static/music-player.css";
            document.head.append(link);
        }
        void caches.open(cache).then(c => c.match(key)).then(r => r?.json()).then(data => {
            if (live.current && data?.text)
                setSong(data);
        }).catch(() => { }).finally(() => { if (live.current)
            setBusy(false); });
        return () => { live.current = false; };
    }, [cache, key]);
    async function toggle() {
        if (busy)
            return;
        setBusy(true);
        setError(null);
        try {
            const c = await caches.open(cache);
            if (song) {
                await c.delete(key);
                setSong(null);
                return;
            }
            const { text, cues, source, lookup_status } = await get(`/tracks/${encodeURIComponent(id)}/lyrics`);
            if (!text?.trim())
                throw new Error(lookup_status === "unavailable" ? "Поиск текста временно недоступен." : "У этого трека пока нет текста.");
            if (!live.current || !await c.match(path))
                return;
            const copy = { text, cues, source };
            await c.put(key, Response.json(copy));
            if (live.current)
                setSong(copy);
        }
        catch (e) {
            if (live.current)
                setError(e);
        }
        finally {
            if (live.current)
                setBusy(false);
        }
    }
    return h("details", { class: "music-lyrics" },
        h("summary", null,
            "\u0422\u0435\u043A\u0441\u0442 \u043F\u0435\u0441\u043D\u0438",
            song ? " · сохранён" : ""),
        song?.cues?.length ? h(TimedLines, { cues: song.cues, elapsed: elapsed, seek: seek }) :
            song ? h("div", { class: "music-lyrics-text" }, song.text) : h("p", { class: "muted" }, "\u0414\u043B\u044F \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u044F \u0442\u0435\u043A\u0441\u0442\u0430 \u043F\u043E\u0442\u0440\u0435\u0431\u0443\u0435\u0442\u0441\u044F \u0438\u043D\u0442\u0435\u0440\u043D\u0435\u0442."),
        song?.source === "LRCLIB" && h("p", { class: "muted" }, "\u0418\u0441\u0442\u043E\u0447\u043D\u0438\u043A \u00B7 LRCLIB"),
        h("button", { class: "link", disabled: busy, onClick: () => void toggle() }, busy ? "Загрузка…" : song ? "Удалить копию текста" : "Сохранить текст офлайн"),
        h(ErrorLine, { error: error }));
}
