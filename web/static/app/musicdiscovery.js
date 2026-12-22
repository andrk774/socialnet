import { useLocale } from "./i18n.js";
import { MusicPrompt } from "./musicprompt.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";
import { useLoad, Loading, ErrorLine, Empty } from "./ui.js";
import { recommend, moods, weeklyPlaylist } from "./musicrecommendations.js";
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
function badgeIcon(i) {
    const icons = ["M9 18V5l11-2v13M9 9l11-2M9 18a3 3 0 1 1-3-3h3zm11-2a3 3 0 1 1-3-3h3z",
        "M3 11v2m4-6v10m5-14v18m5-15v12m4-8v4",
        "M7 2v4m10-4v4M3 10h18M5 4h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2V6q0-2 2-2zm3 11 3 3 5-5",
        "M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"];
    return h("svg", { "aria-hidden": "true", width: "20", height: "20", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.9", "stroke-linecap": "round", "stroke-linejoin": "round" },
        h("path", { d: icons[i] }));
}
function dayLabel(count, en) {
    if (en)
        return count === 1 ? "1 day" : count + " days";
    const d = count % 10;
    return count + " " + (count % 100 >= 11 && count % 100 <= 14 ? "дней" : d === 1 ? "день" : d >= 2 && d <= 4 ? "дня" : "дней");
}
export function YearInMusic({ library = [] } = {}) {
    const now = new Date().getUTCFullYear();
    const [year, select] = useState(now);
    const en = useLocale() === "en";
    const summary = useLoad(() => get("/music/year?year=" + year), [year]);
    const data = summary.data?.year === year ? summary.data : null;
    const top = data?.top_tracks[0];
    const goals = data ? [
        { title: en ? "First track" : "Первая запись", value: data.tracks, target: 1 },
        { title: en ? "A week of music" : "Неделя с музыкой", value: data.days, target: 7 },
        { title: en ? "A month of music" : "Месяц с музыкой", value: data.days, target: 30 },
        { title: en ? "100 unique tracks" : "Сотня разных треков", value: data.tracks, target: 100 },
    ] : [];
    const covers = useMemo(() => new Map(library.map(t => [t.id, t.cover_thumb_url || t.cover_url || ""])), [library]);
    const cover = (id) => covers.get(id) ?? ("/audio-covers/" + encodeURIComponent(id) + ".jpg?size=thumb");
    const trackLink = (id) => "/music?track=" + encodeURIComponent(id);
    return h("section", { class: "music-year" },
        h("header", { class: "year-cover" },
            h("div", { class: "year-vinyl", "aria-hidden": "true" }),
            h("div", { class: "year-heading" },
                h("h2", null, en ? "My year in music" : "Мой год в музыке"),
                h("select", { "aria-label": en ? "Listening year" : "Год прослушивания", value: year, onChange: e => select(Number(e.currentTarget.value)) }, Array.from({ length: now - 1999 }, (_, i) => h("option", { key: now - i, value: now - i }, now - i)))),
            data && data.days > 0 ? h("div", { class: "year-stats" },
                h("div", null,
                    h("strong", null, data.days),
                    en ? "Days with music" : "Дней с музыкой"),
                h("div", null,
                    h("strong", null, data.tracks),
                    en ? "Unique tracks" : "Разных треков")) : data ? h("p", null, en ? "No listening history this year yet." : "За этот год пока нет прослушиваний.") : !summary.error && h(Loading, null),
            top && h("a", { class: "year-lead", href: trackLink(top.id) },
                badgeIcon(1),
                h("span", null,
                    h("small", null, en ? "Top track" : "Трек года"),
                    h("b", null,
                        top.title,
                        " \u00B7 ",
                        top.artist)))),
        !!summary.error && h("div", null,
            h(ErrorLine, { error: summary.error }),
            h("button", { class: "ghost", onClick: summary.reload }, en ? "Retry" : "Повторить")),
        data && data.days > 0 && h("div", { class: "year-body" },
            h("h3", null,
                en ? "Achievements" : "Ваши достижения",
                " ",
                h("small", null,
                    goals.filter(g => g.value >= g.target).length,
                    " / ",
                    goals.length)),
            h("div", { class: "year-goals" }, goals.map((g, i) => {
                const n = Math.min(g.target, g.value);
                return h("div", { key: g.target, class: n === g.target ? "year-goal complete" : "year-goal" },
                    h("div", null,
                        badgeIcon(i),
                        h("span", null,
                            n === g.target ? "✓ " : "",
                            n,
                            " / ",
                            g.target)),
                    h("b", null, g.title),
                    h("progress", { "aria-label": g.title, value: n, max: g.target }));
            })),
            h("div", { class: "year-ranks" },
                h("div", null,
                    h("h3", null, en ? "Most played" : "Чаще всего слушали"),
                    h("ol", null, data.top_tracks.map((t, i) => h("li", { key: t.id },
                        h("a", { href: trackLink(t.id) },
                            h("span", { class: "year-rank" }, i + 1),
                            h("span", { class: "year-art", "aria-hidden": "true" },
                                badgeIcon(0),
                                cover(t.id) && h("img", { key: cover(t.id), loading: "lazy", alt: "", src: cover(t.id), onError: e => e.currentTarget.hidden = true })),
                            h("span", { class: "year-track" },
                                h("b", { title: t.title }, t.title),
                                h("small", { title: t.artist }, t.artist)),
                            h("span", { class: "year-days" }, dayLabel(t.days, en))))))),
                data.top_artists.length > 0 && h("div", null,
                    h("h3", null, en ? "Artists" : "Исполнители"),
                    h("ol", { class: "year-artists" }, data.top_artists.map((a, i) => h("li", { key: a.artist },
                        h("span", { class: "year-rank" }, i + 1),
                        h("div", null,
                            h("b", null, a.artist),
                            h("div", { class: "year-bar", "aria-hidden": "true" },
                                h("div", { style: { width: 100 * a.days / Math.max(1, data.top_artists[0].days) + "%" } }))),
                        h("span", { class: "year-days" }, dayLabel(a.days, en))))))),
            h("p", { class: "muted" }, en ? "Each track counts once per day (UTC). Rankings are based on days listened." : "Каждый трек учитывается один раз за день по UTC. Рейтинг строится по числу дней прослушивания.")));
}
function Concerts() {
    const concerts = useLoad(() => get("/music/concerts"), []);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const items = concerts.data?.items.filter(c => new Date(c.date + "T00:00:00") >= today);
    return h("section", { class: "music-panel" },
        h("h2", null, "\u041C\u043E\u044F \u0430\u0444\u0438\u0448\u0430"),
        h("p", { class: "muted" }, "\u041A\u043E\u043D\u0446\u0435\u0440\u0442\u044B \u0438\u0441\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u0435\u0439 \u0438\u0437 \u0432\u0430\u0448\u0438\u0445 \u043F\u043E\u0434\u043F\u0438\u0441\u043E\u043A \u0438 \u043C\u0443\u0437\u044B\u043A\u0438. \u0414\u0430\u0442\u044B \u0438 \u0441\u0441\u044B\u043B\u043A\u0438 \u0434\u043E\u0431\u0430\u0432\u043B\u044F\u044E\u0442 \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0432\u0448\u0438\u0435 \u0442\u0440\u0435\u043A\u0438 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u0438."),
        h(ErrorLine, { error: concerts.error }),
        !items && !concerts.error && h(Loading, null),
        items && !items.length && h(Empty, null, "\u0411\u043B\u0438\u0436\u0430\u0439\u0448\u0438\u0445 \u043A\u043E\u043D\u0446\u0435\u0440\u0442\u043E\u0432 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442."),
        items?.map(c => h("article", { key: JSON.stringify(c) },
            h("strong", null, c.artist),
            " \u00B7 ",
            h("time", { dateTime: c.date }, new Date(c.date + "T00:00:00").toLocaleDateString()),
            h("p", null,
                c.place,
                " \u00B7 ",
                c.venue,
                " ",
                c.ticket_url?.startsWith("https://") && h("a", { href: c.ticket_url, rel: "noopener noreferrer", target: "_blank" },
                    "\u0411\u0438\u043B\u0435\u0442\u044B \u2197 ",
                    new URL(c.ticket_url).hostname)))));
}
const genres = ["Поп", "Рок", "Инди", "Хип-хоп", "Электроника", "Джаз", "Метал", "Фолк", "Другое"];
export function MusicDiscovery({ userId, mine, recent, tab, play, rows, startWave, waving, current, onHidden }) {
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
    const latestHidden = useRef(onHidden);
    latestHidden.current = onHidden;
    const mounted = useRef(true);
    useEffect(() => () => { mounted.current = false; }, []);
    async function preference(id, change) { if (prefBusy)
        return; setPrefBusy(true); setPrefError(null); try {
        await put(`/music/preferences/${id}`, change);
        if (mounted.current && change.hidden !== undefined)
            latestHidden.current(id, change.hidden);
        prefs.reload();
    }
    catch (e) {
        setPrefError(e);
    }
    finally {
        setPrefBusy(false);
    } }
    const items = catalog.data?.items ?? [];
    const [mode, setMode] = useState("balanced");
    const day = new Date().toLocaleDateString("en-CA");
    const history = [...new Map([...recent, ...(prefs.data?.recent ?? [])].map(t => [t.id, t])).values()];
    const visible = useMemo(() => {
        if (!prefs.data)
            return [];
        const hidden = new Set(prefs.data.hidden);
        return items.filter(t => !hidden.has(t.id));
    }, [catalog.data, prefs.data]);
    const rec = useMemo(() => recommend(visible, mine, history, `${userId}:${day}`, prefs.data), [visible, mine, recent, prefs.data, userId, day]);
    const week = Math.floor((Date.now() / 86400000 + 3) / 7);
    const weekly = useMemo(() => prefs.data ? weeklyPlaylist(visible, mine, history, prefs.data, userId + ":" + week) : [], [visible, mine, recent, prefs.data, userId, week]);
    const updates = items.filter(t => prefs.data?.subscriptions.includes(t.artist.trim().toLowerCase()));
    const availableArtists = new Set(visible.map(t => t.artist).filter(Boolean));
    const artists = [...new Set([...recent, ...mine, ...visible].map(t => t.artist).filter(a => availableArtists.has(a)))].slice(0, 12);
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
        (tab === "browse" || tab === "radio") && h("section", { class: "music-panel" },
            h("h2", null, "\u041C\u043E\u044F \u0432\u043E\u043B\u043D\u0430"),
            h("p", null, "\u0411\u0435\u0441\u043A\u043E\u043D\u0435\u0447\u043D\u0430\u044F \u043E\u0447\u0435\u0440\u0435\u0434\u044C \u0438\u0437 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0430. \u041D\u043E\u0432\u044B\u0435 \u0442\u0440\u0435\u043A\u0438 \u043F\u043E\u0434\u0431\u0438\u0440\u0430\u044E\u0442\u0441\u044F \u043F\u043E \u0432\u0430\u0448\u0435\u0439 \u043C\u0443\u0437\u044B\u043A\u0435, \u0438\u0441\u0442\u043E\u0440\u0438\u0438, \u0436\u0430\u043D\u0440\u0430\u043C \u0438 \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0430\u043C."),
            h("div", { style: "display:flex;flex-wrap:wrap;gap:8px" },
                h("select", { "aria-label": "\u041D\u0430\u0441\u0442\u0440\u043E\u0435\u043D\u0438\u0435 \u0432\u043E\u043B\u043D\u044B", style: "width:auto", value: mode, onChange: e => setMode(e.currentTarget.value) },
                    h("option", { value: "balanced" }, "\u0412\u0441\u0451 \u0432\u043C\u0435\u0441\u0442\u0435"),
                    h("option", { value: "discover" }, "\u0411\u043E\u043B\u044C\u0448\u0435 \u043E\u0442\u043A\u0440\u044B\u0442\u0438\u0439"),
                    h("option", { value: "familiar" }, "\u0411\u043E\u043B\u044C\u0448\u0435 \u0437\u043D\u0430\u043A\u043E\u043C\u043E\u0433\u043E")),
                h("button", { class: "primary", disabled: visible.length < 2 || !prefs.data, onClick: () => startWave({ catalog: items, history: history, genres: tags, subscriptions: prefs.data.subscriptions, hidden: prefs.data.hidden, mode, seed: userId + ":" + Date.now() }) }, waving ? "Перезапустить волну" : "Слушать волну"),
                waving && h("button", { class: "ghost", onClick: () => startWave(null) }, "\u041E\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u044C \u043F\u043E\u043F\u043E\u043B\u043D\u0435\u043D\u0438\u0435 \u043E\u0447\u0435\u0440\u0435\u0434\u0438")),
            waving && current && h("aside", null,
                h("p", null,
                    "\u0421\u0435\u0439\u0447\u0430\u0441 \u0432 \u0432\u043E\u043B\u043D\u0435 \u00B7 ",
                    h("strong", null,
                        current.artist,
                        " \u2014 ",
                        current.title)),
                h("p", { class: "muted" }, prefs.data?.subscriptions.includes(current.artist.trim().toLowerCase()) ?
                    "Вы подписаны на этого исполнителя." : current.in_my_music ? "Трек есть в вашей музыке." :
                    mine.some(t => t.artist.trim().toLowerCase() === current.artist.trim().toLowerCase()) ? "Вы добавляли записи этого исполнителя." : "Подборка из каталога с учётом вашего режима."),
                h("button", { type: "button", class: "link", disabled: prefBusy || !prefs.data, onClick: () => void preference(current.id, { hidden: !prefs.data?.hidden.includes(current.id) }) }, prefs.data?.hidden.includes(current.id) ? "Вернуть в рекомендации" : "Больше не рекомендовать этот трек")),
            prefs.data && catalog.data && visible.length < 2 && h("small", null, "\u041D\u0443\u0436\u043D\u043E \u0445\u043E\u0442\u044F \u0431\u044B \u0434\u0432\u0430 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B\u0445 \u0442\u0440\u0435\u043A\u0430."),
            h("h3", null, "\u041F\u043E \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043D\u0438\u044E"),
            prefs.data && catalog.data && h(MusicPrompt, { key: userId, tracks: visible, tags: tags, open: open }),
            h("p", { class: "muted" }, "\u041F\u043E \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u044F\u043C \u0442\u0440\u0435\u043A\u043E\u0432 \u0438 \u0432\u0430\u0448\u0438\u043C \u0436\u0430\u043D\u0440\u0430\u043C."),
            h("div", { class: "discovery-cards" }, moods.map(m => card(m.title, visible.filter(t => m.pattern.test(t.title + " " + (tags[t.id] ?? ""))).slice(0, 30), "Подборка по настроению")))),
        tab === "updates" && h(Concerts, null),
        (tab === "home" || tab === "browse") && h("section", { class: "music-panel" },
            h("h2", null, "\u0421\u043E\u0431\u0440\u0430\u043D\u043E \u0434\u043B\u044F \u0432\u0430\u0441"),
            h("p", null, "\u0423\u0447\u0438\u0442\u044B\u0432\u0430\u0435\u043C \u0432\u0430\u0448\u0443 \u043C\u0443\u0437\u044B\u043A\u0443, \u0438\u0441\u0442\u043E\u0440\u0438\u044E \u043F\u0440\u043E\u0441\u043B\u0443\u0448\u0438\u0432\u0430\u043D\u0438\u044F, \u0436\u0430\u043D\u0440\u044B \u0438 \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0438. \u0412\u044B\u0431\u0438\u0440\u0430\u0435\u043C \u0438\u0437 500 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0445 \u0437\u0430\u0433\u0440\u0443\u0437\u043E\u043A."),
            h("div", { class: "discovery-cards" },
                card("Для вас", rec.forYou, "С учётом ваших прослушиваний"),
                card("Открытия", rec.discover, "Вне библиотеки и недавней истории"),
                card("Плейлист дня", rec.daily, day),
                card("Микс недели", weekly, "Знакомые песни и открытия по очереди"))),
        (tab === "browse" || tab === "updates") && h("section", { class: "music-panel" },
            h("h2", null, tab === "updates" ? "Новые записи подписок" : "Новое в каталоге"),
            h("p", null, "\u041D\u0435\u0434\u0430\u0432\u043D\u043E \u0434\u043E\u0431\u0430\u0432\u043B\u0435\u043D\u043D\u044B\u0435 \u0432 socialnet \u0437\u0430\u043F\u0438\u0441\u0438; \u0434\u0430\u0442\u0430 \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0438 \u043C\u043E\u0436\u0435\u0442 \u043E\u0442\u043B\u0438\u0447\u0430\u0442\u044C\u0441\u044F \u043E\u0442 \u0434\u0430\u0442\u044B \u0432\u044B\u043F\u0443\u0441\u043A\u0430."),
            tab === "updates" ? (prefs.data?.subscriptions.length ? (updates.length ? rows(updates) : h(Empty, null, "\u0412 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0445 \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0430\u0445 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0437\u0430\u043F\u0438\u0441\u0435\u0439 \u0432\u0430\u0448\u0438\u0445 \u0438\u0441\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u0435\u0439.")) : h(Empty, null, "\u041F\u043E\u0434\u043F\u0438\u0448\u0438\u0442\u0435\u0441\u044C \u043D\u0430 \u0438\u0441\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u044F \u043D\u0430 \u0435\u0433\u043E \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0435, \u0447\u0442\u043E\u0431\u044B \u0432\u0438\u0434\u0435\u0442\u044C \u043D\u043E\u0432\u044B\u0435 \u0437\u0430\u043F\u0438\u0441\u0438 \u0437\u0434\u0435\u0441\u044C.")) : items.length ? rows(items.slice(0, 8)) : h(Empty, null, "\u0412 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0435 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0437\u0430\u043F\u0438\u0441\u0435\u0439.")),
        (tab === "home" || tab === "browse" || tab === "radio") && h("section", { class: "music-panel" },
            h("h2", null, tab === "radio" ? "Радио по вашей музыке" : "Микс по артистам"),
            tab === "radio" && h("p", null, "\u041C\u0443\u0437\u044B\u043A\u0430\u043B\u044C\u043D\u044B\u0435 \u043E\u0447\u0435\u0440\u0435\u0434\u0438 \u0438\u0437 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0430 socialnet."),
            h("div", { class: "discovery-cards" }, artists.map(artist => { const list = visible.filter(t => t.artist === artist); return h("div", { key: artist },
                card(artist, list, "Микс по артисту"),
                list[0]?.cover_url && h("img", { class: "discovery-cover", src: list[0].cover_url, alt: "", loading: "lazy" })); }))),
        (tab === "browse" || tab === "radio") && h("section", { class: "music-panel" },
            h("h2", null, "\u0416\u0430\u043D\u0440\u044B"),
            h("p", null, "\u041D\u0430\u0437\u043D\u0430\u0447\u044C\u0442\u0435 \u0436\u0430\u043D\u0440\u044B \u0441\u0432\u043E\u0438\u043C \u0442\u0440\u0435\u043A\u0430\u043C \u2014 \u043E\u043D\u0438 \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F \u0432 \u043F\u043E\u0434\u0431\u043E\u0440\u043A\u0430\u0445. \u0416\u0430\u043D\u0440\u044B \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u044E\u0442\u0441\u044F \u0432 \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0435 \u0438 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B \u043D\u0430 \u0434\u0440\u0443\u0433\u0438\u0445 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0430\u0445."),
            h("div", { class: "discovery-cards" }, genres.map(g => card(g, visible.filter(t => tags[t.id] === g), "Подборка по жанру"))),
            h("details", null,
                h("summary", null, "\u041D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u0436\u0430\u043D\u0440\u044B"),
                mine.map(t => h("label", { class: "genre-editor", key: t.id },
                    t.artist,
                    " \u2014 ",
                    t.title,
                    h("select", { value: tags[t.id] || "", disabled: prefBusy || !prefs.data, onChange: e => void preference(t.id, { genre: e.currentTarget.value }) },
                        h("option", { value: "" }, "\u041D\u0435 \u0443\u043A\u0430\u0437\u0430\u043D"),
                        genres.map(g => h("option", { value: g }, g))))))),
        h("section", { class: "music-panel" },
            h("details", null,
                h("summary", null, "\u041D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0438"),
                h("p", { class: "muted" }, "\u0421\u043A\u0440\u044B\u0442\u044B\u0435 \u0442\u0440\u0435\u043A\u0438 \u043D\u0435 \u043F\u043E\u043F\u0430\u0434\u0443\u0442 \u0432 \u0432\u043E\u043B\u043D\u0443, \u043C\u0438\u043A\u0441\u044B \u0438 \u043F\u0435\u0440\u0441\u043E\u043D\u0430\u043B\u044C\u043D\u044B\u0435 \u043F\u043E\u0434\u0431\u043E\u0440\u043A\u0438. \u041C\u0443\u0437\u044B\u043A\u0430 \u043E\u0441\u0442\u0430\u043D\u0435\u0442\u0441\u044F \u0432 \u0432\u0430\u0448\u0435\u0439 \u0431\u0438\u0431\u043B\u0438\u043E\u0442\u0435\u043A\u0435."),
                items.map(t => h("label", { class: "genre-editor", key: t.id },
                    h("span", null,
                        t.artist,
                        " \u2014 ",
                        t.title),
                    h("input", { type: "checkbox", "aria-label": `Не рекомендовать: ${t.title}`, disabled: prefBusy || !prefs.data, checked: prefs.data?.hidden.includes(t.id) ?? false, onChange: e => void preference(t.id, { hidden: e.currentTarget.checked }) }))))),
        selection && h(SelectionDialog, { selection: selection, play: play, rows: rows, onClose: () => setSelection(null) }));
}
