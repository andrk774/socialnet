import { h, Fragment } from '../vendor/preact/index.js';
import { useEffect, useState } from '../vendor/preact/hooks.js';
import { get, put, post } from './api.js';
import { ErrorLine } from './ui.js';
const styles = [['Кратко', 'Перескажи в двух предложениях.'], ['По пунктам', 'Выдели до трёх главных фактов списком.'], ['Просто', 'Объясни простыми словами без профессионального жаргона.'], ['Подробно', 'Связно перескажи фрагмент, сохрани доступные подробности.'], ['Зарплаты и условия', 'Если в новости есть доходы, укажи суммы, валюту, страну или город, уровень опыта, период и до/после налогов. Не додумывай недостающие условия, пометь их как неуказанные. Не выдавай единичный опыт за среднюю зарплату.'], ['Что изменилось', 'Объясни, что нового сообщается и что изменилось.'], ['Почему важно', 'Объясни значение новости, отделяя факты источника от возможных последствий.']];
function NewsCard({ item, ai }) {
    const [style, setStyle] = useState('0'), [question, setQuestion] = useState(''), [answer, setAnswer] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    async function ask(prompt) { if (busy)
        return; setBusy(true); setError(null); setAnswer(''); try {
        const reply = await post('/ai/generate', { kind: 'news', prompt, source_text: `${item.title}\nИсточник: ${item.source}\n${item.excerpt}` });
        setAnswer(reply.text);
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    return h("article", { class: "news-card" },
        h("div", { class: "news-meta" },
            h("span", null,
                item.topic === "career" ? "Жизнь в IT · " : "",
                item.source),
            item.published && h("time", { dateTime: item.published }, new Date(item.published).toLocaleDateString('ru-RU'))),
        h("h3", null,
            h("a", { href: item.url, target: "_blank", rel: "noopener noreferrer" },
                item.title,
                " ",
                h("span", { "aria-hidden": "true" }, "\u2197"))),
        item.excerpt && h("p", { class: "news-excerpt" }, item.excerpt),
        ai && h("details", { class: "news-ai" },
            h("summary", null, "\u2726 \u0420\u0430\u0437\u043E\u0431\u0440\u0430\u0442\u044C \u0441 \u0418\u0418"),
            h("p", { class: "muted" }, "\u0418\u0418 \u043F\u043E\u043B\u0443\u0447\u0438\u0442 \u0444\u0440\u0430\u0433\u043C\u0435\u043D\u0442 \u044D\u0442\u043E\u0439 \u043D\u043E\u0432\u043E\u0441\u0442\u0438 \u0438 \u0432\u0430\u0448 \u0432\u043E\u043F\u0440\u043E\u0441. \u0418\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442\u0441\u044F \u043E\u0431\u0449\u0438\u0439 \u043B\u0438\u043C\u0438\u0442 \u0418\u0418."),
            h("div", { class: "news-actions" },
                h("label", null,
                    "\u0421\u0442\u0438\u043B\u044C \u043F\u0435\u0440\u0435\u0441\u043A\u0430\u0437\u0430",
                    h("select", { value: style, disabled: busy, onChange: e => setStyle(e.currentTarget.value) }, styles.map(([label], i) => h("option", { key: label, value: String(i) }, label)))),
                h("button", { type: "button", class: "primary", disabled: busy || !item.excerpt, onClick: () => void ask(styles[Number(style)][1]) }, busy ? 'Готовим ответ…' : 'Пересказать')),
            h("form", { class: "news-question", onSubmit: e => { e.preventDefault(); if (question.trim())
                    void ask(question.trim()); } },
                h("label", null,
                    "\u0412\u043E\u043F\u0440\u043E\u0441 \u043F\u043E \u043D\u043E\u0432\u043E\u0441\u0442\u0438",
                    h("input", { value: question, maxLength: 500, placeholder: "\u0427\u0442\u043E \u044D\u0442\u043E \u043C\u0435\u043D\u044F\u0435\u0442 \u0434\u043B\u044F \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u0435\u0439?", onInput: e => setQuestion(e.currentTarget.value) })),
                h("button", { type: "submit", disabled: busy || !question.trim() }, "\u0421\u043F\u0440\u043E\u0441\u0438\u0442\u044C")),
            h(ErrorLine, { error: error }),
            answer && h("div", { class: "news-answer", role: "status" },
                h("strong", null, "\u041E\u0442\u0432\u0435\u0442 \u0418\u0418 \u043F\u043E \u0444\u0440\u0430\u0433\u043C\u0435\u043D\u0442\u0443 \u0438\u0441\u0442\u043E\u0447\u043D\u0438\u043A\u0430"),
                h("p", null, answer),
                h("small", null, "\u041F\u0435\u0440\u0435\u0441\u043A\u0430\u0437 \u043C\u043E\u0436\u0435\u0442 \u0441\u043E\u0434\u0435\u0440\u0436\u0430\u0442\u044C \u043E\u0448\u0438\u0431\u043A\u0438. \u0421\u0432\u0435\u0440\u044F\u0439\u0442\u0435\u0441\u044C \u0441 \u043E\u0440\u0438\u0433\u0438\u043D\u0430\u043B\u043E\u043C."))));
}
export function FeedNews() {
    const [prefs, setPrefs] = useState(), [draft, setDraft] = useState(''), [draftShared, setDraftShared] = useState(true), [draftCareer, setDraftCareer] = useState(true), [data, setData] = useState(), [error, setError] = useState(null), [settingsError, setSettingsError] = useState(null), [busy, setBusy] = useState(false), [saving, setSaving] = useState(false), [ai, setAI] = useState(false), [limit, setLimit] = useState(3), [topic, setTopic] = useState("all");
    async function load() { setBusy(true); setError(null); try {
        setData(await get('/feed/news'));
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    useEffect(() => { let alive = true; const init = () => { void get('/feed/news/preferences').then(p => { if (!alive)
        return; setPrefs(p); setDraft(p.sources.join('\n')); setDraftShared(p.shared); setDraftCareer(p.career); if (p.enabled !== false && !p.collapsed) {
        void load();
        void get('/ai/status').then(x => { if (alive)
            setAI(x.text); }).catch(() => { });
    } }, e => { if (alive)
        setSettingsError(e); }); }; init(); window.addEventListener('sn-news-preferences', init); return () => { alive = false; window.removeEventListener('sn-news-preferences', init); }; }, []);
    async function persist(change) { if (!prefs || saving)
        return false; setSaving(true); setSettingsError(null); try {
        const next = await put('/feed/news/preferences', { ...prefs, ...change });
        setPrefs(next);
        if (next.enabled !== false && !next.collapsed && !data) {
            await load();
            void get('/ai/status').then(x => setAI(x.text)).catch(() => { });
        }
        return true;
    }
    catch (e) {
        setSettingsError(e);
        return false;
    }
    finally {
        setSaving(false);
    } }
    async function save() { if (await persist({ shared: draftShared, career: draftCareer, sources: draft.split('\n').map(s => s.trim()).filter(Boolean) })) {
        setLimit(3);
        await load();
    } }
    const visible = data?.items.filter(i => topic === "all" || i.topic === topic) || [];
    if (prefs?.enabled === false)
        return null;
    if (!prefs)
        return settingsError ? h("div", { class: "feed-news" },
            h(ErrorLine, { error: settingsError })) : null;
    return h("section", { class: `feed-news ${prefs.collapsed ? "news-collapsed" : ""}`, "aria-label": "\u041D\u043E\u0432\u043E\u0441\u0442\u0438 \u0441 \u0418\u0418" },
        h("header", { class: "news-heading" },
            h("div", null,
                h("span", { class: "news-kicker" }, "\u0412\u0410\u0428 \u041A\u0420\u0423\u0413\u041E\u0417\u041E\u0420"),
                h("h2", null,
                    "\u041D\u043E\u0432\u043E\u0441\u0442\u0438 \u0441 \u0418\u0418 ",
                    h("span", { "aria-hidden": "true" }, "\u2726")),
                !prefs.collapsed && h("p", null, "\u0422\u0435\u0445\u043D\u043E\u043B\u043E\u0433\u0438\u0438, \u0436\u0438\u0437\u043D\u044C \u0432 IT, \u043A\u0430\u0440\u044C\u0435\u0440\u0430 \u0438 \u0432\u0430\u0448\u0438 \u0438\u0441\u0442\u043E\u0447\u043D\u0438\u043A\u0438")),
            h("div", { class: "news-heading-actions" },
                !prefs.collapsed && h("button", { type: "button", class: "ghost", disabled: busy || saving, onClick: () => void load(), "aria-label": "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C \u043D\u043E\u0432\u043E\u0441\u0442\u0438" }, busy ? 'Загрузка…' : 'Обновить'),
                h("button", { type: "button", class: "ghost", disabled: saving, "aria-expanded": !prefs.collapsed, "aria-controls": "news-content", onClick: () => void persist({ collapsed: !prefs.collapsed }) }, prefs.collapsed ? 'Развернуть' : 'Свернуть блок'))),
        h(ErrorLine, { error: settingsError }),
        !prefs.collapsed && h("div", { id: "news-content" },
            h("details", { class: "news-settings" },
                h("summary", null, "\u041D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u0438\u0441\u0442\u043E\u0447\u043D\u0438\u043A\u0438"),
                h("form", { onSubmit: e => { e.preventDefault(); void save(); } },
                    h("label", { class: "news-check" },
                        h("input", { type: "checkbox", checked: draftShared, disabled: saving, onChange: e => setDraftShared(e.currentTarget.checked) }),
                        " \u0422\u0435\u0445\u043D\u043E\u043B\u043E\u0433\u0438\u0438 \u0438 \u0418\u0418: Google AI \u0438 GitHub"),
                    h("label", { class: "news-check" },
                        h("input", { type: "checkbox", checked: draftCareer, disabled: saving, onChange: e => setDraftCareer(e.currentTarget.checked) }),
                        " \u0416\u0438\u0437\u043D\u044C \u0432 IT: \u0441\u043F\u0435\u0446\u0438\u0430\u043B\u0438\u0441\u0442\u044B, \u043A\u0430\u0440\u044C\u0435\u0440\u0430 \u0438 \u0437\u0430\u0440\u043F\u043B\u0430\u0442\u044B \u00B7 \u0425\u0430\u0431\u0440"),
                    h("label", null,
                        "\u041C\u043E\u0438 RSS / Atom \u0438\u0441\u0442\u043E\u0447\u043D\u0438\u043A\u0438",
                        h("textarea", { rows: 3, value: draft, disabled: saving, onInput: e => setDraft(e.currentTarget.value), placeholder: "https://example.org/feed.xml" })),
                    h("p", { class: "muted" }, "\u0414\u043E 6 HTTPS-\u0430\u0434\u0440\u0435\u0441\u043E\u0432, \u043A\u0430\u0436\u0434\u044B\u0439 \u0441 \u043D\u043E\u0432\u043E\u0439 \u0441\u0442\u0440\u043E\u043A\u0438. \u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u044E\u0442\u0441\u044F \u0432 \u0432\u0430\u0448\u0435\u043C \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0435."),
                    h("div", { class: "row" },
                        h("button", { type: "submit", class: "primary", disabled: saving }, saving ? 'Сохраняем…' : 'Сохранить источники'),
                        h("button", { type: "button", class: "ghost", disabled: saving, onClick: () => void persist({ enabled: false }) }, "\u0421\u043A\u0440\u044B\u0442\u044C \u043D\u043E\u0432\u043E\u0441\u0442\u0438 \u0438\u0437 \u043B\u0435\u043D\u0442\u044B")))),
            h("nav", { class: "news-topics", "aria-label": "\u0422\u0435\u043C\u044B \u043D\u043E\u0432\u043E\u0441\u0442\u0435\u0439" }, [["all", "Все новости"], ["tech", "Технологии и ИИ"], ["career", "Жизнь в IT"], ["personal", "Мои источники"]].map(([value, label]) => h("button", { type: "button", key: value, "aria-pressed": topic === value, onClick: () => { setTopic(value); setLimit(3); } }, label))),
            h(ErrorLine, { error: error }),
            busy && !data && h("p", { role: "status", class: "news-state" }, "\u0417\u0430\u0433\u0440\u0443\u0436\u0430\u0435\u043C \u043D\u043E\u0432\u043E\u0441\u0442\u0438 \u0438\u0437 \u0432\u0430\u0448\u0438\u0445 \u0438\u0441\u0442\u043E\u0447\u043D\u0438\u043A\u043E\u0432\u2026"),
            data && h(Fragment, null,
                data.failed_sources.length > 0 && h("details", { class: "news-source-error" },
                    h("summary", null,
                        "\u0427\u0430\u0441\u0442\u044C \u0438\u0441\u0442\u043E\u0447\u043D\u0438\u043A\u043E\u0432 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430 (",
                        data.failed_sources.length,
                        ")"),
                    h("p", null, "\u041E\u0441\u0442\u0430\u043B\u044C\u043D\u044B\u0435 \u043D\u043E\u0432\u043E\u0441\u0442\u0438 \u043F\u043E\u043A\u0430\u0437\u0430\u043D\u044B. \u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0430\u0434\u0440\u0435\u0441 RSS \u0438\u043B\u0438 \u043F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435 \u043F\u043E\u0437\u0436\u0435."),
                    h("ul", null, data.failed_sources.map(s => h("li", { key: s }, s)))),
                visible.length === 0 && !busy && h("p", { class: "news-state" }, "\u041D\u043E\u0432\u043E\u0441\u0442\u0435\u0439 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442. \u0412\u043A\u043B\u044E\u0447\u0438\u0442\u0435 \u043E\u0431\u0449\u0438\u0435 \u043D\u043E\u0432\u043E\u0441\u0442\u0438 \u0438\u043B\u0438 \u0434\u043E\u0431\u0430\u0432\u044C\u0442\u0435 RSS-\u0438\u0441\u0442\u043E\u0447\u043D\u0438\u043A \u0432 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0430\u0445."),
                visible.slice(0, limit).map(item => h(NewsCard, { key: item.url, item: item, ai: ai })),
                visible.length > 3 && h("button", { type: "button", class: "news-more", onClick: () => setLimit(limit >= visible.length ? 3 : Math.min(limit + 6, visible.length)) }, limit >= visible.length ? 'Показать меньше' : `Ещё новости · ${visible.length - limit}`))));
}
