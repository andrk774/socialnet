import { h, Fragment } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
export function MusicLyrics({ id, title, artist }) {
    const data = useLoad(() => get(`/tracks/${id}/lyrics`), [id]);
    const [editing, setEditing] = useState(false), [text, setText] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(null), [saved, setSaved] = useState(false);
    return h("section", { class: "music-lyrics" },
        h("h3", null, title),
        h("p", { class: "muted" }, artist),
        h(ErrorLine, { error: data.error || error }),
        data.error ? h("button", { class: "ghost", onClick: data.reload }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0443") : !data.data ? h(Loading, null) : editing ? h("form", { onSubmit: async (e) => { e.preventDefault(); if (busy)
                return; setBusy(true); setError(null); try {
                data.set(await put(`/tracks/${id}/lyrics`, { text }));
                setEditing(false);
                setSaved(true);
            }
            catch (e) {
                setError(e);
            }
            finally {
                setBusy(false);
            } } },
            h("label", null,
                "\u0422\u0435\u043A\u0441\u0442 \u043F\u0435\u0441\u043D\u0438",
                h("textarea", { maxLength: 20000, rows: 14, value: text, disabled: busy, onInput: e => setText(e.currentTarget.value) })),
            h("p", { class: "muted" }, "\u0414\u043E\u0431\u0430\u0432\u044C\u0442\u0435 \u0442\u0435\u043A\u0441\u0442, \u043A\u043E\u0442\u043E\u0440\u044B\u0439 \u0432\u044B \u0432\u043F\u0440\u0430\u0432\u0435 \u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u0442\u044C. \u041F\u0435\u0440\u0435\u043D\u043E\u0441\u044B \u0441\u0442\u0440\u043E\u043A \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u044E\u0442\u0441\u044F."),
            h("button", { class: "primary", disabled: busy }, busy ? "Сохраняем…" : "Сохранить текст"),
            h("button", { type: "button", class: "ghost", disabled: busy, onClick: () => setEditing(false) }, "\u041E\u0442\u043C\u0435\u043D\u0430")) : h(Fragment, null,
            data.data.text ? h("div", { class: "music-lyrics-text" }, data.data.text) : h("p", null, data.data.lookup_status === "instrumental" ? "Инструментальная композиция — без текста." : data.data.lookup_status === "unavailable" ? "Поиск текста временно недоступен. Попробуйте позже." : data.data.lookup_status === "not_found" ? "Текст песни не найден." : data.data.lookup_status === "missing_metadata" ? "Для поиска нужны название песни и исполнитель." : "Текст этой песни пока не добавлен."),
            data.data.source === "LRCLIB" && h("p", { class: "muted" },
                "\u0418\u0441\u0442\u043E\u0447\u043D\u0438\u043A: ",
                h("a", { href: "https://lrclib.net", target: "_blank", rel: "noopener noreferrer" }, "LRCLIB")),
            data.data.lookup_status === "unavailable" && h("button", { class: "ghost", onClick: data.reload }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u043F\u043E\u0438\u0441\u043A"),
            data.data.can_edit && h("button", { class: "ghost", onClick: () => { setText(data.data.text); setEditing(true); setSaved(false); } }, data.data.text ? "Редактировать текст" : "Добавить текст"),
            saved && h("p", { role: "status" }, "\u0422\u0435\u043A\u0441\u0442 \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D.")));
}
