import { h } from "../vendor/preact/index.js";
import { useEffect, useLayoutEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";
import { useLoad, Loading, ErrorLine, Empty } from "./ui.js";
import { recommend } from "./musicrecommendations.js";
function SelectionDialog({ selection, play, rows, onClose }) {
    const dialog = useRef(null);
    const backdropPressed = useRef(false);
    useLayoutEffect(() => {
        const element = dialog.current;
        if (!element)
            return;
        const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const previousOverflow = document.body.style.overflow;
        element.showModal();
        document.body.style.overflow = "hidden";
        element.querySelector(".music-selection-close")?.focus({ preventScroll: true });
        return () => {
            element.close();
            document.body.style.overflow = previousOverflow;
            if (previousFocus?.isConnected)
                previousFocus.focus({ preventScroll: true });
        };
    }, []);
    const outside = (event) => {
        const element = dialog.current;
        if (!element || event.target !== element)
            return false;
        const bounds = element.getBoundingClientRect();
        return event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom;
    };
    return h("dialog", { ref: dialog, class: "music-selection", "aria-labelledby": "music-selection-title", onClose: onClose, onPointerDown: event => { backdropPressed.current = outside(event); }, onClick: event => { if (backdropPressed.current && outside(event))
            dialog.current?.close(); backdropPressed.current = false; } },
        h("div", { class: "music-selection-header" },
            h("header", { class: "music-selection-heading" },
                h("span", { class: "music-selection-cover", "aria-hidden": "true" }, selection.items[0]?.cover_url ? h("img", { src: selection.items[0].cover_url, alt: "" }) : h("svg", { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8" },
                    h("path", { d: "M9 17V5l11-2v12M9 8l11-2" }),
                    h("ellipse", { cx: "6", cy: "18", rx: "3", ry: "2" }),
                    h("ellipse", { cx: "17", cy: "16", rx: "3", ry: "2" }))),
                h("div", { class: "music-selection-title" },
                    h("small", null, "\u041F\u041E\u0414\u0411\u041E\u0420\u041A\u0410"),
                    h("h2", { id: "music-selection-title" }, selection.title),
                    h("span", null,
                        "\u0422\u0440\u0435\u043A\u043E\u0432: ",
                        selection.items.length)),
                h("button", { class: "music-selection-close", type: "button", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u043F\u043E\u0434\u0431\u043E\u0440\u043A\u0443", title: "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u043F\u043E\u0434\u0431\u043E\u0440\u043A\u0443", onClick: () => dialog.current?.close() },
                    h("svg", { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "aria-hidden": "true" },
                        h("path", { d: "m6 6 12 12M18 6 6 18" })))),
            h("button", { class: "music-selection-play", type: "button", disabled: !selection.items.length, onClick: () => play(selection.items) },
                h("svg", { viewBox: "0 0 24 24", fill: "currentColor", "aria-hidden": "true" },
                    h("path", { d: "M8 5v14l11-7z" })),
                "\u0421\u043B\u0443\u0448\u0430\u0442\u044C \u0432\u0441\u0451")),
        h("div", { class: "music-selection-body" }, rows(selection.items)));
}
function YearInMusic() {
    const now = new Date().getUTCFullYear();
    const [year, select] = useState(now);
    const summary = useLoad(() => get("/music/year?year=" + year), [year]);
    const data = summary.data?.year === year ? summary.data : null;
    return h("section", { class: "music-panel" },
        h("div", { class: "network-line" },
            h("h2", null, "\u041C\u043E\u0439 \u0433\u043E\u0434 \u0432 \u043C\u0443\u0437\u044B\u043A\u0435"),
            h("select", { "aria-label": "\u0413\u043E\u0434 \u043F\u0440\u043E\u0441\u043B\u0443\u0448\u0438\u0432\u0430\u043D\u0438\u044F", style: "width:auto", value: year, onChange: e => select(Number(e.currentTarget.value)) }, Array.from({ length: now - 1999 }, (_, i) => h("option", { key: now - i, value: now - i }, now - i)))),
        h(ErrorLine, { error: summary.error }),
        !data && !summary.error && h(Loading, null),
        data && (data.days > 0 ? h("div", null,
            h("p", null,
                "\u0414\u043D\u0435\u0439 \u0441 \u043C\u0443\u0437\u044B\u043A\u043E\u0439 \u2014 ",
                h("strong", null, data.days),
                ". \u0420\u0430\u0437\u043D\u044B\u0445 \u0442\u0440\u0435\u043A\u043E\u0432 \u2014 ",
                h("strong", null, data.tracks),
                "."),
            h("p", { class: "muted" }, "\u041A\u0430\u0436\u0434\u044B\u0439 \u0442\u0440\u0435\u043A \u0443\u0447\u0438\u0442\u044B\u0432\u0430\u0435\u0442\u0441\u044F \u043E\u0434\u0438\u043D \u0440\u0430\u0437 \u0437\u0430 \u0434\u0435\u043D\u044C \u043F\u043E UTC. \u0420\u0435\u0439\u0442\u0438\u043D\u0433 \u0441\u0442\u0440\u043E\u0438\u0442\u0441\u044F \u043F\u043E \u0447\u0438\u0441\u043B\u0443 \u0434\u043D\u0435\u0439 \u043F\u0440\u043E\u0441\u043B\u0443\u0448\u0438\u0432\u0430\u043D\u0438\u044F."),
            h("h3", null, "\u0427\u0430\u0449\u0435 \u0432\u0441\u0435\u0433\u043E \u0441\u043B\u0443\u0448\u0430\u043B\u0438"),
            h("ol", null, data.top_tracks.map(t => h("li", { key: t.id },
                h("a", { href: "/music?track=" + encodeURIComponent(t.id) },
                    t.title,
                    " \u00B7 ",
                    t.artist),
                " ",
                h("small", null,
                    "(",
                    t.days,
                    " \u0434\u043D.)")))),
            data.top_artists.length > 0 && h("div", null,
                h("h3", null, "\u0418\u0441\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u0438"),
                h("ol", null, data.top_artists.map(a => h("li", { key: a.artist },
                    a.artist,
                    " \u00B7 ",
                    a.days,
                    " \u0434\u043D."))))) : h("p", { class: "muted" }, "\u0417\u0430 \u044D\u0442\u043E\u0442 \u0433\u043E\u0434 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442 \u043F\u0440\u043E\u0441\u043B\u0443\u0448\u0438\u0432\u0430\u043D\u0438\u0439.")));
}
const genres = ["Поп", "Рок", "Инди", "Хип-хоп", "Электроника", "Джаз", "Метал", "Фолк", "Другое"];
export function MusicDiscovery({ userId, mine, recent, tab, play, rows }) {
    useEffect(() => { if (!document.getElementById("music-discovery-styles")) {
        const link = document.createElement("link");
        link.id = "music-discovery-styles";
        link.rel = "stylesheet";
        link.href = "/static/music-discovery.css";
        document.head.append(link);
    } }, []);
    const catalog = useLoad(() => get("/music/catalog"), [userId]);
    const [selection, setSelection] = useState(null);
    const prefs = useLoad(() => get("/music/preferences"), [userId]);
    const [prefError, setPrefError] = useState(null), [prefBusy, setPrefBusy] = useState(false);
    const tags = prefs.data?.genres ?? {};
    async function preference(id, change) { if (prefBusy)
        return; setPrefBusy(true); setPrefError(null); try {
        await put(`/music/preferences/${id}`, change);
        prefs.reload();
    }
    catch (e) {
        setPrefError(e);
    }
    finally {
        setPrefBusy(false);
    } }
    const items = catalog.data?.items ?? [];
    const day = new Date().toLocaleDateString("en-CA");
    const history = [...new Map([...recent, ...(prefs.data?.recent ?? [])].map(t => [t.id, t])).values()];
    const rec = recommend(items.filter(t => !prefs.data?.hidden.includes(t.id)), mine, history, `${userId}:${day}`);
    const updates = items.filter(t => prefs.data?.subscriptions.includes(t.artist.trim().toLowerCase()));
    const artists = [...new Set([...recent, ...mine, ...items].map(t => t.artist).filter(Boolean))].slice(0, 12);
    const open = (title, list) => setSelection({ title, items: list });
    const card = (title, list, subtitle) => h("button", { class: "discovery-card", type: "button", "aria-haspopup": "dialog", disabled: !list.length, onClick: () => open(title, list) },
        h("strong", null, title),
        h("span", null, subtitle),
        h("small", null,
            list.length,
            " \u0442\u0440\u0435\u043A\u043E\u0432 \u00B7 \u041E\u0442\u043A\u0440\u044B\u0442\u044C"));
    return h("div", { class: "music-discovery" },
        h(ErrorLine, { error: catalog.error || prefs.error || prefError }),
        !catalog.data && !catalog.error && h(Loading, null),
        (tab === "home" || tab === "overview") && h("section", { class: "music-panel" },
            h("h2", null, "\u0421\u043E\u0431\u0440\u0430\u043D\u043E \u0434\u043B\u044F \u0432\u0430\u0441"),
            h("p", null, "\u041F\u043E \u0432\u0430\u0448\u0435\u0439 \u043C\u0443\u0437\u044B\u043A\u0435 \u0438 \u0438\u0441\u0442\u043E\u0440\u0438\u0438 \u043F\u0440\u043E\u0441\u043B\u0443\u0448\u0438\u0432\u0430\u043D\u0438\u044F \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430. \u041A\u0430\u0442\u0430\u043B\u043E\u0433: \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 500 \u0437\u0430\u0433\u0440\u0443\u0437\u043E\u043A."),
            h("div", { class: "discovery-cards" },
                card("Для вас", rec.forYou, "С учётом ваших прослушиваний"),
                card("Открытия", rec.discover, "Ещё не слушали и не добавляли"),
                card("Плейлист дня", rec.daily, day))),
        (tab === "home" || tab === "updates" || tab === "overview") && h("section", { class: "music-panel" },
            h("h2", null, tab === "updates" ? "Новые записи подписок" : "Новое в каталоге"),
            h("p", null, "\u041D\u0435\u0434\u0430\u0432\u043D\u043E \u0434\u043E\u0431\u0430\u0432\u043B\u0435\u043D\u043D\u044B\u0435 \u0432 socialnet \u0437\u0430\u043F\u0438\u0441\u0438; \u0434\u0430\u0442\u0430 \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0438 \u043C\u043E\u0436\u0435\u0442 \u043E\u0442\u043B\u0438\u0447\u0430\u0442\u044C\u0441\u044F \u043E\u0442 \u0434\u0430\u0442\u044B \u0432\u044B\u043F\u0443\u0441\u043A\u0430."),
            tab === "updates" ? (prefs.data?.subscriptions.length ? (updates.length ? rows(updates) : h(Empty, null, "\u0412 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0445 \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0430\u0445 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0437\u0430\u043F\u0438\u0441\u0435\u0439 \u0432\u0430\u0448\u0438\u0445 \u0438\u0441\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u0435\u0439.")) : h(Empty, null, "\u041F\u043E\u0434\u043F\u0438\u0448\u0438\u0442\u0435\u0441\u044C \u043D\u0430 \u0438\u0441\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u044F \u043D\u0430 \u0435\u0433\u043E \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0435, \u0447\u0442\u043E\u0431\u044B \u0432\u0438\u0434\u0435\u0442\u044C \u043D\u043E\u0432\u044B\u0435 \u0437\u0430\u043F\u0438\u0441\u0438 \u0437\u0434\u0435\u0441\u044C.")) : items.length ? rows(items.slice(0, 8)) : h(Empty, null, "\u0412 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0435 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0437\u0430\u043F\u0438\u0441\u0435\u0439.")),
        (tab === "home" || tab === "radio" || tab === "overview") && h("section", { class: "music-panel" },
            h("h2", null, tab === "radio" ? "Радио по вашей музыке" : "Микс по артистам"),
            tab === "radio" && h("p", null, "\u041C\u0443\u0437\u044B\u043A\u0430\u043B\u044C\u043D\u044B\u0435 \u043E\u0447\u0435\u0440\u0435\u0434\u0438 \u0438\u0437 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0430 socialnet."),
            h("div", { class: "discovery-cards" }, artists.map(artist => { const list = items.filter(t => t.artist === artist); return h("div", { key: artist },
                card(artist, list, "Микс по артисту"),
                list[0]?.cover_url && h("img", { class: "discovery-cover", src: list[0].cover_url, alt: "", loading: "lazy" })); }))),
        (tab === "home" || tab === "radio" || tab === "overview") && h("section", { class: "music-panel" },
            h("h2", null, "\u0416\u0430\u043D\u0440\u044B"),
            h("p", null, "\u041D\u0430\u0437\u043D\u0430\u0447\u044C\u0442\u0435 \u0436\u0430\u043D\u0440\u044B \u0441\u0432\u043E\u0438\u043C \u0442\u0440\u0435\u043A\u0430\u043C \u2014 \u043E\u043D\u0438 \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F \u0432 \u043F\u043E\u0434\u0431\u043E\u0440\u043A\u0430\u0445. \u0416\u0430\u043D\u0440\u044B \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u044E\u0442\u0441\u044F \u0432 \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0435 \u0438 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B \u043D\u0430 \u0434\u0440\u0443\u0433\u0438\u0445 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0430\u0445."),
            h("div", { class: "discovery-cards" }, genres.map(g => card(g, items.filter(t => tags[t.id] === g), "Подборка по жанру"))),
            h("details", null,
                h("summary", null, "\u041D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u0436\u0430\u043D\u0440\u044B"),
                mine.map(t => h("label", { class: "genre-editor", key: t.id },
                    t.artist,
                    " \u2014 ",
                    t.title,
                    h("select", { value: tags[t.id] || "", disabled: prefBusy || !prefs.data, onChange: e => void preference(t.id, { genre: e.currentTarget.value }) },
                        h("option", { value: "" }, "\u041D\u0435 \u0443\u043A\u0430\u0437\u0430\u043D"),
                        genres.map(g => h("option", { value: g }, g))))))),
        tab === "overview" && h(YearInMusic, null),
        h("section", { class: "music-panel" },
            h("details", null,
                h("summary", null, "\u041D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0438"),
                h("p", { class: "muted" }, "\u0421\u043A\u0440\u044B\u0442\u044B\u0435 \u0442\u0440\u0435\u043A\u0438 \u043D\u0435 \u043F\u043E\u043F\u0430\u0434\u0443\u0442 \u0432 \u00AB\u0414\u043B\u044F \u0432\u0430\u0441\u00BB, \u00AB\u041E\u0442\u043A\u0440\u044B\u0442\u0438\u044F\u00BB \u0438 \u00AB\u041F\u043B\u0435\u0439\u043B\u0438\u0441\u0442 \u0434\u043D\u044F\u00BB. \u041C\u0443\u0437\u044B\u043A\u0430 \u043E\u0441\u0442\u0430\u043D\u0435\u0442\u0441\u044F \u0432 \u0432\u0430\u0448\u0435\u0439 \u0431\u0438\u0431\u043B\u0438\u043E\u0442\u0435\u043A\u0435."),
                items.map(t => h("label", { class: "genre-editor", key: t.id },
                    h("span", null,
                        t.artist,
                        " \u2014 ",
                        t.title),
                    h("input", { type: "checkbox", "aria-label": `Не рекомендовать: ${t.title}`, disabled: prefBusy || !prefs.data, checked: prefs.data?.hidden.includes(t.id) ?? false, onChange: e => void preference(t.id, { hidden: e.currentTarget.checked }) }))))),
        selection && h(SelectionDialog, { selection: selection, play: play, rows: rows, onClose: () => setSelection(null) }));
}
