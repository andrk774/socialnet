import { celebrate } from "./socialmotion.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, get, put, del, withSessionDeadline } from "./api.js";
import { navigate } from "./router.js";
import { Empty, ErrorLine, Loading } from "./ui.js";
export const artistHref = (name) => `/music/artist?name=${encodeURIComponent(name.trim())}`;
export function ArtistLink({ name, onOpen }) {
    return name.trim() ? h("a", { class: "music-artist-link", href: artistHref(name), onClick: onOpen }, name) : h("span", null, "\u0418\u0441\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u044C \u043D\u0435 \u0443\u043A\u0430\u0437\u0430\u043D");
}
function ArtistPicker() {
    const [query, setQuery] = useState("");
    return h("section", { class: "music-panel artist-picker", "aria-labelledby": "artist-picker-title" },
        h("h1", { id: "artist-picker-title" }, "\u041D\u0430\u0439\u0434\u0438\u0442\u0435 \u0438\u0441\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u044F"),
        h("p", { class: "muted" }, "\u0423\u043A\u0430\u0436\u0438\u0442\u0435 \u0438\u043C\u044F \u0438\u0441\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u044F \u0438\u043B\u0438 \u043E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 \u0435\u0433\u043E \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0443 \u0438\u0437 \u0441\u043F\u0438\u0441\u043A\u0430 \u0442\u0440\u0435\u043A\u043E\u0432."),
        h("form", { onSubmit: e => { e.preventDefault(); if (query.trim())
                navigate(artistHref(query)); } },
            h("label", { htmlFor: "artist-query" }, "\u0418\u043C\u044F \u0438\u0441\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u044F"),
            h("div", { class: "artist-picker-controls" },
                h("input", { id: "artist-query", type: "search", value: query, maxLength: 256, onInput: e => setQuery(e.currentTarget.value), autoComplete: "off", required: true }),
                h("button", { class: "primary", type: "submit", disabled: !query.trim() }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C"))),
        h("a", { href: "/music" }, "\u0412\u0435\u0440\u043D\u0443\u0442\u044C\u0441\u044F \u043A \u043C\u0443\u0437\u044B\u043A\u0435"));
}
export function MusicArtist(props) { return props.name.trim() ? h(ArtistDetails, { key: props.name, ...props }) : h(ArtistPicker, null); }
function artistLoadError(e) { return e instanceof Error && e.name === "AbortError" ? new ApiError(408, "artist_timeout", "Загрузка заняла слишком много времени. Повторите попытку.") : e; }
function ArtistDetails({ name, play, rows }) {
    const [stats, setStats] = useState(null);
    const [tracks, setTracks] = useState([]);
    const [subscribed, setSubscribed] = useState(null), [subscribing, setSubscribing] = useState(false);
    const [next, setNext] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [subscriptionError, setSubscriptionError] = useState(null);
    const pending = useRef(false);
    const alive = useRef(true);
    const heading = useRef(null);
    async function loadSubscription() {
        setSubscriptionError(null);
        try {
            const v = await withSessionDeadline(signal => get(`/music/artist/subscription?name=${encodeURIComponent(name)}`, signal));
            if (alive.current)
                setSubscribed(v.subscribed);
        }
        catch (e) {
            if (alive.current)
                setSubscriptionError(artistLoadError(e));
        }
    }
    async function load(offset = 0) {
        if (pending.current)
            return;
        pending.current = true;
        setLoading(true);
        setError(null);
        try {
            const page = await withSessionDeadline(signal => get(`/music/artist?name=${encodeURIComponent(name)}&offset=${offset}`, signal));
            if (!alive.current)
                return;
            if (!offset)
                setStats(page.stats ?? null);
            setTracks(old => offset ? [...new Map([...old, ...page.items].map(t => [t.id, t])).values()] : page.items);
            setNext(page.next_offset);
        }
        catch (e) {
            if (alive.current)
                setError(artistLoadError(e));
        }
        finally {
            pending.current = false;
            if (alive.current)
                setLoading(false);
        }
    }
    useEffect(() => {
        if (!document.getElementById("music-artist-styles")) {
            const link = document.createElement("link");
            link.id = "music-artist-styles";
            link.rel = "stylesheet";
            link.href = "/static/music-artist.css";
            document.head.append(link);
        }
        heading.current?.focus({ preventScroll: true });
        void loadSubscription();
        void load();
        return () => { alive.current = false; };
    }, []);
    const covers = [...new Set(tracks.map(t => t.cover_large_url || t.cover_url).filter((url) => !!url))].slice(0, 4);
    return h("div", { class: "music-artist-page" },
        h("nav", { class: "artist-breadcrumb", "aria-label": "\u041D\u0430\u0432\u0438\u0433\u0430\u0446\u0438\u044F \u043F\u043E \u043C\u0443\u0437\u044B\u043A\u0435" },
            h("a", { href: "/music" }, "\u041C\u0443\u0437\u044B\u043A\u0430"),
            h("span", { "aria-hidden": "true" }, "/"),
            h("span", null, name || "Исполнитель")),
        h("section", { class: "artist-hero", "aria-labelledby": "artist-name" },
            h("div", { class: "artist-hero-copy" },
                h("span", { class: "artist-eyebrow" }, "\u0418\u0421\u041F\u041E\u041B\u041D\u0418\u0422\u0415\u041B\u042C"),
                h("h1", { id: "artist-name", ref: heading, tabIndex: -1 }, name || "Исполнитель не указан"),
                h("p", null, "\u041C\u0443\u0437\u044B\u043A\u0430, \u043A \u043A\u043E\u0442\u043E\u0440\u043E\u0439 \u0445\u043E\u0447\u0435\u0442\u0441\u044F \u0432\u043E\u0437\u0432\u0440\u0430\u0449\u0430\u0442\u044C\u0441\u044F"),
                h("div", { class: "artist-actions" },
                    h("button", { type: "button", class: "artist-listen", disabled: !tracks.length, onClick: () => play(tracks) },
                        h("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" },
                            h("path", { d: "M8 5v14l11-7z" })),
                        "\u0421\u043B\u0443\u0448\u0430\u0442\u044C",
                        h("span", null,
                            tracks.length,
                            next !== null ? "+" : "")),
                    h("button", { type: "button", class: "artist-follow", disabled: subscribed === null || subscribing || !tracks.length, onClick: async () => { setSubscribing(true); setError(null); try {
                            const path = `/music/artist/subscription?name=${encodeURIComponent(name)}`;
                            if (subscribed)
                                await del(path);
                            else {
                                await put(path, {});
                                celebrate("subscriptions");
                            }
                            setSubscribed(!subscribed);
                        }
                        catch (e) {
                            setError(e);
                        }
                        finally {
                            setSubscribing(false);
                        } } }, subscribed ? "Вы подписаны" : "Подписаться")),
                h("small", { class: "artist-follow-note" }, "\u041D\u043E\u0432\u044B\u0435 \u0437\u0430\u043F\u0438\u0441\u0438 \u043F\u043E\u0434\u043F\u0438\u0441\u043E\u043A \u2014 \u0432 \u0440\u0430\u0437\u0434\u0435\u043B\u0435 \u00AB\u041E\u0431\u043D\u043E\u0432\u043B\u0435\u043D\u0438\u044F\u00BB.")),
            h("div", { class: `artist-artwork ${covers.length > 1 ? "artist-artwork-grid" : ""}`, "aria-label": "\u041E\u0431\u043B\u043E\u0436\u043A\u0438 \u0442\u0440\u0435\u043A\u043E\u0432" }, covers.length ? covers.map(url => h("img", { key: url, src: url, alt: "", loading: "lazy", onError: e => { e.currentTarget.style.visibility = "hidden"; } })) : h("svg", { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.2", "aria-hidden": "true" },
                h("path", { d: "M9 17V5l11-2v12M9 8l11-2" }),
                h("ellipse", { cx: "6", cy: "18", rx: "3", ry: "2" }),
                h("ellipse", { cx: "17", cy: "16", rx: "3", ry: "2" })))),
        stats && h("section", { class: "music-panel" },
            h("h2", null, "\u0418\u0441\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u044C \u0432 SocialNet"),
            h("p", null,
                "\u0412 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0435 \u00B7 ",
                stats.tracks,
                " \u0442\u0440\u0435\u043A\u043E\u0432 \u00B7 ",
                stats.minutes,
                " \u043C\u0438\u043D"),
            h("p", null,
                "\u0414\u043E\u0431\u0430\u0432\u043B\u0435\u043D\u043E \u0437\u0430 30 \u0434\u043D\u0435\u0439 \u00B7 ",
                stats.added_month,
                stats.listeners_month && h("span", null,
                    " \u00B7 \u0421\u043B\u0443\u0448\u0430\u0442\u0435\u043B\u0435\u0439 \u0437\u0430 30 \u0434\u043D\u0435\u0439 \u00B7 ",
                    stats.listeners_month,
                    "+"))),
        h("section", { class: "music-panel artist-tracks", "aria-labelledby": "artist-tracks-title", "aria-busy": loading },
            h("div", { class: "music-section-head" },
                h("h2", { id: "artist-tracks-title" }, "\u0422\u0440\u0435\u043A\u0438"),
                tracks.length > 0 && h("span", { class: "muted" },
                    tracks.length,
                    next !== null ? "+" : "",
                    " \u0432 \u043F\u043E\u0434\u0431\u043E\u0440\u043A\u0435")),
            h("p", { class: "artist-catalog-note" }, "\u0417\u0430\u043F\u0438\u0441\u0438 \u0438\u0437 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0430 SocialNet, \u043E\u0442 \u043D\u043E\u0432\u044B\u0445 \u0437\u0430\u0433\u0440\u0443\u0437\u043E\u043A \u043A \u0441\u0442\u0430\u0440\u044B\u043C."),
            h(ErrorLine, { error: error || subscriptionError }),
            tracks.length > 0 && rows(tracks),
            loading && h(Loading, null),
            !loading && !error && !tracks.length && h(Empty, null,
                "\u0417\u0430\u043F\u0438\u0441\u0435\u0439 \u0441 \u044D\u0442\u0438\u043C \u0438\u043C\u0435\u043D\u0435\u043C \u043F\u043E\u043A\u0430 \u043D\u0435\u0442. ",
                h("a", { href: "/music" }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043C\u0443\u0437\u044B\u043A\u0443")),
            !loading && (error || subscriptionError || next !== null) && h("button", { type: "button", class: "ghost artist-load-more", onClick: () => { if (subscriptionError)
                    void loadSubscription(); if (error || !subscriptionError)
                    void load(next ?? 0); } }, error || subscriptionError ? "Повторить" : "Показать ещё")));
}
