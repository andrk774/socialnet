import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";
import { ErrorLine, useLoad } from "./ui.js";
const nouns = {
    sessions: ["сеанс", "сеанса", "сеансов"],
    visitors: ["посетитель", "посетителя", "посетителей"],
    registrations: ["регистрация", "регистрации", "регистраций"],
    hours: ["час с посещениями", "часа с посещениями", "часов с посещениями"]
};
const plurals = new Intl.PluralRules("ru");
export function reportUnit(value, metric) {
    const form = plurals.select(value);
    return nouns[metric][form === "one" ? 0 : form === "few" ? 1 : 2];
}
const dayNames = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const measures = [["active", "Посетители"], ["joined", "Регистрации"], ["departed", "Удаления"]];
function WeeklyReports({ weeks }) {
    return h("details", { class: "ai-weeks" },
        h("summary", null,
            "\u0415\u0436\u0435\u043D\u0435\u0434\u0435\u043B\u044C\u043D\u044B\u0435 \u043E\u0442\u0447\u0451\u0442\u044B \u00B7 ",
            weeks.length),
        h("p", null, "\u0424\u043E\u0440\u043C\u0438\u0440\u0443\u044E\u0442\u0441\u044F \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438 \u0437\u0430 \u043F\u043E\u043B\u043D\u0443\u044E \u043D\u0435\u0434\u0435\u043B\u044E \u0441 \u043F\u043E\u043D\u0435\u0434\u0435\u043B\u044C\u043D\u0438\u043A\u0430, \u043F\u043E UTC. \u0414\u043E\u0441\u0442\u0443\u043F\u043D\u044B \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 12 \u043E\u0442\u0447\u0451\u0442\u043E\u0432."),
        weeks.map(w => h("div", { key: w.monday },
            h("b", null,
                "\u041D\u0435\u0434\u0435\u043B\u044F \u0441 ",
                w.monday),
            measures.map(([k, l]) => h("span", { key: k },
                l,
                " \u00B7 ",
                w[k])))));
}
export function Comparison({ a, days }) {
    const [now, prev] = a.comparison || [];
    if (!now || !prev)
        return null;
    return h("article", { class: "ai-compare" },
        h("h3", null, "\u0421\u0440\u0430\u0432\u043D\u0435\u043D\u0438\u0435 \u043F\u0435\u0440\u0438\u043E\u0434\u043E\u0432"),
        h("p", null,
            "\u041F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 ",
            days,
            " \u0434\u043D. \u0441 \u0443\u0447\u0451\u0442\u043E\u043C \u0441\u0435\u0433\u043E\u0434\u043D\u044F\u0448\u043D\u0435\u0433\u043E \u0434\u043D\u044F \u0438 \u043F\u0440\u0435\u0434\u044B\u0434\u0443\u0449\u0438\u0435 ",
            days,
            " \u0434\u043D."),
        measures.map(([key, name]) => {
            const diff = now[key] - prev[key];
            return h("div", { key: key, class: "ai-values" },
                h("span", null, name),
                h("strong", null,
                    prev[key],
                    " \u2192 ",
                    now[key]),
                h("span", { class: diff ? "ai-diff" : "" },
                    diff > 0 ? "+" : "",
                    diff));
        }),
        h(WeeklyReports, { weeks: a.weeks }));
}
export function Hours({ a }) {
    const [choice, set] = useState(0);
    const slots = Array(168).fill(0);
    for (const v of a.hours || [])
        slots[(v.weekday - 1) * 24 + v.hour] = v.sessions;
    const peak = Math.max(...slots, 1);
    const describe = (i) => dayNames[Math.floor(i / 24)] + " · " + String(i % 24).padStart(2, "0") + ":00 UTC · " + slots[i] + " " + reportUnit(slots[i], "sessions");
    return h("article", { class: "ai-hours" },
        h("h3", null, "\u0410\u043A\u0442\u0438\u0432\u043D\u043E\u0441\u0442\u044C \u043F\u043E \u0447\u0430\u0441\u0430\u043C"),
        h("p", null, "\u0423\u0447\u0438\u0442\u044B\u0432\u0430\u0435\u0442\u0441\u044F \u043E\u0434\u0438\u043D \u0441\u0435\u0430\u043D\u0441 \u0447\u0435\u043B\u043E\u0432\u0435\u043A\u0430 \u0432 \u0442\u0435\u0447\u0435\u043D\u0438\u0435 \u0447\u0430\u0441\u0430. \u0411\u043E\u043B\u0435\u0435 \u043D\u0430\u0441\u044B\u0449\u0435\u043D\u043D\u044B\u0439 \u0446\u0432\u0435\u0442 \u043E\u0437\u043D\u0430\u0447\u0430\u0435\u0442 \u0431\u043E\u043B\u044C\u0448\u0435 \u0441\u0435\u0430\u043D\u0441\u043E\u0432."),
        h("div", { class: "ai-hourbox" },
            h("div", { class: "ai-axis" },
                h("span", null),
                [0, 4, 8, 12, 16, 20].map(n => h("span", { key: n }, n))),
            dayNames.map((d, k) => h("div", { key: d, class: "ai-time" },
                h("span", null, d),
                slots.slice(k * 24, k * 24 + 24).map((v, hour) => {
                    const i = k * 24 + hour;
                    return h("button", { type: "button", key: hour, title: describe(i), "aria-label": describe(i), tabIndex: choice === i ? 0 : -1, onClick: () => set(i), onFocus: () => set(i), onMouseEnter: () => set(i), onKeyDown: e => {
                            const jump = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -24, ArrowDown: 24 };
                            if (jump[e.key]) {
                                e.preventDefault();
                                e.currentTarget.closest(".ai-hourbox")?.querySelectorAll("button")[(i + jump[e.key] + 168) % 168].focus();
                            }
                        }, "aria-pressed": i === choice, style: { "--intensity": (v ? 16 + Math.round(84 * v / peak) : 6) + "%" } });
                })))),
        h("output", null, describe(choice)));
}
const lower = (s) => s.toLocaleLowerCase("ru").replaceAll("ё", "е").trim();
const aliases = { "рф": "россия", "российская федерация": "россия", "сша": "соединенные штаты америки", "белоруссия": "беларусь" };
function Geo({ a }) {
    const [atlas, load] = useState(null);
    const [error, setError] = useState(false);
    const [city, mode] = useState(false);
    const [key, choose] = useState("");
    const [zoom, setZoom] = useState(1);
    useEffect(() => {
        const ctl = new AbortController();
        fetch("/static/audience-atlas.json", { signal: ctl.signal }).then(r => { if (!r.ok)
            throw Error(); return r.json(); }).then(load).catch(() => { if (!ctl.signal.aborted)
            setError(true); });
        return () => ctl.abort();
    }, []);
    const byCountry = (name) => atlas?.regions.find(row => row[1].some(l => lower(l) === (Object.hasOwn(aliases, lower(name)) ? aliases[lower(name)] : lower(name))));
    const pins = [];
    if (atlas && city) {
        for (const place of a.places || []) {
            const country = place.country ? byCountry(place.country) : undefined;
            if (place.country && !country)
                continue;
            const towns = atlas.towns.filter(t => (!country || country[0] === t[0]) && t[1].some(l => lower(l) === lower(place.city)));
            if (towns.length === 1)
                pins.push({ id: "t" + pins.length, title: [place.city, place.country].filter(Boolean).join(", "), count: place.amount, x: towns[0][2], y: towns[0][3] });
        }
    }
    else if (atlas) {
        for (const g of a.groups.filter(g => g.kind === "country")) {
            const row = byCountry(g.label);
            if (row) {
                const existing = pins.find(p => p.id === row[0]);
                if (existing)
                    existing.count += g.count;
                else
                    pins.push({ id: row[0], title: g.label, count: g.count, x: row[2], y: row[3] });
            }
        }
    }
    const selected = pins.find(p => p.id === key) || pins[0];
    const w = 720 / zoom, hh = 360 / zoom;
    const crop = (v, len, max) => Math.max(0, Math.min(max - len, v - len / 2));
    return h("article", { class: "ai-geo" },
        h("h3", null, "\u0413\u0435\u043E\u0433\u0440\u0430\u0444\u0438\u044F \u0430\u0443\u0434\u0438\u0442\u043E\u0440\u0438\u0438"),
        h("div", { class: "ai-toggle" }, ["Страны", "Города"].map((l, i) => h("button", { type: "button", key: l, "aria-pressed": city === !!i, onClick: () => { mode(!!i); choose(""); setZoom(1); } }, l))),
        error ? h("p", { role: "alert" }, "\u041A\u0430\u0440\u0442\u0430 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430. \u0414\u0430\u043D\u043D\u044B\u0435 \u0435\u0441\u0442\u044C \u0432 \u0441\u043F\u0438\u0441\u043A\u0430\u0445 \u043D\u0438\u0436\u0435.") : !atlas ? h("p", null, "\u0417\u0430\u0433\u0440\u0443\u0437\u043A\u0430 \u043A\u0430\u0440\u0442\u044B\u2026") : h(Fragment, null,
            h("svg", { viewBox: [crop(selected?.x || 360, w, 720), crop(selected?.y || 180, hh, 360), w, hh].join(" "), "aria-label": "\u041A\u0430\u0440\u0442\u0430 \u043E\u0442\u043A\u0440\u044B\u0442\u044B\u0445 \u0441\u0432\u0435\u0434\u0435\u043D\u0438\u0439 \u043F\u0440\u043E\u0444\u0438\u043B\u044F", role: "img" },
                atlas.regions.map(r => h("path", { key: r[0], d: r[4], "fill-rule": "evenodd", class: pins.some(p => p.id === r[0]) ? "ai-populated" : "" })),
                pins.map(p => h("circle", { key: p.id, cx: p.x, cy: p.y, r: (5 + Math.min(7, Math.sqrt(p.count))) / zoom, onClick: () => choose(p.id), class: selected === p ? "ai-chosen" : "" },
                    h("title", null,
                        p.title,
                        " \u00B7 ",
                        p.count)))),
            selected ? h("div", { class: "ai-target" },
                h("select", { "aria-label": "\u041C\u0435\u0441\u0442\u043E \u043D\u0430 \u043A\u0430\u0440\u0442\u0435", value: selected.id, onChange: e => choose(e.currentTarget.value) }, pins.map(p => h("option", { value: p.id, key: p.id },
                    p.title,
                    " \u00B7 ",
                    p.count))),
                h("button", { type: "button", onClick: () => setZoom(zoom === 1 ? 3 : 1) }, zoom === 1 ? "Ближе" : "Весь мир")) : h("p", null, "\u041D\u0435\u0442 \u043C\u0435\u0441\u0442 \u0441 \u043E\u0434\u043D\u043E\u0437\u043D\u0430\u0447\u043D\u044B\u043C \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0435\u043C \u0432 \u0441\u043F\u0440\u0430\u0432\u043E\u0447\u043D\u0438\u043A\u0435."),
            h("small", null, "\u041F\u043E\u043A\u0430\u0437\u0430\u043D\u044B \u0446\u0435\u043D\u0442\u0440\u044B \u0441\u0442\u0440\u0430\u043D \u0438 \u0433\u043E\u0440\u043E\u0434\u043E\u0432 \u0438\u0437 \u043E\u0442\u043A\u0440\u044B\u0442\u044B\u0445 \u043F\u0440\u043E\u0444\u0438\u043B\u0435\u0439. \u0421\u043F\u0440\u0430\u0432\u043E\u0447\u043D\u0438\u043A Natural Earth. \u0413\u0435\u043E\u043B\u043E\u043A\u0430\u0446\u0438\u044F \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432 \u043D\u0435 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442\u0441\u044F.")));
}
export function Demographics({ a }) {
    return h("div", { class: "au-grid" },
        h(Geo, { a: a }),
        h("article", null,
            h("h3", null, "\u0417\u0430\u043F\u043E\u043B\u043D\u0435\u043D\u0438\u0435 \u043F\u0440\u043E\u0444\u0438\u043B\u044F"),
            h("strong", { class: "ai-percent" },
                a.completeness,
                "%"),
            h("progress", { max: 100, value: a.completeness, "aria-label": "\u0421\u0440\u0435\u0434\u043D\u044F\u044F \u0437\u0430\u043F\u043E\u043B\u043D\u0435\u043D\u043D\u043E\u0441\u0442\u044C" }),
            h("p", null, "\u0421\u0440\u0435\u0434\u043D\u044F\u044F \u0434\u043E\u043B\u044F \u0437\u0430\u043F\u043E\u043B\u043D\u0435\u043D\u043D\u044B\u0445 \u043F\u043E\u043B\u0435\u0439 \u0438\u0437 \u043F\u044F\u0442\u0438 \u2014 \u0438\u043C\u044F, \u0444\u0430\u043C\u0438\u043B\u0438\u044F, \u0430\u0432\u0430\u0442\u0430\u0440, \u043E\u043F\u0438\u0441\u0430\u043D\u0438\u0435 \u0438 \u0433\u043E\u0440\u043E\u0434."),
            h("h3", null, "\u041F\u043E\u043B \u043F\u043E \u0432\u043E\u0437\u0440\u0430\u0441\u0442\u043D\u044B\u043C \u0433\u0440\u0443\u043F\u043F\u0430\u043C"),
            h("p", null,
                "\u0421\u043E\u0433\u043B\u0430\u0441\u0438\u0435 \u0434\u0430\u043B\u0438 ",
                a.participating,
                ". \u0417\u043D\u0430\u0447\u0435\u043D\u0438\u044F \u043C\u0435\u043D\u044C\u0448\u0435 \u043F\u044F\u0442\u0438 \u0441\u043A\u0440\u044B\u0442\u044B."),
            a.mix?.length ? a.mix.map(g => h("div", { key: g.band + g.gender, class: "ai-values" },
                h("span", null, g.band),
                h("span", null, g.gender),
                h("b", null, g.size))) : h("small", null, "\u041F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0434\u043E\u0441\u0442\u0430\u0442\u043E\u0447\u043D\u043E \u0431\u043E\u043B\u044C\u0448\u0438\u0445 \u0433\u0440\u0443\u043F\u043F.")));
}
export function AudienceChoice() {
    const { data, error, reload } = useLoad(() => get("/users/me/audience-consent"), []);
    const [busy, wait] = useState(false);
    const [failed, fail] = useState(null);
    return h("section", { class: "audience-choice" },
        h("label", null,
            h("input", { type: "checkbox", disabled: !data || busy, checked: !!data?.enabled, onChange: async (e) => {
                    const enabled = e.currentTarget.checked;
                    wait(true);
                    fail(null);
                    try {
                        await put("/users/me/audience-consent", { enabled });
                        reload();
                    }
                    catch (err) {
                        fail(err);
                    }
                    finally {
                        wait(false);
                    }
                } }),
            " \u0423\u0447\u0430\u0441\u0442\u0432\u043E\u0432\u0430\u0442\u044C \u0432 \u0434\u0435\u043C\u043E\u0433\u0440\u0430\u0444\u0438\u0447\u0435\u0441\u043A\u043E\u0439 \u0441\u0442\u0430\u0442\u0438\u0441\u0442\u0438\u043A\u0435"),
        h("p", { class: "muted" }, "\u0420\u0430\u0437\u0440\u0435\u0448\u0430\u044E \u0443\u0447\u0438\u0442\u044B\u0432\u0430\u0442\u044C \u0432\u043E\u0437\u0440\u0430\u0441\u0442 \u0438 \u043F\u043E\u043B \u0432 \u0441\u0432\u043E\u0434\u043D\u044B\u0445 \u043E\u0442\u0447\u0451\u0442\u0430\u0445 \u0434\u043B\u044F \u0430\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0446\u0438\u0438, \u0434\u0430\u0436\u0435 \u0435\u0441\u043B\u0438 \u044F \u0441\u043A\u0440\u044B\u043B \u0438\u0445 \u0432 \u043F\u0440\u043E\u0444\u0438\u043B\u0435. \u0414\u043B\u044F \u0430\u0432\u0442\u043E\u0440\u043E\u0432 \u0443\u0447\u0438\u0442\u044B\u0432\u0430\u044E\u0442\u0441\u044F \u0442\u043E\u043B\u044C\u043A\u043E \u043E\u0431\u0449\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B\u0435 \u043F\u043E\u043B\u044F. \u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0432\u0438\u0434\u0438\u043C\u043E\u0441\u0442\u0438 \u043D\u0435 \u043C\u0435\u043D\u044F\u044E\u0442\u0441\u044F. \u0415\u0441\u043B\u0438 \u0441\u043D\u044F\u0442\u044C \u043E\u0442\u043C\u0435\u0442\u043A\u0443, \u0434\u0430\u043D\u043D\u044B\u0435 \u043F\u0435\u0440\u0435\u0441\u0442\u0430\u043D\u0443\u0442 \u0443\u0447\u0438\u0442\u044B\u0432\u0430\u0442\u044C\u0441\u044F \u0432 \u043D\u043E\u0432\u044B\u0445 \u0440\u0430\u0441\u0447\u0451\u0442\u0430\u0445."),
        busy && h("small", null, "\u0421\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u0435\u2026"),
        h(ErrorLine, { error: failed || error }));
}
