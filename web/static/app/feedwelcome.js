import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, put, post } from "./api.js";
import { ErrorLine } from "./ui.js";
const topics = ["музыка", "путешествия", "технологии", "игры", "спорт", "фото", "кино", "книги", "карьера"];
export function FeedWelcome({ onSaved }) {
    const [prefs, setPrefs] = useState(), [selected, setSelected] = useState([]), [news, setNews] = useState(false), [communities, setCommunities] = useState([]), [joined, setJoined] = useState([]), [busy, setBusy] = useState(false), [error, setError] = useState(null), [open, setOpen] = useState(false), [saved, setSaved] = useState(false);
    useEffect(() => { let alive = true; void Promise.all([get("/feed/preferences"), get("/feed/news/preferences"), get("/discover/communities")]).then(([p, n, c]) => { if (!alive)
        return; setPrefs(p); setSelected(p.topics); setOpen(!p.onboarding_done && !p.topics.length); setNews(n.enabled); setCommunities(c.items); }, e => { if (alive)
        setError(e); }); return () => { alive = false; }; }, []);
    async function save() { if (!prefs || busy)
        return; setBusy(true); setError(null); try {
        await put("/feed/preferences", { ...prefs, topics: selected });
        const n = await get("/feed/news/preferences");
        await put("/feed/news/preferences", { ...n, enabled: news });
        setSaved(true);
        setOpen(false);
        window.dispatchEvent(new Event("sn-news-preferences"));
        onSaved();
        setCommunities((await get("/discover/communities")).items);
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    async function join(id) { if (busy)
        return; setBusy(true); setError(null); try {
        await post(`/communities/${id}/join`);
        setJoined(old => [...old, id]);
        onSaved();
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    return h("section", { class: "feed-welcome" },
        h("div", { class: "welcome-heading" },
            h("div", null,
                h("strong", null, prefs && !prefs.onboarding_done ? "Соберите свою ленту" : "Ваши интересы"),
                h("small", null, saved ? "Настройки сохранены" : "Темы, сообщества и новости, которые выбираете вы")),
            h("button", { class: "ghost", "aria-expanded": open, onClick: () => setOpen(!open) }, open ? "Свернуть" : "Настроить")),
        h(ErrorLine, { error: error }),
        open && prefs && h("div", { class: "welcome-body" },
            h("h2", null, "\u0427\u0442\u043E \u0432\u0430\u043C \u0438\u043D\u0442\u0435\u0440\u0435\u0441\u043D\u043E?"),
            h("div", { class: "interest-chips" }, [...new Set([...topics, ...selected])].map(t => h("button", { "aria-pressed": selected.includes(t), onClick: () => setSelected(old => old.includes(t) ? old.filter(x => x !== t) : [...old, t]) }, t))),
            h("label", { class: "news-check" },
                h("input", { type: "checkbox", checked: news, onChange: e => setNews(e.currentTarget.checked) }),
                "\u041F\u043E\u043A\u0430\u0437\u044B\u0432\u0430\u0442\u044C \u00AB\u041D\u043E\u0432\u043E\u0441\u0442\u0438 \u0441 \u0418\u0418\u00BB \u0432 \u043C\u043E\u0435\u0439 \u043B\u0435\u043D\u0442\u0435"),
            h("button", { class: "primary", disabled: busy, onClick: () => void save() }, busy ? "Сохраняем…" : "Сохранить интересы"),
            communities.length > 0 && h(Fragment, null,
                h("h2", null, "\u0421\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430 \u0434\u043B\u044F \u0437\u043D\u0430\u043A\u043E\u043C\u0441\u0442\u0432\u0430"),
                h("p", { class: "muted" }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044B\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430 \u0441 \u0443\u0447\u0451\u0442\u043E\u043C \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u044B\u0445 \u0438\u043D\u0442\u0435\u0440\u0435\u0441\u043E\u0432 \u0438 \u0447\u0438\u0441\u043B\u0430 \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432."),
                h("div", { class: "welcome-communities" }, communities.slice(0, 6).map(c => h("article", { key: c.id },
                    h("a", { href: `/c/${c.slug}` },
                        h("span", { class: "community-monogram", "aria-hidden": "true" }, c.name[0]),
                        h("strong", null, c.name)),
                    h("small", null,
                        c.members_count,
                        " \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432"),
                    h("button", { class: "ghost", disabled: busy || joined.includes(c.id), onClick: () => void join(c.id) }, joined.includes(c.id) ? "Вы подписаны" : "Подписаться")))))));
}
