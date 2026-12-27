import { ProductOpinions } from "./plans.js";
import { Exchange } from "./exchange.js";
import { celebrate } from "./socialmotion.js";
import { activeAnimations } from "./api.js";
import { animateCart } from "./gallerymotion.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, post, put } from "./api.js";
import { CoinPromotion } from "./coinpromotion.js";
import { usePath } from "./router.js";
import { useMe } from "./session.js";
import { ErrorLine, Loading } from "./ui.js";
const links = [['/dating', 'Знакомства', 'heart'], ['/market', 'Маркет', 'bag'], ['/ads', 'Реклама', 'spark'], ['/spoken', 'Подкасты и книги', 'audio'], ['/games', 'Игры', 'game'], ['/loyalty', 'Бонусы', 'diamond']];
const shapes = { heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z', bag: 'M5 7h14l2 14H3L5 7Zm3 0V5a4 4 0 0 1 8 0v2', spark: 'm12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3 3-7Z', audio: 'M4 14v-3a8 8 0 0 1 16 0v3M4 12H2v8h4v-8H4Zm16 0h2v8h-4v-8h2Z', game: 'M6 7h12c3 0 5 12 2 13-2 1-4-3-5-3H9c-1 0-3 4-5 3C1 19 3 7 6 7Zm0 5h4m-2-2v4m7-3h.1m3 3h.1', diamond: 'm3 8 4-5h10l4 5-9 13L3 8Zm0 0h18M7 3l5 18 5-18' };
export function DiscoveryIcon({ name }) { return h("svg", { width: "24", height: "24", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.7", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" },
    h("path", { d: shapes[name] || shapes.spark })); }
function Frame({ kind, title, lead, children }) { return h("section", { class: `discover discover-${kind}` },
    h("header", { class: "discover-hero" },
        h("div", null,
            h("span", { class: "discover-eyebrow" }, "SOCIALNET \u00B7 \u0414\u041B\u042F \u0412\u0410\u0421"),
            h("h1", null, title),
            h("p", null, lead)),
        h("div", { class: "discover-orbit" },
            h(DiscoveryIcon, { name: kind }))),
    h("nav", { class: "discover-nav", "aria-label": "\u0412\u043E\u0437\u043C\u043E\u0436\u043D\u043E\u0441\u0442\u0438 SocialNet" }, links.map(([url, label, icon]) => h("a", { href: url, "aria-current": icon === kind ? 'page' : undefined },
        h(DiscoveryIcon, { name: icon }),
        label))),
    children); }
function Empty({ icon, title, text }) { return h("div", { class: "discover-empty" },
    h(DiscoveryIcon, { name: icon }),
    h("h2", null, title),
    h("p", null, text)); }
function Field({ name, label, type = 'text', value = '', required = true, max = 160 }) { return h("label", null,
    label,
    h("input", { name: name, type: type, defaultValue: value, required: required, maxLength: max, min: type === 'number' ? 0 : undefined })); }
const str = (f, n) => String(f.get(n) || '');
const num = (f, n) => Number(f.get(n));
const cash = (v) => new Intl.NumberFormat('ru-RU').format(v) + ' монет';
function useResource(url) { const [data, setData] = useState(null), [error, setError] = useState(null), [busy, setBusy] = useState(false); const serial = useRef(0); async function load() { const n = ++serial.current; setError(null); try {
    const d = await get(url);
    if (n === serial.current)
        setData(d);
}
catch (e) {
    if (n === serial.current)
        setError(e);
} } useEffect(() => { setData(null); void load(); return () => { serial.current++; }; }, [url]); async function act(fn) { setBusy(true); setError(null); try {
    await fn();
    await load();
}
catch (e) {
    setError(e);
}
finally {
    setBusy(false);
} } return { data, error, busy, load, act, setError }; }
function Pending({ data, error }) { return !data && !error ? h(Loading, null) : null; }
export function DatingPage() {
    const [mode, setMode] = useState(''), [city, setCity] = useState(''), [interest, setInterest] = useState('');
    const me = useResource('/dating/me');
    const people = useResource(`/dating?mode=${mode}&city=${encodeURIComponent(city)}&interest=${encodeURIComponent(interest)}`);
    const p = me.data?.profile;
    const tabs = [['', 'Подбор'], ['incoming', 'Я нравлюсь'], ['likes', 'Мне нравятся'], ['matches', 'Совпадения']];
    return h(Frame, { kind: "heart", title: "\u0411\u043B\u0438\u0436\u0435 \u043F\u043E \u0438\u043D\u0442\u0435\u0440\u0435\u0441\u0430\u043C", lead: "\u041D\u043E\u0432\u044B\u0435 \u0437\u043D\u0430\u043A\u043E\u043C\u0441\u0442\u0432\u0430 \u043D\u0430\u0447\u0438\u043D\u0430\u044E\u0442\u0441\u044F \u0441 \u043F\u0440\u043E\u0441\u0442\u043E\u0433\u043E \u00AB\u043F\u0440\u0438\u0432\u0435\u0442\u00BB." },
        h("div", { class: "discover-toolbar" },
            h("span", { class: "discover-pill" }, "18+ \u00B7 \u0422\u043E\u043B\u044C\u043A\u043E \u043F\u043E \u0432\u0430\u0448\u0435\u043C\u0443 \u0436\u0435\u043B\u0430\u043D\u0438\u044E"),
            h("button", { disabled: me.busy || !p?.visible, onClick: () => me.act(() => post('/dating/boost')) }, "\u041F\u043E\u0434\u043D\u044F\u0442\u044C \u0430\u043D\u043A\u0435\u0442\u0443 \u043D\u0430 30 \u043C\u0438\u043D\u0443\u0442")),
        h("p", { class: "discover-note" }, "\u041E\u0434\u043D\u043E \u0431\u0435\u0441\u043F\u043B\u0430\u0442\u043D\u043E\u0435 \u043F\u0440\u043E\u0434\u0432\u0438\u0436\u0435\u043D\u0438\u0435 \u0438 \u0434\u043E 5 \u0441\u0443\u043F\u0435\u0440\u043B\u0430\u0439\u043A\u043E\u0432 \u0437\u0430 24 \u0447\u0430\u0441\u0430. \u0414\u0430\u0442\u0443 \u0440\u043E\u0436\u0434\u0435\u043D\u0438\u044F \u0443\u043A\u0430\u0437\u044B\u0432\u0430\u0435\u0442\u0435 \u0432\u044B \u2014 \u044D\u0442\u043E \u043D\u0435 \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u043E\u0432."),
        h(ErrorLine, { error: me.error }),
        h("details", { class: "discover-editor", open: me.data !== null && !p },
            h("summary", null,
                "\u041C\u043E\u044F \u0430\u043D\u043A\u0435\u0442\u0430 ",
                h("span", null, p?.visible ? 'В подборе' : 'Скрыта')),
            h("form", { key: p?.birth_date || 'new', onSubmit: e => { e.preventDefault(); const f = new FormData(e.currentTarget); void me.act(async () => { await put('/dating/me', { birth_date: str(f, 'birth_date'), city: str(f, 'city'), bio: str(f, 'bio'), interests: str(f, 'interests'), visible: f.has('visible') }); await people.load(); }); } },
                h("div", { class: "discover-form-grid" },
                    h(Field, { name: "birth_date", label: "\u0414\u0430\u0442\u0430 \u0440\u043E\u0436\u0434\u0435\u043D\u0438\u044F", type: "date", value: p?.birth_date?.slice(0, 10) }),
                    h(Field, { name: "city", label: "\u0413\u043E\u0440\u043E\u0434", value: p?.city, max: 100 })),
                h("label", null,
                    "\u041E \u0441\u0435\u0431\u0435",
                    h("textarea", { name: "bio", required: true, maxLength: 1000, defaultValue: p?.bio })),
                h(Field, { name: "interests", label: "\u0418\u043D\u0442\u0435\u0440\u0435\u0441\u044B \u0447\u0435\u0440\u0435\u0437 \u0437\u0430\u043F\u044F\u0442\u0443\u044E", value: p?.interests, required: false, max: 300 }),
                h("label", { class: "discover-check" },
                    h("input", { name: "visible", type: "checkbox", defaultChecked: p?.visible }),
                    "\u041F\u043E\u043A\u0430\u0437\u044B\u0432\u0430\u0442\u044C \u043C\u043E\u044E \u0430\u043D\u043A\u0435\u0442\u0443 \u0434\u0440\u0443\u0433\u0438\u043C \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0430\u043C \u0437\u043D\u0430\u043A\u043E\u043C\u0441\u0442\u0432"),
                h("button", { class: "primary", disabled: me.busy }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0430\u043D\u043A\u0435\u0442\u0443"))),
        h("div", { class: "discover-tabs", role: "group", "aria-label": "\u0421\u043F\u0438\u0441\u043A\u0438 \u0437\u043D\u0430\u043A\u043E\u043C\u0441\u0442\u0432" }, tabs.map(([key, label]) => h("button", { "aria-pressed": mode === key, onClick: () => setMode(key) }, label))),
        h("form", { class: "discover-search", onSubmit: e => { e.preventDefault(); const f = new FormData(e.currentTarget); setCity(str(f, 'city')); setInterest(str(f, 'interest')); } },
            h("input", { name: "city", placeholder: "\u041B\u044E\u0431\u043E\u0439 \u0433\u043E\u0440\u043E\u0434", "aria-label": "\u0413\u043E\u0440\u043E\u0434 \u0434\u043B\u044F \u043F\u043E\u0434\u0431\u043E\u0440\u0430", maxLength: 100 }),
            h("input", { key: interest, defaultValue: interest, name: "interest", list: "dating-activities", placeholder: "\u041E\u0431\u0449\u0438\u0439 \u0438\u043D\u0442\u0435\u0440\u0435\u0441", "aria-label": "\u0418\u043D\u0442\u0435\u0440\u0435\u0441 \u0434\u043B\u044F \u043F\u043E\u0434\u0431\u043E\u0440\u0430", maxLength: 100 }),
            h("datalist", { id: "dating-activities" }, ["Бег", "Велосипед", "Походы", "Кино", "Фотография", "Настольные игры", "Музыка"].map(t => h("option", { key: t }, t))),
            h("button", null, "\u041D\u0430\u0439\u0442\u0438")),
        h("div", { class: "discover-tabs", "aria-label": "\u0421\u043E\u0432\u043C\u0435\u0441\u0442\u043D\u044B\u0435 \u0437\u0430\u043D\u044F\u0442\u0438\u044F" }, ["Бег", "Походы", "Кино", "Настольные игры", "Музыка"].map(t => h("button", { key: t, "aria-pressed": interest === t, onClick: () => { setMode(""); setInterest(interest === t ? "" : t); } }, t))),
        h(ErrorLine, { error: people.error }),
        h(Pending, { data: people.data, error: people.error }),
        people.data?.items.length === 0 && h(Empty, { icon: "heart", title: p?.visible ? 'Здесь появятся новые знакомства' : 'Начните со своей анкеты', text: p?.visible ? 'Попробуйте другой город или интерес. В списке появятся только опубликованные анкеты.' : 'Заполните анкету и включите её показ, чтобы видеть участников.' }),
        h("div", { class: "discover-grid" }, people.data?.items.map(x => h("article", { class: "discover-card person-card", key: x.id },
            h("div", { class: "person-cover" },
                h("span", null, (x.first_name || x.username).slice(0, 1)),
                x.matched && h("b", null, "\u0412\u0437\u0430\u0438\u043C\u043D\u0430\u044F \u0441\u0438\u043C\u043F\u0430\u0442\u0438\u044F")),
            h("div", { class: "discover-card-body" },
                h("h2", null,
                    x.first_name || x.username,
                    ", ",
                    x.age),
                h("span", { class: "discover-muted" }, x.city),
                h("p", null, x.bio),
                h("div", { class: "discover-tags" }, x.interests.split(',').filter(Boolean).map(t => h("span", null, t.trim()))),
                h("div", { class: "discover-actions" }, x.matched ? h("a", { class: "primary", href: `/im/u/${x.id}` }, "\u041D\u0430\u0447\u0430\u0442\u044C \u0440\u0430\u0437\u0433\u043E\u0432\u043E\u0440") : h(Fragment, null,
                    h("button", { disabled: people.busy, onClick: () => people.act(() => post(`/dating/${x.id}/like`, { kind: 'pass' })) }, "\u041F\u0440\u043E\u043F\u0443\u0441\u0442\u0438\u0442\u044C"),
                    h("button", { class: "primary", disabled: people.busy, onClick: () => people.act(() => post(`/dating/${x.id}/like`, { kind: 'like' })) },
                        h(DiscoveryIcon, { name: "heart" }),
                        "\u041D\u0440\u0430\u0432\u0438\u0442\u0441\u044F"),
                    h("button", { "aria-label": `Суперлайк: ${x.first_name}`, disabled: people.busy, onClick: () => people.act(() => post(`/dating/${x.id}/like`, { kind: 'super' })) },
                        h(DiscoveryIcon, { name: "spark" })))))))));
}
const orderLabels = { new: 'Новый', accepted: 'Подтверждён', shipped: 'В пути', completed: 'Получен', cancelled: 'Отменён' };
export function MarketPage() {
    const [kind, setKind] = useState("");
    const [category, setCategory] = useState(""), [ceiling, setCeiling] = useState(""), [stockOnly, setStockOnly] = useState(false);
    const [byPrice, setByPrice] = useState(""), [compare, setCompare] = useState([]);
    const clearFilters = () => { setKind(""); setCategory(""); setCeiling(""); setStockOnly(false); setByPrice(""); };
    const basket = useRef(null);
    const self = useMe();
    const [tab, setTab] = useState(new URLSearchParams(location.search).get("tab") === "exchange" ? "exchange" : "catalog"), [q, setQ] = useState(''), [editing, setEditing] = useState(null), [formKey, setFormKey] = useState(0);
    const requestKey = useRef(crypto.randomUUID());
    const product = new URLSearchParams(location.search).get('product');
    const catalog = useResource(`/market?q=${encodeURIComponent(q)}&mine=${tab === 'mine'}&product=${!q && tab === 'catalog' && product ? encodeURIComponent(product) : ''}`), cart = useResource('/market/cart'), orders = useResource('/market/orders');
    const available = catalog.data?.items || [];
    const goods = tab === 'catalog' ? available.filter(x => (!kind || !!x.is_service === (kind === "service")) && (!category || x.category === category) && (!stockOnly || x.stock > 0) && (!ceiling || x.price <= Number(ceiling))) : available;
    if (byPrice && tab === 'catalog')
        goods.sort((a, b) => (byPrice === 'low' ? 1 : -1) * (a.price - b.price));
    const compared = available.filter(x => compare.includes(x.id));
    const total = cart.data?.items.reduce((a, x) => a + x.price * (x.quantity || 0), 0) || 0;
    return h(Frame, { kind: "bag", title: "\u0422\u043E\u0432\u0430\u0440\u044B \u0438 \u0443\u0441\u043B\u0443\u0433\u0438", lead: "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0442\u043E\u0432\u0430\u0440 \u0438\u043B\u0438 \u0443\u0441\u043B\u0443\u0433\u0443. \u0421\u043E\u0433\u043B\u0430\u0441\u0443\u0439\u0442\u0435 \u0434\u0435\u0442\u0430\u043B\u0438 \u0441 \u043F\u0440\u043E\u0434\u0430\u0432\u0446\u043E\u043C \u0432 \u0447\u0430\u0442\u0435." },
        product && h("a", { href: "/market" }, "\u0412\u0435\u0441\u044C \u043A\u0430\u0442\u0430\u043B\u043E\u0433"),
        h("div", { class: "discover-tabs" }, [['catalog', 'Каталог'], ['exchange', 'Обмен и помощь'], ['cart', `Корзина · ${cart.data?.items.length || 0}`], ['orders', 'Заказы'], ['mine', 'Мой магазин']].map(([key, label]) => h("button", { ref: key === 'cart' ? basket : undefined, "aria-pressed": tab === key, onClick: () => setTab(key) },
            key === 'cart' && h(DiscoveryIcon, { name: "bag" }),
            label))),
        tab === 'exchange' ? h(Exchange, null) : h("div", { class: "discover-notice" }, "\u041E\u043F\u043B\u0430\u0442\u0430 \u043C\u043E\u043D\u0435\u0442\u0430\u043C\u0438 SocialNet. \u041C\u043E\u043D\u0435\u0442\u044B \u0440\u0435\u0437\u0435\u0440\u0432\u0438\u0440\u0443\u044E\u0442\u0441\u044F \u043F\u0440\u0438 \u0437\u0430\u043A\u0430\u0437\u0435 \u0438 \u043F\u043E\u0441\u0442\u0443\u043F\u0430\u044E\u0442 \u043F\u0440\u043E\u0434\u0430\u0432\u0446\u0443 \u043F\u043E\u0441\u043B\u0435 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u0438\u044F \u043F\u043E\u043B\u0443\u0447\u0435\u043D\u0438\u044F. \u041F\u0440\u0438 \u043E\u0442\u043C\u0435\u043D\u0435 \u0434\u043E \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u0438 \u0432\u043E\u0437\u0432\u0440\u0430\u0449\u0430\u044E\u0442\u0441\u044F \u043F\u043E\u043A\u0443\u043F\u0430\u0442\u0435\u043B\u044E."),
        tab === 'mine' && h("details", { class: "discover-editor", open: !!editing },
            h("summary", null, editing ? 'Изменить объявление' : 'Добавить товар или услугу'),
            h("form", { key: formKey, onSubmit: e => { e.preventDefault(); const f = new FormData(e.currentTarget); void catalog.act(async () => { const v = { is_service: editing ? !!editing.is_service : f.get("listing") === "service", title: str(f, 'title'), description: str(f, 'description'), category: str(f, 'category'), price: num(f, 'price'), stock: num(f, 'stock'), active: f.has('active') }; if (editing)
                    await put(`/market/products/${editing.id}`, v);
                else
                    await post('/market/products', v); setEditing(null); setFormKey(n => n + 1); }); } },
                editing ? h("p", null,
                    editing.is_service ? "Услуга" : "Товар",
                    " \u00B7 \u0442\u0438\u043F \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u0435\u0442\u0441\u044F") : h("label", null,
                    "\u0422\u0438\u043F \u043E\u0431\u044A\u044F\u0432\u043B\u0435\u043D\u0438\u044F",
                    h("select", { name: "listing" },
                        h("option", { value: "goods" }, "\u0422\u043E\u0432\u0430\u0440"),
                        h("option", { value: "service" }, "\u0423\u0441\u043B\u0443\u0433\u0430"))),
                h("p", { class: "muted" }, "\u0414\u043B\u044F \u0443\u0441\u043B\u0443\u0433\u0438 \u0443\u043A\u0430\u0436\u0438\u0442\u0435 \u0447\u0438\u0441\u043B\u043E \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B\u0445 \u0437\u0430\u043A\u0430\u0437\u043E\u0432. \u0423\u0441\u043B\u043E\u0432\u0438\u044F \u0438 \u0432\u0440\u0435\u043C\u044F \u0441\u043E\u0433\u043B\u0430\u0441\u0443\u0439\u0442\u0435 \u0432 \u0447\u0430\u0442\u0435. \u041C\u0435\u043D\u044F\u0442\u044C \u0442\u0438\u043F \u043F\u043E\u0441\u043B\u0435 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438 \u043D\u0435\u043B\u044C\u0437\u044F."),
                h(Field, { name: "title", label: "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0442\u043E\u0432\u0430\u0440\u0430 \u0438\u043B\u0438 \u0443\u0441\u043B\u0443\u0433\u0438", value: editing?.title, max: 120 }),
                h("label", null,
                    "\u041E\u043F\u0438\u0441\u0430\u043D\u0438\u0435",
                    h("textarea", { name: "description", maxLength: 3000, defaultValue: editing?.description })),
                h("div", { class: "discover-form-grid" },
                    h(Field, { name: "category", label: "\u041A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044F", value: editing?.category || 'Для дома', max: 60 }),
                    h("label", null,
                        "\u0426\u0435\u043D\u0430, \u043C\u043E\u043D\u0435\u0442\u044B",
                        h("input", { name: "price", type: "number", min: "1", max: "1000000", step: "1", required: true, defaultValue: editing ? editing.price : '' })),
                    h(Field, { name: "stock", label: "\u0414\u043E\u0441\u0442\u0443\u043F\u043D\u043E, \u0448\u0442.", type: "number", value: editing?.stock ?? 1 })),
                h("label", { class: "discover-check" },
                    h("input", { type: "checkbox", name: "active", defaultChecked: editing?.active ?? true }),
                    "\u041F\u043E\u043A\u0430\u0437\u044B\u0432\u0430\u0442\u044C \u0432 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0435"),
                h("button", { class: "primary", disabled: catalog.busy }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043E\u0431\u044A\u044F\u0432\u043B\u0435\u043D\u0438\u0435"))),
        (tab === 'catalog' || tab === 'mine') && h(Fragment, null,
            h("form", { class: "discover-search", onSubmit: e => { e.preventDefault(); setQ(str(new FormData(e.currentTarget), 'q')); clearFilters(); setCompare([]); } },
                h("input", { name: "q", placeholder: "\u0427\u0442\u043E \u0438\u0449\u0435\u0442\u0435 \u0441\u0435\u0433\u043E\u0434\u043D\u044F?", "aria-label": "\u041F\u043E\u0438\u0441\u043A \u0442\u043E\u0432\u0430\u0440\u043E\u0432" }),
                h("button", null, "\u041D\u0430\u0439\u0442\u0438")),
            h(ErrorLine, { error: catalog.error }),
            h(ErrorLine, { error: cart.error }),
            h(Pending, { data: catalog.data, error: catalog.error }),
            tab === "catalog" && available.length > 0 && h("details", { class: "card", "data-market": "compare" },
                h("summary", null,
                    h("b", null, "\u0424\u0438\u043B\u044C\u0442\u0440\u044B \u0438 \u0441\u0440\u0430\u0432\u043D\u0435\u043D\u0438\u0435"),
                    " \u00B7 ",
                    goods.length,
                    " \u0438\u0437 ",
                    available.length),
                h("p", { class: "muted" }, "\u041F\u043E \u0437\u0430\u0433\u0440\u0443\u0436\u0435\u043D\u043D\u044B\u043C \u0442\u043E\u0432\u0430\u0440\u0430\u043C. \u0412 \u0441\u0440\u0430\u0432\u043D\u0435\u043D\u0438\u0438 \u043C\u043E\u0436\u043D\u043E \u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u0434\u043E \u0447\u0435\u0442\u044B\u0440\u0451\u0445 \u043F\u043E\u0437\u0438\u0446\u0438\u0439."),
                h("label", null,
                    "\u041A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044F",
                    h("select", { value: category, onChange: e => setCategory(e.currentTarget.value) },
                        h("option", { value: "" }, "\u0412\u0441\u0435"),
                        [...new Set(available.map(x => x.category))].sort().map(c => h("option", { key: c, value: c }, c)))),
                h("label", null,
                    "\u0422\u0438\u043F \u043F\u0440\u0435\u0434\u043B\u043E\u0436\u0435\u043D\u0438\u044F",
                    h("select", { value: kind, onChange: e => setKind(e.currentTarget.value) },
                        h("option", { value: "" }, "\u0412\u0441\u0435 \u043F\u0440\u0435\u0434\u043B\u043E\u0436\u0435\u043D\u0438\u044F"),
                        h("option", { value: "goods" }, "\u0422\u043E\u0432\u0430\u0440\u044B"),
                        h("option", { value: "service" }, "\u0423\u0441\u043B\u0443\u0433\u0438"))),
                h("label", null,
                    "\u0414\u043E \u0441\u043A\u043E\u043B\u044C\u043A\u0438\u0445 \u043C\u043E\u043D\u0435\u0442",
                    h("input", { type: "number", min: "1", step: "1", value: ceiling, onInput: e => setCeiling(e.currentTarget.value) })),
                h("label", null,
                    "\u041F\u043E\u0440\u044F\u0434\u043E\u043A",
                    h("select", { value: byPrice, onChange: e => setByPrice(e.currentTarget.value) },
                        h("option", { value: "" }, "\u041A\u0430\u043A \u0432 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0435"),
                        h("option", { value: "low" }, "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0434\u0435\u0448\u0435\u0432\u043B\u0435"),
                        h("option", { value: "high" }, "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0434\u043E\u0440\u043E\u0436\u0435"))),
                h("label", null,
                    h("input", { type: "checkbox", checked: stockOnly, onChange: e => setStockOnly(e.currentTarget.checked) }),
                    " \u0422\u043E\u043B\u044C\u043A\u043E \u0432 \u043D\u0430\u043B\u0438\u0447\u0438\u0438"),
                h("button", { type: "button", onClick: clearFilters }, "\u0421\u0431\u0440\u043E\u0441\u0438\u0442\u044C \u0444\u0438\u043B\u044C\u0442\u0440\u044B"),
                compared.length > 0 && h("section", null,
                    h("h3", null,
                        "\u0421\u0440\u0430\u0432\u043D\u0435\u043D\u0438\u0435 \u00B7 ",
                        compared.length),
                    compared.map(x => h("article", { key: x.id },
                        h("strong", null, x.title),
                        h("p", null,
                            x.category,
                            " \u00B7 @",
                            x.username,
                            " \u00B7 ",
                            cash(x.price),
                            " \u00B7 \u041E\u0441\u0442\u0430\u043B\u043E\u0441\u044C ",
                            x.stock),
                        h("button", { type: "button", onClick: () => setCompare(v => v.filter(n => n !== x.id)) }, "\u0423\u0431\u0440\u0430\u0442\u044C \u0438\u0437 \u0441\u0440\u0430\u0432\u043D\u0435\u043D\u0438\u044F"))),
                    h("button", { type: "button", onClick: () => setCompare([]) }, "\u041E\u0447\u0438\u0441\u0442\u0438\u0442\u044C \u0441\u0440\u0430\u0432\u043D\u0435\u043D\u0438\u0435")),
                !goods.length && h("p", null, "\u041F\u043E \u044D\u0442\u0438\u043C \u0443\u0441\u043B\u043E\u0432\u0438\u044F\u043C \u0442\u043E\u0432\u0430\u0440\u043E\u0432 \u043D\u0435\u0442.")),
            catalog.data?.items.length === 0 && h(Empty, { icon: "bag", title: "\u041F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0442\u043E\u0432\u0430\u0440\u043E\u0432", text: "\u0421\u043E\u0437\u0434\u0430\u0439\u0442\u0435 \u043F\u0435\u0440\u0432\u0443\u044E \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0443 \u0432 \u0440\u0430\u0437\u0434\u0435\u043B\u0435 \u00AB\u041C\u043E\u0439 \u043C\u0430\u0433\u0430\u0437\u0438\u043D\u00BB \u0438\u043B\u0438 \u0438\u0437\u043C\u0435\u043D\u0438\u0442\u0435 \u0437\u0430\u043F\u0440\u043E\u0441." }),
            h("div", { class: "discover-grid" }, goods.map(x => h("article", { key: x.id, class: "discover-card" },
                h("div", { class: "product-cover" },
                    h(DiscoveryIcon, { name: "bag" }),
                    h("span", null, x.category)),
                h("div", { class: "discover-card-body" },
                    h("strong", { class: "discover-price" }, cash(x.price)),
                    h("h2", null, x.title),
                    h("p", null, x.description),
                    h("small", null,
                        "@",
                        x.username,
                        " \u00B7 ",
                        x.is_service ? "Услуга · доступно заказов" : "Осталось",
                        " ",
                        x.stock),
                    h(ProductOpinions, { id: x.id }),
                    tab === "catalog" && h("button", { type: "button", "aria-pressed": compare.includes(x.id), disabled: !compare.includes(x.id) && compared.length >= 4, onClick: () => { setCompare(v => v.includes(x.id) ? v.filter(n => n !== x.id) : [...v.filter(id => available.some(p => p.id === id)), x.id]); const panel = document.querySelector('details[data-market="compare"]'); if (panel)
                            panel.open = true; } }, compare.includes(x.id) ? "В сравнении" : "Сравнить"),
                    h("div", { class: "discover-actions" }, x.seller_id === self?.id ? h("button", { onClick: () => { setEditing(x); setFormKey(n => n + 1); setTab('mine'); } }, "\u0420\u0435\u0434\u0430\u043A\u0442\u0438\u0440\u043E\u0432\u0430\u0442\u044C") : h("button", { class: "primary", disabled: cart.busy || !x.stock || (cart.data?.items.find(p => p.id === x.id)?.quantity || 0) >= 99, onClick: e => {
                            const source = e.currentTarget;
                            const quantity = cart.data?.items.find(p => p.id === x.id)?.quantity || 0;
                            if (quantity >= 99)
                                return;
                            void cart.act(async () => {
                                await put('/market/cart', { product_id: x.id, quantity: quantity + 1 });
                                animateCart(source, basket.current, activeAnimations(self).cart ?? "fly");
                            });
                        } }, cart.data?.items.some(p => p.id === x.id) ? 'Добавить ещё' : 'В корзину'))))))),
        tab === 'cart' && h(Fragment, null,
            h(ErrorLine, { error: cart.error }),
            h(Pending, { data: cart.data, error: cart.error }),
            cart.data?.items.length === 0 && h(Empty, { icon: "bag", title: "\u041A\u043E\u0440\u0437\u0438\u043D\u0430 \u0436\u0434\u0451\u0442 \u043D\u0430\u0445\u043E\u0434\u043E\u043A", text: "\u0414\u043E\u0431\u0430\u0432\u044C\u0442\u0435 \u0442\u043E\u0432\u0430\u0440\u044B \u0438\u0437 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0430 \u2014 \u043E\u043D\u0438 \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F \u0437\u0434\u0435\u0441\u044C." }),
            cart.data?.items.map(x => h("article", { class: "discover-row", key: x.id },
                h("div", null,
                    h("h3", null, x.title),
                    h("p", null,
                        cash(x.price),
                        " \u0437\u0430 \u0448\u0442\u0443\u043A\u0443")),
                h("div", { class: "discover-actions" },
                    h("button", { "aria-label": `Уменьшить: ${x.title}`, disabled: cart.busy, onClick: () => cart.act(() => put('/market/cart', { product_id: x.id, quantity: (x.quantity || 1) - 1 })) }, "\u2212"),
                    h("strong", null, x.quantity),
                    h("button", { "aria-label": `Увеличить: ${x.title}`, disabled: cart.busy, onClick: () => cart.act(() => put('/market/cart', { product_id: x.id, quantity: (x.quantity || 1) + 1 })) }, "+"),
                    h("button", { disabled: cart.busy, onClick: () => cart.act(() => put('/market/cart', { product_id: x.id, quantity: 0 })) }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C")))),
            !!cart.data?.items.length && h("div", { class: "discover-checkout" },
                h("div", null,
                    h("small", null, "\u0418\u0442\u043E\u0433\u043E \u043C\u043E\u043D\u0435\u0442 \u043A \u0440\u0435\u0437\u0435\u0440\u0432\u0438\u0440\u043E\u0432\u0430\u043D\u0438\u044E"),
                    h("strong", null, cash(total))),
                h("button", { class: "primary", disabled: cart.busy, onClick: () => cart.act(async () => { await post('/market/orders', { request_key: requestKey.current, expected_total: total }); requestKey.current = crypto.randomUUID(); await orders.load(); setTab('orders'); }) }, "\u041E\u043F\u043B\u0430\u0442\u0438\u0442\u044C \u043C\u043E\u043D\u0435\u0442\u0430\u043C\u0438"))),
        tab === 'orders' && h(Fragment, null,
            h(ErrorLine, { error: orders.error }),
            h(Pending, { data: orders.data, error: orders.error }),
            orders.data?.items.length === 0 && h(Empty, { icon: "bag", title: "\u0417\u0430\u043A\u0430\u0437\u043E\u0432 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442", text: "\u0417\u0434\u0435\u0441\u044C \u0431\u0443\u0434\u0443\u0442 \u0432\u0430\u0448\u0438 \u043F\u043E\u043A\u0443\u043F\u043A\u0438 \u0438 \u0437\u0430\u043A\u0430\u0437\u044B \u043F\u043E\u043A\u0443\u043F\u0430\u0442\u0435\u043B\u0435\u0439." }),
            orders.data?.items.map(o => h("article", { class: "discover-order", key: o.id },
                h("div", { class: "discover-toolbar" },
                    h("span", null,
                        "\u0417\u0430\u043A\u0430\u0437 \u2116",
                        o.id,
                        " \u00B7 ",
                        self?.id === o.buyer_id ? 'Покупка' : 'Продажа'),
                    h("b", { class: "discover-pill" }, o.is_service && o.status === "shipped" ? "Ожидает приёмки" : orderLabels[o.status])),
                h("h2", null, o.title),
                o.is_service && h("p", null, "\u0423\u0441\u043B\u0443\u0433\u0430 \u00B7 \u0443\u0441\u043B\u043E\u0432\u0438\u044F \u0438 \u0432\u0440\u0435\u043C\u044F \u0441\u043E\u0433\u043B\u0430\u0441\u0443\u0439\u0442\u0435 \u0432 \u0447\u0430\u0442\u0435."),
                o.status === "completed" && h(ProductOpinions, { id: o.product_id }),
                h("p", null,
                    o.quantity,
                    " \u0448\u0442. \u00B7 ",
                    cash(o.quantity * o.unit_price)),
                h("div", { class: "order-progress", "aria-label": orderLabels[o.status] }, ['new', 'accepted', 'shipped', 'completed'].map((s, i) => h("span", { class: i <= ['new', 'accepted', 'shipped', 'completed'].indexOf(o.status) ? 'done' : '' }, o.is_service && s === "shipped" ? "Выполнена" : orderLabels[s]))),
                o.tracking && h("p", null,
                    o.is_service ? "Результат" : "Доставка",
                    " \u00B7 ",
                    o.tracking),
                h("div", { class: "discover-actions" },
                    h("a", { href: `/im/u/${self?.id === o.buyer_id ? o.seller_id : o.buyer_id}` },
                        "\u0421\u0432\u044F\u0437\u0430\u0442\u044C\u0441\u044F \u0441 ",
                        self?.id === o.buyer_id ? 'продавцом' : 'покупателем'),
                    o.status === 'new' && o.seller_id === self?.id && h("button", { disabled: orders.busy, onClick: () => orders.act(() => post(`/market/orders/${o.id}/status`, { status: 'accepted' })) }, "\u041F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044C"),
                    o.status === 'shipped' && o.buyer_id === self?.id && h("button", { class: "primary", disabled: orders.busy, onClick: () => orders.act(() => post(`/market/orders/${o.id}/status`, { status: 'completed' })) }, o.is_service ? "Принять услугу" : "Товар получен"),
                    ['new', 'accepted'].includes(o.status) && h("button", { disabled: orders.busy, onClick: () => { if (confirm('Отменить этот заказ?'))
                            void orders.act(() => post(`/market/orders/${o.id}/status`, { status: 'cancelled' })); } }, "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C")),
                o.status === 'accepted' && o.seller_id === self?.id && h("form", { class: "discover-search", onSubmit: e => { e.preventDefault(); const f = new FormData(e.currentTarget); void orders.act(() => post(`/market/orders/${o.id}/status`, { status: 'shipped', tracking: str(f, 'tracking') })); } },
                    h("input", { name: "tracking", "aria-label": o.is_service ? "Результат работы" : "Номер отправления или способ передачи", placeholder: o.is_service ? "Что выполнено" : "Номер отправления / самовывоз", required: true, maxLength: 200 }),
                    h("button", { disabled: orders.busy }, o.is_service ? "Услуга выполнена" : "Отметить передачу"))))));
}
function EpisodePlayer({ episode }) { const [src, setSrc] = useState(''), [error, setError] = useState(null); const last = useRef(0); return h("div", { class: "discover-episode" },
    h("span", { class: "episode-number" }, String(episode.position).padStart(2, '0')),
    h("div", null,
        h("h3", null, episode.title),
        h("small", null,
            Math.floor(episode.duration_sec / 60),
            " \u043C\u0438\u043D. \u00B7 \u0421\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u043E ",
            Math.floor(episode.seconds / 60),
            " \u043C\u0438\u043D."),
        !src ? h("button", { onClick: () => get(`/tracks/${episode.track_id}`).then(t => setSrc(t.url)).catch(setError) }, "\u0421\u043B\u0443\u0448\u0430\u0442\u044C") : h("audio", { controls: true, src: src, preload: "metadata", onLoadedMetadata: e => { e.currentTarget.currentTime = episode.seconds; }, onTimeUpdate: e => { const n = Date.now(); if (n - last.current > 10000) {
                last.current = n;
                void put(`/spoken/episodes/${episode.id}/progress`, { seconds: Math.floor(e.currentTarget.currentTime) }).catch(setError);
            } }, onPause: e => { void put(`/spoken/episodes/${episode.id}/progress`, { seconds: Math.floor(e.currentTarget.currentTime) }).catch(setError); }, onError: () => setError(new Error('Не удалось воспроизвести эпизод')) }),
        h(ErrorLine, { error: error }))); }
export function SpokenPage() {
    const me = useMe();
    const [kind, setKind] = useState(''), [q, setQ] = useState(''), [subscriptions, setSubscriptions] = useState(false), [selected, setSelected] = useState(null);
    const list = useResource(`/spoken?kind=${kind}&q=${encodeURIComponent(q)}&subscribed=${subscriptions}`);
    return h(Frame, { kind: "audio", title: "\u0418\u0441\u0442\u043E\u0440\u0438\u0438, \u043A\u043E\u0442\u043E\u0440\u044B\u0435 \u0440\u044F\u0434\u043E\u043C", lead: "\u041F\u043E\u0434\u043A\u0430\u0441\u0442\u044B \u0434\u043B\u044F \u043D\u043E\u0432\u044B\u0445 \u0438\u0434\u0435\u0439. \u041A\u043D\u0438\u0433\u0438 \u0434\u043B\u044F \u0434\u043E\u043B\u0433\u0438\u0445 \u043F\u0440\u043E\u0433\u0443\u043B\u043E\u043A." },
        h("div", { class: "discover-tabs" },
            [['', 'Всё'], ['podcast', 'Подкасты'], ['audiobook', 'Аудиокниги']].map(([k, t]) => h("button", { "aria-pressed": kind === k, onClick: () => setKind(k) }, t)),
            h("button", { "aria-pressed": subscriptions, onClick: () => setSubscriptions(!subscriptions) }, "\u041C\u043E\u0438 \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0438")),
        h("form", { class: "discover-search", onSubmit: e => { e.preventDefault(); setQ(str(new FormData(e.currentTarget), 'q')); } },
            h("input", { "aria-label": "\u041F\u043E\u0438\u0441\u043A \u043F\u043E\u0434\u043A\u0430\u0441\u0442\u043E\u0432 \u0438 \u043A\u043D\u0438\u0433", name: "q", placeholder: "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0438\u043B\u0438 \u0442\u0435\u043C\u0430" }),
            h("button", null, "\u041D\u0430\u0439\u0442\u0438")),
        h("details", { class: "discover-editor" },
            h("summary", null, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u043F\u043E\u0434\u043A\u0430\u0441\u0442 \u0438\u043B\u0438 \u0430\u0443\u0434\u0438\u043E\u043A\u043D\u0438\u0433\u0443"),
            h("form", { onSubmit: e => { e.preventDefault(); const f = new FormData(e.currentTarget); void list.act(() => post('/spoken', { title: str(f, 'title'), description: str(f, 'description'), kind: str(f, 'kind'), category: str(f, 'category'), published: f.has('published') })); } },
                h(Field, { name: "title", label: "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0441\u0435\u0440\u0438\u0438" }),
                h("div", { class: "discover-form-grid" },
                    h("label", null,
                        "\u0424\u043E\u0440\u043C\u0430\u0442",
                        h("select", { name: "kind" },
                            h("option", { value: "podcast" }, "\u041F\u043E\u0434\u043A\u0430\u0441\u0442"),
                            h("option", { value: "audiobook" }, "\u0410\u0443\u0434\u0438\u043E\u043A\u043D\u0438\u0433\u0430"))),
                    h(Field, { name: "category", label: "\u0422\u0435\u043C\u0430", value: "\u0422\u0435\u0445\u043D\u043E\u043B\u043E\u0433\u0438\u0438", max: 60 })),
                h("label", null,
                    "\u041E\u043F\u0438\u0441\u0430\u043D\u0438\u0435",
                    h("textarea", { name: "description", maxLength: 2000 })),
                h("label", { class: "discover-check" },
                    h("input", { type: "checkbox", name: "published", defaultChecked: true }),
                    "\u041E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u0442\u044C \u0432 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0435"),
                h("button", { class: "primary", disabled: list.busy }, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u0441\u0435\u0440\u0438\u044E"))),
        h(ErrorLine, { error: list.error }),
        h(Pending, { data: list.data, error: list.error }),
        list.data?.items.length === 0 && h(Empty, { icon: "audio", title: "\u041F\u0435\u0440\u0432\u0430\u044F \u0438\u0441\u0442\u043E\u0440\u0438\u044F \u0432\u043F\u0435\u0440\u0435\u0434\u0438", text: "\u0421\u043E\u0437\u0434\u0430\u0439\u0442\u0435 \u0441\u0435\u0440\u0438\u044E \u0438 \u0434\u043E\u0431\u0430\u0432\u044C\u0442\u0435 \u0441\u0432\u043E\u0438 \u0430\u0443\u0434\u0438\u043E\u0437\u0430\u043F\u0438\u0441\u0438. \u0418\u043B\u0438 \u0438\u0437\u043C\u0435\u043D\u0438\u0442\u0435 \u0444\u0438\u043B\u044C\u0442\u0440\u044B \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0430." }),
        h("div", { class: "discover-grid" }, list.data?.items.map(s => h("article", { class: "discover-card", key: s.id },
            h("div", { class: `spoken-cover ${s.kind}` },
                h(DiscoveryIcon, { name: "audio" }),
                h("span", null, s.category),
                h("strong", null, s.title)),
            h("div", { class: "discover-card-body" },
                h("span", { class: "discover-muted" },
                    s.kind === 'podcast' ? 'Подкаст' : 'Аудиокнига',
                    " \u00B7 ",
                    s.episodes,
                    " \u044D\u043F\u0438\u0437\u043E\u0434\u043E\u0432"),
                h("h2", null, s.title),
                h("p", null, s.description),
                h("div", { class: "discover-actions" },
                    h("button", { class: "primary", onClick: () => setSelected(s.id) }, "\u042D\u043F\u0438\u0437\u043E\u0434\u044B"),
                    h("button", { disabled: list.busy, onClick: () => list.act(async () => { await post(`/spoken/${s.id}/subscribe`, { enabled: !s.subscribed }); if (!s.subscribed)
                            celebrate("subscriptions"); }) }, s.subscribed ? 'Вы подписаны' : 'Подписаться'),
                    s.owner_id === me?.id && h("button", { disabled: list.busy, onClick: () => list.act(() => put(`/spoken/${s.id}`, { ...s, published: !s.published })) }, s.published ? 'Скрыть' : 'Опубликовать')))))),
        selected && h(SpokenDetail, { key: selected, id: selected, close: () => setSelected(null) }));
}
function SpokenDetail({ id, close }) { const me = useMe(), r = useResource(`/spoken/${id}`), uploads = useResource("/spoken/uploads"); return h("section", { class: "discover-detail" },
    h("div", { class: "discover-toolbar" },
        h("h2", null, r.data?.title || 'Эпизоды'),
        h("button", { onClick: close }, "\u0421\u043A\u0440\u044B\u0442\u044C \u044D\u043F\u0438\u0437\u043E\u0434\u044B")),
    h(ErrorLine, { error: r.error }),
    h(Pending, { data: r.data, error: r.error }),
    r.data?.episodes.length === 0 && h("p", null, "\u0410\u0432\u0442\u043E\u0440 \u0435\u0449\u0451 \u043D\u0435 \u0434\u043E\u0431\u0430\u0432\u0438\u043B \u044D\u043F\u0438\u0437\u043E\u0434\u044B."),
    r.data?.episodes.map(e => h(EpisodePlayer, { key: e.id, episode: e })),
    r.data?.owner_id === me?.id && h("form", { onSubmit: e => { e.preventDefault(); const f = new FormData(e.currentTarget); void r.act(() => post(`/spoken/${id}/episodes`, { title: str(f, 'title'), track_id: str(f, 'track_id'), position: num(f, 'position') })); } },
        h("h3", null, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u044D\u043F\u0438\u0437\u043E\u0434"),
        h("p", null,
            "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u0435 \u0441\u0432\u043E\u044E \u0437\u0430\u043F\u0438\u0441\u044C \u0432 ",
            h("a", { href: "/music" }, "\u041C\u0443\u0437\u044B\u043A\u0443"),
            ". \u0417\u0430\u0442\u0435\u043C \u0432\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0435\u0451 \u043D\u0438\u0436\u0435. \u041E\u0434\u0438\u043D \u044D\u043F\u0438\u0437\u043E\u0434 \u2014 \u0434\u043E 20 \u043C\u0438\u043D\u0443\u0442."),
        h(Field, { name: "title", label: "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u044D\u043F\u0438\u0437\u043E\u0434\u0430", max: 200 }),
        h("label", null,
            "\u0412\u0430\u0448\u0430 \u0430\u0443\u0434\u0438\u043E\u0437\u0430\u043F\u0438\u0441\u044C",
            h("select", { name: "track_id", required: true },
                h("option", { value: "" }, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0437\u0430\u043F\u0438\u0441\u044C"),
                uploads.data?.items.map(t => h("option", { value: t.id },
                    t.title,
                    " \u00B7 ",
                    Math.ceil(t.duration_sec / 60),
                    " \u043C\u0438\u043D.")))),
        h(ErrorLine, { error: uploads.error }),
        h(Field, { name: "position", label: "\u041D\u043E\u043C\u0435\u0440 \u044D\u043F\u0438\u0437\u043E\u0434\u0430", type: "number", value: (r.data?.episodes.length || 0) + 1 }),
        h("button", { class: "primary", disabled: r.busy }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u044D\u043F\u0438\u0437\u043E\u0434"))); }
export function GamesPage() {
    const r = useResource('/games/rankings'), [selected, setSelected] = useState(null);
    return h(Frame, { kind: "game", title: "\u0418\u0433\u0440\u0430\u0439\u0442\u0435. \u0420\u0430\u0441\u0442\u0438\u0442\u0435. \u041F\u043E\u0431\u0435\u0436\u0434\u0430\u0439\u0442\u0435.", lead: "\u041B\u044E\u0431\u0438\u043C\u044B\u0435 \u0438\u0433\u0440\u044B, \u043B\u0438\u0447\u043D\u044B\u0435 \u0440\u0435\u043A\u043E\u0440\u0434\u044B \u0438 \u0434\u043E\u0441\u0442\u0438\u0436\u0435\u043D\u0438\u044F \u0432 \u043E\u0434\u043D\u043E\u043C \u043C\u0435\u0441\u0442\u0435." },
        h("div", { class: "discover-toolbar" },
            h("span", { class: "discover-pill" }, "\u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u044B \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0430\u044E\u0442 \u0440\u0430\u0437\u0440\u0430\u0431\u043E\u0442\u0447\u0438\u043A\u0438"),
            h("a", { href: "/developers" }, "\u041A\u0430\u0431\u0438\u043D\u0435\u0442 \u0440\u0430\u0437\u0440\u0430\u0431\u043E\u0442\u0447\u0438\u043A\u0430 \u2197")),
        h(ErrorLine, { error: r.error }),
        h(Pending, { data: r.data, error: r.error }),
        h("div", { class: "discover-grid" },
            h("article", { class: "discover-card" },
                h("div", { class: "game-cover" },
                    h(DiscoveryIcon, { name: "game" }),
                    h("strong", null, "\u041B\u0435\u0434\u043E\u0432\u044B\u0439 \u0440\u0435\u0439\u0434"),
                    h("span", null, "\u041C\u043E\u0440\u0441\u043A\u043E\u0439 \u0431\u043E\u0439")),
                h("div", { class: "discover-card-body" },
                    h("p", null, "\u041D\u0430\u0439\u0434\u0438\u0442\u0435 \u0432\u0440\u0430\u0436\u0435\u0441\u043A\u0438\u0439 \u0444\u043B\u043E\u0442 \u0441 \u043F\u043E\u043C\u043E\u0449\u044C\u044E \u0441\u043E\u043D\u0430\u0440\u0430. \u0418\u0433\u0440\u0430\u0439\u0442\u0435 \u043F\u0440\u043E\u0442\u0438\u0432 \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0430 \u0438\u043B\u0438 \u0432\u0434\u0432\u043E\u0451\u043C \u043D\u0430 \u043E\u0434\u043D\u043E\u043C \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435."),
                    h("div", { class: "discover-actions" },
                        h("a", { class: "primary", "data-external": true, href: "/static/games/fleet/index.html" }, "\u0412 \u0431\u043E\u0439"),
                        h("a", { "data-external": true, href: "/static/games/index.html" }, "\u041E\u0444\u043B\u0430\u0439\u043D-\u0438\u0433\u0440\u044B")))),
            r.data?.items.map(g => h("article", { class: "discover-card", key: g.id },
                h("div", { class: "game-cover" },
                    h(DiscoveryIcon, { name: "game" }),
                    h("strong", null, g.name),
                    h("span", null, g.category)),
                h("div", { class: "discover-card-body" },
                    h("p", null, g.description),
                    h("div", { class: "discover-stats" },
                        h("span", null,
                            h("b", null, g.my_score),
                            "\u0412\u0430\u0448 \u0440\u0435\u043A\u043E\u0440\u0434"),
                        h("span", null,
                            h("b", null, g.players),
                            "\u0418\u0433\u0440\u043E\u043A\u043E\u0432"),
                        h("span", null,
                            h("b", null, g.achievements),
                            "\u0414\u043E\u0441\u0442\u0438\u0436\u0435\u043D\u0438\u0439")),
                    h("div", { class: "discover-actions" },
                        h("a", { class: "primary", href: `/mini-apps/${g.id}` }, "\u0418\u0433\u0440\u0430\u0442\u044C"),
                        h("button", { onClick: () => setSelected(g.id) }, "\u0420\u0435\u0439\u0442\u0438\u043D\u0433 \u0438 \u043D\u0430\u0433\u0440\u0430\u0434\u044B")))))),
        selected && h(GameRanking, { key: selected, id: selected }));
}
function GameRanking({ id }) { const me = useMe(), r = useResource(`/games/${id}/ranking`); return h("section", { class: "discover-detail" },
    h("h2", null,
        r.data?.name,
        " \u00B7 \u0420\u0435\u0439\u0442\u0438\u043D\u0433"),
    h(ErrorLine, { error: r.error }),
    h("ol", { class: "game-ranking" }, r.data?.scores.map(x => h("li", null,
        h("a", { href: `/u/${x.username}` }, x.first_name || x.username),
        h("strong", null, x.score.toLocaleString('ru'))))),
    r.data?.scores.length === 0 && h("p", null, "\u041F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0451\u043D\u043D\u044B\u0445 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u043E\u0432 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442."),
    h("div", { class: "discover-grid" }, r.data?.achievements.map(a => h("div", { class: `achievement ${a.unlocked ? 'unlocked' : ''}` },
        h(DiscoveryIcon, { name: "diamond" }),
        h("h3", null, a.title),
        h("p", null,
            a.threshold,
            " \u043E\u0447\u043A\u043E\u0432 \u00B7 ",
            a.unlocked ? 'Получено' : 'Впереди')))),
    r.data?.owner_id === me?.id && h("details", { class: "discover-editor" },
        h("summary", null, "\u0418\u043D\u0441\u0442\u0440\u0443\u043C\u0435\u043D\u0442\u044B \u0440\u0430\u0437\u0440\u0430\u0431\u043E\u0442\u0447\u0438\u043A\u0430"),
        h("form", { onSubmit: e => { e.preventDefault(); const f = new FormData(e.currentTarget); void r.act(() => post(`/games/${id}/achievements`, { title: str(f, 'title'), threshold: num(f, 'threshold') })); } },
            h(Field, { name: "title", label: "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0434\u043E\u0441\u0442\u0438\u0436\u0435\u043D\u0438\u044F", max: 100 }),
            h(Field, { name: "threshold", label: "\u041F\u043E\u0440\u043E\u0433 \u043E\u0447\u043A\u043E\u0432", type: "number", value: 100 }),
            h("button", { disabled: r.busy }, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u0434\u043E\u0441\u0442\u0438\u0436\u0435\u043D\u0438\u0435")),
        h("form", { onSubmit: e => { e.preventDefault(); const f = new FormData(e.currentTarget); void r.act(() => post(`/games/${id}/scores`, { user_id: num(f, 'user_id'), score: num(f, 'score') })); } },
            h(Field, { name: "user_id", label: "ID \u0438\u0433\u0440\u043E\u043A\u0430", type: "number" }),
            h(Field, { name: "score", label: "\u041F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0451\u043D\u043D\u044B\u0439 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442", type: "number" }),
            h("button", { disabled: r.busy }, "\u041F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044C \u0440\u0435\u043A\u043E\u0440\u0434")))); }
export function LoyaltyPage() {
    const path = usePath(), me = useMe();
    if (new URLSearchParams(path.split("?")[1]).get("tab") === "promo") {
        return h(Frame, { kind: "diamond", title: "\u0410\u043A\u0446\u0438\u0438 \u0438 \u043C\u043E\u043D\u0435\u0442\u044B", lead: "\u041F\u043E\u0441\u043C\u043E\u0442\u0440\u0438\u0442\u0435, \u043A\u0430\u043A \u0441\u0432\u0435\u0440\u044F\u044E\u0442\u0441\u044F \u043F\u0435\u0440\u0441\u043E\u043D\u0430\u043B\u044C\u043D\u044B\u0435 \u0443\u0441\u043B\u043E\u0432\u0438\u044F." },
            h(CoinPromotion, { key: me?.id }));
    }
    return h(LoyaltyDashboard, null);
}
function LoyaltyDashboard() { const r = useResource('/loyalty'), key = useRef(crypto.randomUUID()); return h(Frame, { kind: "diamond", title: "\u0411\u043E\u043B\u044C\u0448\u0435 \u043F\u0440\u0438\u044F\u0442\u043D\u044B\u0445 \u043F\u043E\u0432\u043E\u0434\u043E\u0432", lead: "\u0412\u0430\u0448\u0438 \u0431\u043E\u043D\u0443\u0441\u044B, \u043D\u0435\u0431\u043E\u043B\u044C\u0448\u0438\u0435 \u043F\u0440\u0438\u0432\u0438\u043B\u0435\u0433\u0438\u0438 \u0438 \u0438\u0441\u0442\u043E\u0440\u0438\u044F \u043D\u0430\u0433\u0440\u0430\u0434." },
    h("p", null,
        h("a", { href: "/loyalty?tab=promo" }, "\u0410\u043A\u0446\u0438\u0438 \u0438 \u043C\u043E\u043D\u0435\u0442\u044B \u00B7 \u0434\u0435\u043C\u043E \u0431\u0435\u0437 \u043D\u0430\u0447\u0438\u0441\u043B\u0435\u043D\u0438\u0439")),
    h(ErrorLine, { error: r.error }),
    h(Pending, { data: r.data, error: r.error }),
    h("div", { class: "loyalty-balance" },
        h("div", null,
            h("span", null, "\u0412\u0430\u0448 \u0431\u0430\u043B\u0430\u043D\u0441"),
            h("strong", null,
                r.data?.points ?? '—',
                " ",
                h("small", null, "\u0431\u0430\u043B\u043B\u043E\u0432")),
            h("p", null, "\u0411\u0430\u043B\u043B\u044B \u043D\u0435 \u044F\u0432\u043B\u044F\u044E\u0442\u0441\u044F \u0434\u0435\u043D\u044C\u0433\u0430\u043C\u0438 \u0438 \u043D\u0435 \u0432\u044B\u0432\u043E\u0434\u044F\u0442\u0441\u044F.")),
        h(DiscoveryIcon, { name: "diamond" })),
    h("div", { class: "discover-grid" },
        h("article", { class: "discover-card" },
            h("div", { class: "discover-card-body" },
                h("span", { class: "discover-pill" }, "\u041A\u0430\u043A \u043D\u0430\u043A\u043E\u043F\u0438\u0442\u044C"),
                h("h2", null, "\u0417\u0430\u043A\u0430\u0437\u044B \u0441 \u0445\u043E\u0440\u043E\u0448\u0438\u043C \u0444\u0438\u043D\u0430\u043B\u043E\u043C"),
                h("p", null,
                    "\u041F\u043E\u043B\u0443\u0447\u0438\u0442\u0435 ",
                    r.data?.cashback_percent || 1,
                    "% \u043E\u0442 \u0441\u0442\u043E\u0438\u043C\u043E\u0441\u0442\u0438 \u043C\u043E\u043D\u0435\u0442\u0430\u043C\u0438 \u0432 \u0432\u0438\u0434\u0435 \u0431\u0430\u043B\u043B\u043E\u0432 \u043F\u043E\u0441\u043B\u0435 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u0438\u044F \u043F\u043E\u043B\u0443\u0447\u0435\u043D\u0438\u044F. \u041E\u043A\u0440\u0443\u0433\u043B\u0435\u043D\u0438\u0435 \u0432\u043D\u0438\u0437, \u0434\u043E 100 \u0431\u0430\u043B\u043B\u043E\u0432 \u0432 \u0441\u0443\u0442\u043A\u0438."),
                h("a", { href: "/market" }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u041C\u0430\u0440\u043A\u0435\u0442 \u2192"))),
        h("article", { class: "discover-card" },
            h("div", { class: "discover-card-body" },
                h("span", { class: "discover-pill" }, "50 \u0431\u0430\u043B\u043B\u043E\u0432"),
                h("h2", null, "\u0421\u0442\u0430\u0442\u044C \u0437\u0430\u043C\u0435\u0442\u043D\u0435\u0435"),
                h("p", null, "\u041F\u043E\u0434\u043D\u0438\u043C\u0438\u0442\u0435 \u043E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u043D\u043D\u0443\u044E \u0430\u043D\u043A\u0435\u0442\u0443 \u0437\u043D\u0430\u043A\u043E\u043C\u0441\u0442\u0432 \u043D\u0430 30 \u043C\u0438\u043D\u0443\u0442."),
                h("button", { class: "primary", disabled: r.busy || !r.data || r.data.points < 50, onClick: () => { if (confirm('Обменять 50 баллов на продвижение анкеты?'))
                        void r.act(async () => { await post('/loyalty/redeem', { request_key: key.current }); key.current = crypto.randomUUID(); }); } }, "\u041E\u0431\u043C\u0435\u043D\u044F\u0442\u044C \u0431\u0430\u043B\u043B\u044B")))),
    h("p", { class: "discover-notice" }, "\u041A\u0435\u0448\u0431\u044D\u043A \u043D\u0430\u0447\u0438\u0441\u043B\u044F\u0435\u0442\u0441\u044F \u0431\u043E\u043D\u0443\u0441\u043D\u044B\u043C\u0438 \u0431\u0430\u043B\u043B\u0430\u043C\u0438 \u0437\u0430 \u043F\u043E\u043A\u0443\u043F\u043A\u0438, \u043E\u043F\u043B\u0430\u0447\u0435\u043D\u043D\u044B\u0435 \u043C\u043E\u043D\u0435\u0442\u0430\u043C\u0438. \u0411\u0430\u043B\u043B\u044B \u043C\u043E\u0436\u043D\u043E \u043E\u0431\u043C\u0435\u043D\u044F\u0442\u044C \u043D\u0430 \u043F\u0440\u043E\u0434\u0432\u0438\u0436\u0435\u043D\u0438\u0435 \u0430\u043D\u043A\u0435\u0442\u044B; \u0432\u044B\u0432\u0435\u0441\u0442\u0438 \u0438\u043B\u0438 \u043F\u0435\u0440\u0435\u0432\u0435\u0441\u0442\u0438 \u0438\u0445 \u043D\u0435\u043B\u044C\u0437\u044F."),
    h("section", { class: "discover-detail" },
        h("h2", null, "\u0418\u0441\u0442\u043E\u0440\u0438\u044F \u0431\u043E\u043D\u0443\u0441\u043E\u0432"),
        r.data?.history.length === 0 ? h("p", null, "\u041F\u0435\u0440\u0432\u043E\u0435 \u043D\u0430\u0447\u0438\u0441\u043B\u0435\u043D\u0438\u0435 \u043F\u043E\u044F\u0432\u0438\u0442\u0441\u044F \u0437\u0434\u0435\u0441\u044C.") : r.data?.history.map(x => h("div", { class: "discover-row" },
            h("div", null,
                h("strong", null, x.reason),
                h("p", null, new Date(x.created_at).toLocaleString('ru'))),
            h("b", null,
                x.points > 0 ? '+' : '',
                x.points))))); }
