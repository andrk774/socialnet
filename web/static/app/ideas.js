import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, put, del, fullName } from "./api.js";
import { me } from "./session.js";
import { useLocale } from "./i18n.js";
const initial = { mode: "day", topic: "", q: "" };
const modes = ["day", "trending", "personal"];
const svgs = {
    search: "M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Zm-2 5 5 5",
    clear: "m6 6 12 12M6 18 18 6",
    mark: "M6 5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16l-6-4-6 4Z",
    stack: "M9 3h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM3 8v11a2 2 0 0 0 2 2h11",
    play: "M8 5v14l11-7Z",
    gem: "M12 2c.6 6.6 3.5 9.4 10 10-6.5.6-9.4 3.4-10 10C11.4 15.4 8.5 12.6 2 12c6.5-.6 9.4-3.4 10-10Z",
    check: "m4 12 5 5L20 6",
    arrow: "m9 6 6 6-6 6"
};
function SymbolIcon({ name }) {
    return h("svg", { width: "20", height: "20", viewBox: "0 0 24 24", fill: name === "play" ? "currentColor" : "none", stroke: "currentColor", "stroke-width": "1.9", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" },
        h("path", { d: svgs[name] }));
}
function unique(previous, incoming) {
    const ids = new Set(previous.map(item => item.id));
    return previous.concat(incoming.filter(item => {
        if (item.audience !== "everyone" || (!item.photos?.length && !item.videos?.length) || ids.has(item.id))
            return false;
        ids.add(item.id);
        return true;
    }));
}
function IdeaCard({ item, lead, index, saved, pending, disabled, toggle, en }) {
    const [failed, setFailed] = useState(false);
    const photo = item.photos?.[0];
    const video = item.videos?.[0];
    const url = (lead ? photo?.url : photo?.thumb_url) || photo?.url || photo?.thumb_url || video?.poster_url;
    const author = item.community?.name || fullName(item.author);
    const title = item.text?.trim() || video?.title || (en ? "Photo by " : "Фото · ") + author;
    const verb = saved ? (en ? "Remove from Ideas" : "Убрать из идей") : (en ? "Save to private Ideas" : "Сохранить в личные идеи");
    const amount = (item.photos?.length || 0) + (item.videos?.length || 0);
    return h("article", { class: "idea-card" + (lead ? " idea-feature" : "") },
        h("div", { class: "idea-inner" },
            h("a", { class: "idea-open", href: "/p/" + item.id },
                h("div", { class: "idea-art" },
                    url && !failed ? h("img", { src: url, decoding: "async", loading: index < 5 ? "eager" : "lazy", alt: "", onError: () => setFailed(true) }) :
                        h("span", { class: "idea-fallback" },
                            h(SymbolIcon, { name: video ? "play" : "gem" }),
                            video ? (en ? "Watch video" : "Смотреть видео") : (en ? "Open post" : "Открыть запись")),
                    lead ? h("span", { class: "idea-tag" },
                        h(SymbolIcon, { name: "gem" }),
                        en ? "Pick of the day" : "Выбор дня") :
                        (video || amount > 1) && h("span", { class: "idea-tag" },
                            h(SymbolIcon, { name: video ? "play" : "stack" }),
                            amount > 1 ? amount : en ? "Video" : "Видео")),
                h("div", { class: "idea-meta" },
                    h("strong", { dir: "auto" }, title),
                    h("span", null,
                        h("bdi", null, author),
                        !item.community && item.author.username && h("small", null,
                            "@",
                            item.author.username)))),
            h("button", { type: "button", class: "idea-pin", "aria-label": verb + " · " + title.slice(0, 65), title: verb, "aria-pressed": saved, "aria-busy": pending, disabled: pending || disabled, onClick: toggle },
                h(SymbolIcon, { name: saved ? "check" : "mark" }))));
}
// Preserve the keyboard order and already rendered cards when adding another page.
function Mosaic({ items, feature, marks, busy, toggle, en }) {
    const grid = useRef(null);
    useEffect(() => {
        const root = grid.current;
        if (!root || typeof ResizeObserver === "undefined")
            return;
        const observer = new ResizeObserver(entries => {
            for (const entry of entries) {
                const wrapper = entry.target.parentElement;
                if (wrapper)
                    wrapper.style.gridRowEnd = "span " + Math.max(1, Math.ceil((entry.contentRect.height + 16) / 4));
            }
        });
        root.querySelectorAll(".idea-inner").forEach(node => observer.observe(node));
        return () => observer.disconnect();
    }, [items, feature]);
    return h("div", { ref: grid, class: "idea-grid" }, items.map((item, i) => h(IdeaCard, { key: item.id, item: item, lead: feature && i === 0, index: i, en: en, disabled: !marks || !!busy, saved: !!marks?.post_ids.includes(item.id), pending: busy === item.id, toggle: () => toggle(item.id) })));
}
export function IdeasPage({ userId }) {
    const en = useLocale() === "en";
    const tabs = en ? ["Today", "Trending", "For you"] : ["Сегодня", "В тренде", "Для вас"];
    const [query, setQuery] = useState(initial);
    const [input, setInput] = useState("");
    const [topics, setTopics] = useState([]);
    const [items, setItems] = useState([]);
    const [cursor, setCursor] = useState("");
    const [phase, setPhase] = useState("loading");
    const [marks, setMarks] = useState(null);
    const [saveError, setSaveError] = useState(false);
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState(0);
    const [revision, setRevision] = useState(0);
    const generation = useRef(0), writing = useRef(false);
    const pageRequest = useRef(null);
    const track = useRef(null);
    const current = (token) => token === generation.current && me()?.id === userId;
    async function load(next, token) {
        if (!current(token))
            return;
        pageRequest.current?.abort();
        const req = new AbortController();
        pageRequest.current = req;
        if (!next) {
            setItems([]);
            setCursor("");
        }
        setPhase(next ? "more" : "loading");
        const params = new URLSearchParams({ mode: query.mode, limit: "24" });
        if (query.topic)
            params.set("topic", query.topic);
        if (query.q)
            params.set("q", query.q);
        if (next)
            params.set("before", next);
        try {
            const data = await get("/feed/ideas?" + params, req.signal);
            if (req.signal.aborted || !current(token))
                return;
            if (data.topics?.length)
                setTopics(data.topics);
            setItems(old => unique(next ? old : [], data.items || []));
            setCursor(data.next_cursor && data.next_cursor !== next ? data.next_cursor : "");
            setPhase("ready");
        }
        catch (error) {
            if (current(token) && !req.signal.aborted) {
                if (next && error?.code === "invalid_cursor") {
                    setCursor("");
                    setItems([]);
                }
                setPhase("error");
            }
        }
    }
    function refresh() {
        setRevision(x => x + 1);
    }
    useEffect(() => {
        if (!message)
            return;
        const id = window.setTimeout(() => setMessage(""), 4400);
        return () => window.clearTimeout(id);
    }, [message]);
    useEffect(() => {
        const token = ++generation.current;
        const controller = new AbortController();
        setMessage("");
        setSaveError(false);
        setMarks(null);
        void load("", token);
        get("/feed/ideas/saved", controller.signal).then(value => {
            if (current(token))
                setMarks({ ...value, post_ids: value.post_ids || [] });
        }).catch(() => { if (current(token))
            setSaveError(true); });
        const invalidate = () => {
            generation.current++;
            controller.abort();
            pageRequest.current?.abort();
            setItems([]);
            setCursor("");
            setMarks(null);
            setPhase("loading");
            setMessage("");
        };
        const visible = () => document.hidden ? invalidate() : refresh();
        const resume = (event) => { if (event.persisted)
            visible(); };
        document.addEventListener("visibilitychange", visible);
        window.addEventListener("pageshow", resume);
        window.addEventListener("focus", visible);
        return () => {
            generation.current++;
            controller.abort();
            pageRequest.current?.abort();
            document.removeEventListener("visibilitychange", visible);
            window.removeEventListener("pageshow", resume);
            window.removeEventListener("focus", visible);
        };
    }, [query, userId, revision]);
    function update(patch) {
        generation.current++;
        pageRequest.current?.abort();
        setItems([]);
        setPhase("loading");
        setCursor("");
        setQuery(prev => ({ ...prev, ...patch }));
    }
    async function toggle(id) {
        if (!marks || writing.current || me()?.id !== userId)
            return;
        writing.current = true;
        const token = generation.current, remove = marks.post_ids.includes(id);
        const url = "/feed/ideas/saved/" + id;
        setBusy(id);
        setMessage("");
        try {
            const result = remove ? await del(url) : await put(url);
            if (!current(token))
                return;
            const list = marks.post_ids.filter(n => n !== id);
            if (result.saved)
                list.push(id);
            setMarks({ collection_id: result.collection_id, post_ids: list });
            setMessage(result.saved ? (en ? "Saved to private Ideas" : "Сохранено в личную коллекцию «Идеи»") : (en ? "Removed from Ideas" : "Убрано из коллекции «Идеи»"));
            if (result.collection_id !== marks.collection_id && marks.collection_id)
                refresh();
        }
        catch (error) {
            if (!current(token))
                return;
            const status = error?.status;
            if (status === 404 || status === 403) {
                setItems(v => v.filter(row => row.id !== id));
                setMessage(en ? "Post is no longer available" : "Запись больше недоступна");
            }
            else if (status === 409 || status === 422) {
                setMessage(en ? "The collection is full. Remove an item to continue." : "В коллекции уже 200 материалов. Освободите место для новой идеи.");
            }
            else {
                setMessage(en ? "Could not update your collection. Please try again." : "Не удалось изменить коллекцию. Повторите попытку.");
            }
        }
        finally {
            writing.current = false;
            if (me()?.id === userId) {
                setBusy(0);
                if (!current(token))
                    refresh();
            }
        }
    }
    const filtered = !!query.topic || !!query.q;
    const label = en ? "Search ideas" : "Поиск идей";
    const more = phase === "more";
    const clear = () => { setInput(""); update({ q: "", topic: "" }); if (track.current)
        track.current.scrollLeft = 0; };
    return h("section", { class: "ideas-page", "aria-labelledby": "ideas-title" },
        h("div", { class: "ideas-heading" },
            h("h1", { id: "ideas-title" }, en ? "Ideas" : "Идеи"),
            h("a", { class: "ideas-saved", href: marks?.collection_id ? "/collections/" + marks.collection_id : "/collections" },
                h(SymbolIcon, { name: "mark" }),
                marks?.collection_id ? (en ? "Saved" : "Сохранённые") : (en ? "Collections" : "Коллекции"))),
        h("div", { class: "ideas-tools" },
            h("div", { class: "ideas-modes", role: "group", "aria-label": en ? "Selection" : "Подборка" }, modes.map((v, i) => h("button", { key: v, type: "button", "aria-pressed": query.mode === v, onClick: () => { if (v !== query.mode)
                    update({ mode: v }); } }, tabs[i]))),
            h("form", { role: "search", onSubmit: e => { e.preventDefault(); update({ q: input.trim() }); } },
                h("input", { "aria-label": label, type: "search", value: input, maxLength: 64, placeholder: label, onInput: e => { setInput(e.currentTarget.value); if (!e.currentTarget.value && query.q)
                        update({ q: "" }); } }),
                h("button", { type: "submit", "aria-label": en ? "Search" : "Найти" },
                    h(SymbolIcon, { name: "search" })))),
        h("div", { class: "ideas-topics", ref: track, role: "group", "aria-label": en ? "Topics" : "Темы" }, [{ id: "", title: en ? "All" : "Все" }, ...topics].map(t => h("button", { type: "button", key: t.id, "aria-pressed": query.topic === t.id, onClick: e => { e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" }); if (t.id !== query.topic)
                update({ topic: t.id }); } }, t.title))),
        filtered && h("div", { class: "ideas-filter" },
            h("span", null, query.q && "«" + query.q + "»"),
            h("button", { type: "button", onClick: clear },
                h(SymbolIcon, { name: "clear" }),
                en ? "Clear filters" : "Сбросить фильтры")),
        saveError && h("div", { role: "alert", class: "ideas-status" },
            en ? "Collection unavailable" : "Не удалось загрузить коллекцию",
            " ",
            h("button", { type: "button", onClick: refresh }, en ? "Retry" : "Повторить")),
        h("div", { role: "status", "aria-live": "polite", class: "ideas-notice", key: message }, message),
        phase === "loading" ? h("div", { class: "ideas-shimmer", role: "status", "aria-label": en ? "Loading" : "Загружаем идеи" }, [1, 2, 3, 4].map(k => h("i", { key: k }))) :
            h(Mosaic, { items: items, marks: marks, busy: busy, feature: query.mode === "day" && !filtered, toggle: toggle, en: en }),
        phase === "error" ? h("div", { class: "ideas-status", role: "alert" },
            en ? "Could not load ideas." : "Не удалось загрузить идеи.",
            " ",
            h("button", { onClick: () => void load(cursor, generation.current) }, en ? "Retry" : "Повторить")) :
            phase === "ready" && !items.length && !cursor ? h("div", { class: "ideas-empty" },
                h(SymbolIcon, { name: "gem" }),
                h("h2", null, filtered ? (en ? "Nothing found" : "Ничего не нашлось") : (en ? "No new ideas yet" : "Новых идей пока нет")),
                h("p", null, filtered ? (en ? "Try another topic or search." : "Попробуйте другую тему или измените запрос.") : (en ? "Public posts with photos or videos will appear here." : "Здесь появятся открытые записи с фотографиями и видео.")),
                filtered ? h("button", { onClick: clear }, en ? "Clear" : "Показать все темы") : h("a", { href: "/" }, en ? "Open feed" : "Открыть ленту")) : cursor && h("div", { class: "ideas-status" },
                h("button", { type: "button", disabled: more, onClick: () => void load(cursor, generation.current) }, more ? (en ? "Loading…" : "Загрузка…") : (en ? "Show more" : "Ещё идеи"))));
}
