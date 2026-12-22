import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useLayoutEffect, useState } from "../vendor/preact/hooks.js";
import { me } from "./session.js";
import { get } from "./api.js";
import { navigate, usePath } from "./router.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
import { useNetwork, blocked } from "./network.js";
import { services as builtinServices } from "./servicecatalog.js";
import { AndroidLabPanel, androidLabService, useAndroidLab } from "./androidlab.js";
import { appColor, StoreBrand, StoreCard, StoreFacts, StoreGlyph, StoreIcon, storeKinds } from "./storeparts.js";
const tabs = [["home", "Для вас"], ["miniapp", "Приложения"], ["game", "Игры"], ["plugin", "Плагины"], ["saved", "Избранное"]];
const fleetURL = "/static/games/fleet/index.html";
const serviceUrl = (url) => `/services/${url.slice(1)}`;
function read(key) { try {
    const a = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(a) ? a.filter((v) => typeof v === "string" && (builtinServices.some(s => s.url === v) || v === androidLabService.url || v === fleetURL || /^\/mini-apps\/\d+$/.test(v))) : [];
}
catch {
    return [];
} }
export function ServicesPage({ slug }) {
    const design = useNetwork();
    const lab = useAndroidLab(), services = (lab.ready ? [androidLabService, ...builtinServices] : builtinServices).filter(s => !blocked(design, s.url));
    const path = usePath(), params = new URLSearchParams(path.split("?")[1] ?? "");
    const tab = tabs.some(([id]) => id === params.get("tab")) ? params.get("tab") : "home";
    const category = params.get("category") ?? "", q = params.get("q") ?? "";
    const prefix = `sn-services-${me()?.id ?? 0}`;
    const [favorites, setFavorites] = useState(() => read(prefix + "-favorites")), [recent, setRecent] = useState(() => read(prefix + "-recent")), [notice, setNotice] = useState("");
    const [draft, setDraft] = useState(q);
    useLayoutEffect(() => setDraft(q), [q]);
    const kind = ["miniapp", "game", "plugin"].includes(tab) ? tab : "";
    // Query on the server as well: the directory is paginated/limited, so filtering
    // only a previously loaded first page would silently hide matching apps.
    const endpoint = `/app-directory?view=catalog&kind=${kind}&category=${encodeURIComponent(category)}&q=${encodeURIComponent(q)}`;
    const [catalog, setCatalog] = useState(null), [attempt, setAttempt] = useState(0);
    useEffect(() => { let live = true; void get(endpoint).then(d => { if (live)
        setCatalog({ key: endpoint, items: d.items, error: null }); }, error => { if (live)
        setCatalog({ key: endpoint, items: [], error }); }); return () => { live = false; }; }, [endpoint, attempt]);
    const categories = useLoad(() => get("/app-directory/categories"), []);
    const current = catalog?.key === endpoint ? catalog : null;
    const query = q.trim().toLocaleLowerCase("ru");
    const matches = (name, text, cat) => `${name} ${text} ${cat}`.toLocaleLowerCase("ru").includes(query);
    function filter(next, replace = false) {
        const p = new URLSearchParams();
        const t = next.tab ?? tab, c = next.category ?? category, s = next.q ?? q;
        if (t !== "home")
            p.set("tab", t);
        if (c)
            p.set("category", c);
        if (s)
            p.set("q", s);
        navigate(`/services${p.size ? `?${p}` : ""}`, replace);
    }
    useEffect(() => { if (draft === q)
        return; const timer = window.setTimeout(() => filter({ q: draft }, true), 250); return () => clearTimeout(timer); }, [draft, q, tab, category]);
    function save(key, value) { try {
        localStorage.setItem(prefix + key, JSON.stringify(value));
    }
    catch {
        setNotice("Не удалось сохранить выбор на этом устройстве.");
    } }
    function favorite(url) { const next = favorites.includes(url) ? favorites.filter(x => x !== url) : [...favorites, url]; setFavorites(next); save("-favorites", next); }
    function visit(url) { const next = [url, ...recent.filter(x => x !== url)].slice(0, 6); setRecent(next); save("-recent", next); }
    const availableCategories = Array.from(new Set([...(tab === "game" || tab === "home" ? ["Стратегии", "Головоломки"] : []), ...(tab === "home" || tab === "saved" || tab === "miniapp" ? services.map(s => s.category) : []), ...(kind ? categories.data?.[kind] ?? [] : Object.values(categories.data ?? {}).flat())]));
    const builtins = services.filter(s => (tab === "home" || tab === "miniapp" || tab === "saved" && favorites.includes(s.url)) && (!category || category === s.category) && matches(s.name, s.text, s.category));
    const apps = (current?.items ?? []).filter(a => tab !== "saved" || favorites.includes(`/mini-apps/${a.id}`));
    const showFleet = (tab === "home" || tab === "game" || tab === "saved" && favorites.includes(fleetURL)) &&
        (!category || category === "Стратегии") && matches("Ледовый рейд", "Морской бой Battleships Дуэль Сонар Офлайн", "Стратегии");
    const offlineGame = (tab === "home" || tab === "game") && (!category || category === "Головоломки") && matches("Офлайн-игры: Тетрис, Змейка, 2048, Сапёр, Судоку", "Игры без интернета, скачивание и сохранение партий", "Головоломки");
    const serviceCard = (s) => h(StoreCard, { key: s.url, name: s.name, description: s.text, category: s.category, url: serviceUrl(s.url), icon: s.icon, color: s.color, saved: favorites.includes(s.url), onSave: () => favorite(s.url), onVisit: () => visit(s.url), tag: s.url === androidLabService.url ? "Mango · устройство подключено" : "От socialnet" });
    const appCard = (a) => h(StoreCard, { key: a.id, name: a.name, description: a.description, category: a.category, url: `/mini-apps/${a.id}`, icon: a.kind === "game" ? "game" : a.kind === "plugin" ? "plugin" : "apps", color: appColor(a.id), saved: favorites.includes(`/mini-apps/${a.id}`), onSave: () => favorite(`/mini-apps/${a.id}`), tag: storeKinds[a.kind] ?? "Приложение" });
    const selected = slug ? services.find(s => s.url === `/${slug}`) : undefined;
    const header = h("header", { class: "store-header" },
        h(StoreBrand, null),
        h("a", { class: "store-developer-link", href: "/developers?tab=apps" }, "\u0420\u0430\u0437\u0440\u0430\u0431\u043E\u0442\u0447\u0438\u043A\u0430\u043C"));
    if (slug === "android-lab")
        return h("section", { class: "app-store" },
            lab.monitor,
            header,
            h("a", { class: "store-back", href: "/services" }, "\u0412\u0441\u0435 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F"),
            h(AndroidLabPanel, { lab: lab }));
    if (slug)
        return h("section", { class: "app-store" },
            lab.monitor,
            header,
            h("a", { class: "store-back", href: "/services" }, "\u0412\u0441\u0435 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F"),
            selected ? h(Fragment, null,
                h("div", { class: "store-detail-heading" },
                    h("div", null,
                        h("span", { class: "store-eyebrow" }, "\u0421\u0415\u0420\u0412\u0418\u0421 SOCIALNET"),
                        h("h1", null, selected.name),
                        h("p", { class: "store-publisher" }, "socialnet"),
                        h("p", null, selected.text)),
                    h(StoreIcon, { name: selected.icon, color: selected.color, large: true })),
                h(StoreFacts, { category: selected.category, kind: "\u0412\u0441\u0442\u0440\u043E\u0435\u043D\u043D\u044B\u0439 \u0441\u0435\u0440\u0432\u0438\u0441", access: "\u0411\u0435\u0437 \u0443\u0441\u0442\u0430\u043D\u043E\u0432\u043A\u0438" }),
                h("div", { class: "store-actions" },
                    h("a", { class: "store-primary", href: selected.url, onClick: () => visit(selected.url) }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0441\u0435\u0440\u0432\u0438\u0441"),
                    h("button", { class: "store-secondary", "aria-pressed": favorites.includes(selected.url), onClick: () => favorite(selected.url) },
                        h(StoreGlyph, { name: "bookmark" }),
                        favorites.includes(selected.url) ? "В избранном" : "В избранное")),
                h("div", { class: "store-detail-banner", style: { "--app-color": selected.color } },
                    h(StoreIcon, { name: selected.icon, color: selected.color, large: true }),
                    h("div", null,
                        h("span", null, "\u0412\u0441\u0435\u0433\u0434\u0430 \u043F\u043E\u0434 \u0440\u0443\u043A\u043E\u0439"),
                        h("h2", null, selected.text),
                        h("p", null, "\u0412\u0441\u0451 \u0432 \u0432\u0430\u0448\u0435\u043C \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0435 socialnet"))),
                h("section", { class: "store-section" },
                    h("h2", null, "\u041E\u0431 \u044D\u0442\u043E\u043C \u0441\u0435\u0440\u0432\u0438\u0441\u0435"),
                    h("p", { class: "store-description" },
                        selected.text,
                        ". \u041E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 \u0441\u0435\u0440\u0432\u0438\u0441 \u0438 \u043F\u0440\u043E\u0434\u043E\u043B\u0436\u0430\u0439\u0442\u0435 \u0440\u0430\u0431\u043E\u0442\u0443 \u0432 \u0441\u0432\u043E\u0451\u043C \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0435 \u2014 \u0443\u0441\u0442\u0430\u043D\u0430\u0432\u043B\u0438\u0432\u0430\u0442\u044C \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u043E\u0435 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u043D\u0435 \u043D\u0443\u0436\u043D\u043E.")),
                h("section", { class: "store-section" },
                    h("h2", null,
                        "\u0422\u0430\u043A\u0436\u0435 \u0432 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u0438 \u00AB",
                        selected.category,
                        "\u00BB"),
                    h("div", { class: "store-grid" }, services.filter(s => s.category === selected.category && s.url !== selected.url).slice(0, 3).map(serviceCard)))) : h("div", { class: "store-empty" },
                h(StoreGlyph, { name: "search" }),
                h("h1", null, "\u0421\u0435\u0440\u0432\u0438\u0441 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D"),
                h("p", null, "\u0412\u0435\u0440\u043D\u0438\u0442\u0435\u0441\u044C \u0432 \u043A\u0430\u0442\u0430\u043B\u043E\u0433, \u0447\u0442\u043E\u0431\u044B \u0432\u044B\u0431\u0440\u0430\u0442\u044C \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435.")),
            notice && h("p", { role: "status" }, notice));
    const browsing = tab === "home" && !q && !category;
    return h("section", { class: "app-store" },
        lab.monitor,
        header,
        h("form", { class: "store-search", role: "search", onSubmit: e => { e.preventDefault(); filter({ q: draft }, true); } },
            h(StoreGlyph, { name: "search" }),
            h("input", { type: "search", "aria-label": "\u041F\u043E\u0438\u0441\u043A \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0439", placeholder: "\u041F\u043E\u0438\u0441\u043A \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0439, \u0438\u0433\u0440 \u0438 \u0441\u0435\u0440\u0432\u0438\u0441\u043E\u0432", value: draft, onInput: e => setDraft(e.currentTarget.value) }),
            draft && h("button", { type: "button", "aria-label": "\u041E\u0447\u0438\u0441\u0442\u0438\u0442\u044C \u043F\u043E\u0438\u0441\u043A", onClick: () => { setDraft(""); filter({ q: "" }, true); } }, "\u00D7")),
        h("nav", { class: "store-tabs", "aria-label": "\u0420\u0430\u0437\u0434\u0435\u043B\u044B \u043C\u0430\u0433\u0430\u0437\u0438\u043D\u0430" }, tabs.map(([id, title]) => h("button", { key: id, "aria-pressed": tab === id, class: tab === id ? "active" : "", onClick: () => filter({ tab: id, category: "" }) }, title))),
        h("div", { class: "store-categories", "aria-label": "\u041A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u0438 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0439" },
            h("button", { "aria-pressed": !category, onClick: () => filter({ category: "" }) }, "\u0412\u0441\u0435 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u0438"),
            availableCategories.map(c => h("button", { key: c, "aria-pressed": category === c, onClick: () => filter({ category: c }) }, c))),
        notice && h("p", { class: "store-notice", role: "status" }, notice),
        browsing && h(Fragment, null,
            h("section", { class: "store-hero" },
                h("div", { class: "store-hero-copy" },
                    h("span", { class: "store-eyebrow" }, "\u0412\u0410\u0428\u0415 \u041F\u0420\u041E\u0421\u0422\u0420\u0410\u041D\u0421\u0422\u0412\u041E \u0412\u041E\u0417\u041C\u041E\u0416\u041D\u041E\u0421\u0422\u0415\u0419"),
                    h("h1", null,
                        "\u041C\u0430\u043B\u0435\u043D\u044C\u043A\u0438\u0435 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F.",
                        h("br", null),
                        "\u0411\u043E\u043B\u044C\u0448\u0438\u0435 \u0432\u043E\u0437\u043C\u043E\u0436\u043D\u043E\u0441\u0442\u0438."),
                    h("p", null, "\u041E\u0431\u0449\u0430\u0439\u0442\u0435\u0441\u044C, \u043E\u0442\u043A\u0440\u044B\u0432\u0430\u0439\u0442\u0435 \u043D\u043E\u0432\u043E\u0435 \u0438 \u043D\u0430\u0445\u043E\u0434\u0438\u0442\u0435 \u0438\u043D\u0441\u0442\u0440\u0443\u043C\u0435\u043D\u0442\u044B \u0434\u043B\u044F \u0441\u0432\u043E\u0438\u0445 \u0438\u0434\u0435\u0439. \u0412\u0441\u0451 \u2014 \u0432 socialnet."),
                    h("a", { href: "/services/music", class: "store-hero-action" }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043C\u0443\u0437\u044B\u043A\u0443"),
                    h("span", { class: "store-hero-caption" }, "\u0412\u0430\u0448\u0430 \u0431\u0438\u0431\u043B\u0438\u043E\u0442\u0435\u043A\u0430, \u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442\u044B \u0438 \u043B\u044E\u0431\u0438\u043C\u044B\u0435 \u0442\u0440\u0435\u043A\u0438")),
                h("div", { class: "store-hero-art", "aria-hidden": "true" },
                    h("span", { class: "store-orbit" }),
                    h("span", { class: "store-art-tile store-art-music" },
                        h(StoreGlyph, { name: "music" })),
                    h("span", { class: "store-art-tile store-art-chat" },
                        h(StoreGlyph, { name: "message" })),
                    h("span", { class: "store-art-tile store-art-play" },
                        h(StoreGlyph, { name: "video" })),
                    h("span", { class: "store-art-tile store-art-photo" },
                        h(StoreGlyph, { name: "photo" })),
                    h("span", { class: "store-art-dot" }))),
            h("div", { class: "store-collections" },
                h("a", { href: "/services?category=%D0%9E%D0%B1%D1%89%D0%B5%D0%BD%D0%B8%D0%B5" },
                    h(StoreGlyph, { name: "message" }),
                    h("span", null,
                        h("strong", null, "\u0411\u043B\u0438\u0436\u0435 \u0434\u0440\u0443\u0433 \u043A \u0434\u0440\u0443\u0433\u0443"),
                        h("small", null, "\u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F, \u0437\u0432\u043E\u043D\u043A\u0438 \u0438 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430"))),
                h("a", { href: "/services?category=%D0%98%D0%BD%D1%81%D1%82%D1%80%D1%83%D0%BC%D0%B5%D0%BD%D1%82%D1%8B" },
                    h(StoreGlyph, { name: "studio" }),
                    h("span", null,
                        h("strong", null, "\u0414\u043B\u044F \u0432\u0430\u0448\u0438\u0445 \u0438\u0434\u0435\u0439"),
                        h("small", null, "\u0421\u043E\u0437\u0434\u0430\u0432\u0430\u0439\u0442\u0435 \u0438 \u0441\u043E\u0431\u0438\u0440\u0430\u0439\u0442\u0435 \u0432\u0430\u0436\u043D\u043E\u0435")))),
            recent.length > 0 && h("section", { class: "store-section" },
                h("div", { class: "store-section-heading" },
                    h("h2", null, "\u041D\u0435\u0434\u0430\u0432\u043D\u043E \u043E\u0442\u043A\u0440\u044B\u0432\u0430\u043B\u0438"),
                    h("span", null, "\u041F\u0440\u043E\u0434\u043E\u043B\u0436\u0430\u0439\u0442\u0435 \u0441 \u0442\u043E\u0433\u043E \u0436\u0435 \u043C\u0435\u0441\u0442\u0430")),
                h("div", { class: "store-grid" }, recent.map(url => services.find(s => s.url === url)).filter((s) => !!s).map(serviceCard)))),
        h("section", { class: "store-section" },
            h("div", { class: "store-section-heading" },
                h("div", null,
                    h("h2", null, q ? `Результаты поиска «${q}»` : category || (tab === "saved" ? "Ваше избранное" : tab === "game" ? "Игры" : tab === "plugin" ? "Плагины для сообществ" : "Приложения на каждый день")),
                    h("p", null, browsing ? "Полезное, интересное и просто нужное" : tab === "saved" ? "Сохранено на этом устройстве" : "Найдите то, что подходит именно вам")),
                (q || category) && h("button", { class: "store-text-button", onClick: () => { setDraft(""); filter({ category: "", q: "" }); } }, "\u0421\u0431\u0440\u043E\u0441\u0438\u0442\u044C \u0444\u0438\u043B\u044C\u0442\u0440\u044B")),
            h("div", { class: "store-grid" },
                showFleet && h(StoreCard, { name: "\u041B\u0435\u0434\u043E\u0432\u044B\u0439 \u0440\u0435\u0439\u0434", description: "\u041C\u043E\u0440\u0441\u043A\u043E\u0439 \u0431\u043E\u0439 \u0441 \u0441\u043E\u043D\u0430\u0440\u043E\u043C \u0438 \u0437\u0430\u043B\u043F\u043E\u043C. \u041F\u0440\u043E\u0442\u0438\u0432 \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0430 \u0438\u043B\u0438 \u0432\u0434\u0432\u043E\u0451\u043C \u043D\u0430 \u043E\u0434\u043D\u043E\u043C \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435.", category: "\u0421\u0442\u0440\u0430\u0442\u0435\u0433\u0438\u0438", url: fleetURL, icon: "game", color: "#126588", saved: favorites.includes(fleetURL), onSave: () => favorite(fleetURL), tag: "\u0418\u0433\u0440\u0430\u0442\u044C \u00B7 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u043E \u043E\u0444\u043B\u0430\u0439\u043D" }),
                offlineGame && h("article", { class: "store-card" },
                    h("a", { class: "store-card-link", "data-external": true, href: "/static/games/index.html" },
                        h(StoreIcon, { name: "game", color: "#bda04d" }),
                        h("div", { class: "store-card-copy" },
                            h("h3", null, "\u041E\u0444\u043B\u0430\u0439\u043D-\u0438\u0433\u0440\u044B"),
                            h("span", { class: "store-card-category" }, "\u0413\u043E\u043B\u043E\u0432\u043E\u043B\u043E\u043C\u043A\u0438"),
                            h("p", null, "\u041B\u0435\u0434\u043E\u0432\u044B\u0439 \u0440\u0435\u0439\u0434, \u0422\u0435\u0442\u0440\u0438\u0441, \u0417\u043C\u0435\u0439\u043A\u0430, 2048, \u0421\u0430\u043F\u0451\u0440 \u0438 \u0421\u0443\u0434\u043E\u043A\u0443. \u0421\u043A\u0430\u0447\u0430\u0439\u0442\u0435 \u0438\u0433\u0440\u044B \u0434\u043B\u044F \u0437\u0430\u043F\u0443\u0441\u043A\u0430 \u0431\u0435\u0437 \u0438\u043D\u0442\u0435\u0440\u043D\u0435\u0442\u0430."),
                            h("span", { class: "store-card-tag" }, "6 \u0438\u0433\u0440 \u00B7 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u0435 \u043F\u0430\u0440\u0442\u0438\u0439 \u00B7 \u0443\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0435 \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0430\u043C\u0438")))),
                builtins.map(serviceCard),
                !browsing && apps.map(appCard)),
            !current && h(Loading, null),
            current?.error && h("div", { class: "store-notice" },
                h(ErrorLine, { error: current.error }),
                h("button", { class: "store-secondary", onClick: () => setAttempt(x => x + 1) }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0443 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0430")),
            current && !current.error && !showFleet && !offlineGame && !builtins.length && !apps.length && h("div", { class: "store-empty" },
                h(StoreGlyph, { name: tab === "saved" ? "bookmark" : "search" }),
                h("h3", null, tab === "saved" && !q && !category ? "Соберите свою коллекцию" : "Пока ничего не найдено"),
                h("p", null, tab === "saved" && !q && !category ? "Нажмите на закладку рядом с приложением, чтобы сохранить его здесь." : "Попробуйте другой запрос или выберите другую категорию."),
                (q || category) && h("button", { class: "store-secondary", onClick: () => { setDraft(""); filter({ q: "", category: "" }); } }, "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0432\u0441\u0435"))),
        browsing && apps.length > 0 && h("section", { class: "store-section" },
            h("div", { class: "store-section-heading" },
                h("div", null,
                    h("h2", null, "\u041E\u0442\u043A\u0440\u044B\u0432\u0430\u0439\u0442\u0435 \u043D\u043E\u0432\u044B\u0435 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F"),
                    h("p", null, "\u041E\u0442 \u0440\u0430\u0437\u0440\u0430\u0431\u043E\u0442\u0447\u0438\u043A\u043E\u0432 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430")),
                h("a", { href: "/services?tab=miniapp" }, "\u0412\u0441\u0435 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F")),
            h("div", { class: "store-grid" }, apps.slice(0, 6).map(appCard))),
        h("footer", { class: "store-footer" },
            h(StoreGlyph, { name: "apps" }),
            h("div", null,
                h("strong", null, "\u0415\u0441\u0442\u044C \u0438\u0434\u0435\u044F \u0434\u043B\u044F \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F?"),
                h("p", null, "\u0421\u043E\u0437\u0434\u0430\u0439\u0442\u0435 \u0441\u0432\u043E\u0439 \u0441\u0435\u0440\u0432\u0438\u0441 \u0434\u043B\u044F \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430 socialnet.")),
            h("a", { href: "/developers?tab=apps" }, "\u041A\u0430\u0431\u0438\u043D\u0435\u0442 \u0440\u0430\u0437\u0440\u0430\u0431\u043E\u0442\u0447\u0438\u043A\u0430")));
}
