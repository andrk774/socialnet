import { celebrate } from "./socialmotion.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, put, post } from "./api.js";
import { ErrorLine, useLoad } from "./ui.js";
const topics = ["музыка", "путешествия", "технологии", "игры", "спорт", "фото", "кино", "книги", "карьера"];
export function FeedWelcome({ onSaved, empty }) {
    const [prefs, setPrefs] = useState(), [selected, setSelected] = useState([]), [news, setNews] = useState(false), [communities, setCommunities] = useState([]), [joined, setJoined] = useState([]), [busy, setBusy] = useState(false), [error, setError] = useState(null), [open, setOpen] = useState(false), [saved, setSaved] = useState(false);
    useEffect(() => { let alive = true; void Promise.all([get("/feed/preferences"), get("/feed/news/preferences"), get("/discover/communities")]).then(([p, n, c]) => { if (!alive)
        return; setPrefs(p); setSelected(p.topics); setOpen(!p.onboarding_done && !p.topics.length); setNews(n.enabled); setCommunities(c.items); }, e => { if (alive)
        setError(e); }); return () => { alive = false; }; }, []);
    async function save() {
        if (!prefs || busy)
            return;
        setBusy(true);
        setError(null);
        try {
            const updated = { ...prefs, topics: selected, hidden_topics: prefs.hidden_topics.filter(tag => !selected.includes(tag)),
                reduced_topics: prefs.reduced_topics?.filter(tag => !selected.includes(tag)) };
            await put("/feed/preferences", updated);
            setPrefs(updated);
            const n = await get("/feed/news/preferences");
            await put("/feed/news/preferences", { ...n, enabled: news });
            setSaved(true);
            setOpen(false);
            window.dispatchEvent(new Event("sn-news-preferences"));
            onSaved();
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    async function join(id) { if (busy)
        return; setBusy(true); setError(null); try {
        await post(`/communities/${id}/join`);
        celebrate("subscriptions");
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
            h("button", { class: "primary", disabled: busy, onClick: () => void save() }, busy ? "Сохраняем…" : "Сохранить интересы")),
        (empty || open) && h("div", { class: "welcome-body" },
            h(Discovery, { empty: empty }),
            communities.length > 0 && h(Fragment, null,
                h("h2", null, "\u0421\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430 \u0434\u043B\u044F \u0437\u043D\u0430\u043A\u043E\u043C\u0441\u0442\u0432\u0430"),
                h("p", { class: "muted" }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044B\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430 \u0441 \u0443\u0447\u0451\u0442\u043E\u043C \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u044B\u0445 \u0438\u043D\u0442\u0435\u0440\u0435\u0441\u043E\u0432 \u0438 \u0447\u0438\u0441\u043B\u0430 \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432."),
                h("div", { class: "welcome-communities" }, communities.slice(0, open ? 6 : 3).map(c => h("article", { key: c.id },
                    h("a", { href: `/c/${c.slug}` },
                        h("span", { class: "community-monogram", "aria-hidden": "true" }, c.name[0]),
                        h("strong", null, c.name)),
                    h("small", null,
                        c.members_count,
                        " \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432"),
                    h("button", { class: "ghost", disabled: busy || joined.includes(c.id), onClick: () => void join(c.id) }, joined.includes(c.id) ? "Вы подписаны" : "Подписаться")))))));
}
function Discovery({ empty }) {
    const results = useLoad(() => get("/feed/discover"), []);
    const { popular = [], authors = [] } = results.data ?? {};
    return h("div", { class: "feed-discovery" },
        empty && popular.length > 0 && h(Fragment, null,
            h("h2", null, "\u041F\u043E\u043F\u0443\u043B\u044F\u0440\u043D\u043E\u0435 \u0437\u0430 \u043D\u0435\u0434\u0435\u043B\u044E"),
            h("small", null, "\u041E\u0442\u043A\u0440\u044B\u0442\u044B\u0435 \u0437\u0430\u043F\u0438\u0441\u0438 \u0438\u0437 \u0434\u0440\u0443\u0433\u0438\u0445 \u043B\u0435\u043D\u0442 \u043F\u043E \u0447\u0438\u0441\u043B\u0443 \u0440\u0435\u0430\u043A\u0446\u0438\u0439 \u0438 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0435\u0432"),
            popular.map(p => h("a", { class: "discovery-link", key: p.id, href: `/p/${p.id}` },
                h("strong", null, p.title),
                h("small", null,
                    "\u0420\u0435\u0430\u043A\u0446\u0438\u0438 \u00B7 ",
                    p.reactions,
                    "\u3000\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0438 \u00B7 ",
                    p.comments)))),
        authors.length > 0 && h(Fragment, null,
            h("h2", null, "\u0410\u0432\u0442\u043E\u0440\u044B \u0434\u043B\u044F \u0432\u0430\u0441"),
            h("div", { class: "discovery-authors" }, authors.map(a => h("a", { key: a.username, href: `/u/${encodeURIComponent(a.username)}` },
                h("strong", null, a.name || "@" + a.username),
                h("small", null,
                    "@",
                    a.username,
                    " \u00B7 \u0417\u0430\u043F\u0438\u0441\u0435\u0439 \u0437\u0430 \u043C\u0435\u0441\u044F\u0446 \u2014 ",
                    a.posts))))),
        results.error ? h("button", { class: "link", onClick: results.reload }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0443 \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0439") : null,
        empty && h("a", { href: "/search" }, "\u041D\u0430\u0439\u0442\u0438 \u043B\u044E\u0434\u0435\u0439 \u0438 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430 \u2192"));
}
