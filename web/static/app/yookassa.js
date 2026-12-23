import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { ApiError, get, post, put } from "./api.js";
import { Loading, ErrorLine, useLoad } from "./ui.js";
import { Icon } from "./shellparts.js";
const endpoint = "/admin/yookassa";
const vat = ["Без НДС", "0%", "10%", "20%", "10/110", "20/120", "5%", "7%", "5/105", "7/107", "22%", "22/122"];
const tax = ["Из настроек кассы", "Общая", "УСН «Доходы»", "УСН «Доходы минус расходы»", "ЕНВД", "ЕСХН", "Патент"];
const events = ["payment.succeeded", "payment.canceled", "refund.succeeded"];
const receiptText = { succeeded: "зарегистрирован", pending: "ожидает регистрации", canceled: "отклонён" };
const date = (v) => v ? new Date(v).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" }) : "";
const problem = (err) => err instanceof ApiError && /[а-яё]/i.test(err.message) ? err.message : "Не удалось выполнить запрос. Обновите страницу и проверьте состояние настроек.";
export function YooKassaTab() {
    const q = useLoad(() => get(endpoint), []);
    if (q.error)
        return h("div", null,
            h(ErrorLine, { error: q.error }),
            h("button", { class: "ghost", onClick: q.reload }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C"));
    if (!q.data)
        return h(Loading, null);
    return h("div", { class: "yk-panel" },
        h(Merchant, { data: q.data, update: q.set }),
        h(OperatorForm, { data: q.data }));
}
function Merchant({ data: d, update }) {
    const [shop, setShop] = useState(d.shop_id);
    const [key, setKey] = useState("");
    const [rate, setRate] = useState(d.vat_code);
    const [system, setSystem] = useState(d.tax_system_code);
    const [confirmed, setConfirmed] = useState(d.webhook_confirmed);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [copy, setCopy] = useState("");
    const same = shop === d.shop_id;
    const changed = !same || !!key || rate !== d.vat_code || system !== d.tax_system_code || confirmed !== d.webhook_confirmed;
    const connected = same && !!d.verified_at;
    const ready = connected && d.shop_active && !d.is_test && d.receipts_enabled && d.webhook_confirmed && d.operator_ready && !d.inn_mismatch && d.webhook_url.startsWith("https://");
    const status = d.enabled ? "Продажи включены" : d.is_test ? "Тестовый магазин" : d.verified_at ? "Продажи приостановлены" : "Магазин не подключён";
    const items = [
        ["Боевой магазин", connected && d.shop_active && !d.is_test],
        ["Чеки", connected && d.receipts_enabled],
        ["Уведомления", connected && d.webhook_confirmed],
        ["Реквизиты", d.operator_ready && !d.inn_mismatch],
    ];
    async function save(action) {
        if (busy)
            return;
        if (action === "start" && (!ready || changed || !confirm("Включить реальные платежи за монеты в магазине " + shop + "? Покупатели смогут оплачивать заказы в рублях.")))
            return;
        setBusy(true);
        setMessage("");
        setError("");
        try {
            const result = action === "pause" ? await post(endpoint + "/pause") : await put(endpoint, {
                version: d.version, shop_id: shop, secret_key: key, vat_code: rate, tax_system_code: system, webhook_confirmed: confirmed,
                enabled: action === "start" || d.enabled && d.source === "admin"
            });
            update(result);
            setShop(result.shop_id);
            setRate(result.vat_code);
            setSystem(result.tax_system_code);
            setConfirmed(result.webhook_confirmed);
            setMessage(action === "start" ? "Приём платежей включён." : action === "pause" ? "Новые покупки приостановлены. Обработка возвратов продолжается." : "Магазин проверен. Настройки сохранены.");
        }
        catch (err) {
            setError(problem(err));
        }
        finally {
            setBusy(false);
            setKey("");
        }
    }
    async function copyURL() {
        try {
            await navigator.clipboard.writeText(d.webhook_url);
            setCopy("Адрес скопирован");
        }
        catch {
            setCopy("Выделите адрес и скопируйте его вручную.");
        }
    }
    return h("form", { class: "yk-form", autoComplete: "off", onSubmit: e => { e.preventDefault(); void save("save"); }, onInput: () => { setMessage(""); setError(""); } },
        h("div", { class: "yk-intro" },
            h("div", { class: "yk-row" },
                h("div", null,
                    h("h2", null, "\u042EKassa"),
                    h("p", null, "\u041E\u043F\u043B\u0430\u0442\u0430 \u043C\u043E\u043D\u0435\u0442 SocialNet \u0432 \u0440\u0443\u0431\u043B\u044F\u0445")),
                h("strong", { class: "yk-state" + (d.enabled ? " active" : "") }, status)),
            h("ul", { class: "yk-steps" }, items.map(([title, ok]) => h("li", { key: title, class: ok ? "done" : "" },
                h("span", { "aria-hidden": "true" }, ok ? "✓" : "○"),
                title,
                h("span", { class: "sr-only" }, ok ? " — готово" : " — требуется настройка")))),
            d.enabled && d.source === "admin" && h("button", { type: "button", class: "ghost danger", disabled: busy, onClick: () => void save("pause") }, "\u041F\u0440\u0438\u043E\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u044C \u043F\u0440\u043E\u0434\u0430\u0436\u0438")),
        h("div", { class: "yk-grid" },
            h("section", { class: "yk-card" },
                h("h3", null,
                    h(Icon, { name: "bag" }),
                    "\u041C\u0430\u0433\u0430\u0437\u0438\u043D"),
                h("label", null,
                    "Shop ID",
                    h("input", { required: true, inputMode: "numeric", pattern: "[1-9][0-9]*", maxLength: 32, placeholder: "\u041D\u043E\u043C\u0435\u0440 \u043C\u0430\u0433\u0430\u0437\u0438\u043D\u0430", value: shop, disabled: d.enabled, onInput: e => { setShop(e.currentTarget.value.trim()); setConfirmed(false); setKey(""); } })),
                h("label", null,
                    "\u0421\u0435\u043A\u0440\u0435\u0442\u043D\u044B\u0439 \u043A\u043B\u044E\u0447",
                    h("input", { required: !same || !d.key_set, type: "password", maxLength: 512, autoComplete: "new-password", placeholder: same && d.key_set ? "Сохранён · введите для замены" : "Ключ из кабинета ЮKassa", value: key, onInput: e => setKey(e.currentTarget.value) })),
                h("p", null, "\u041A\u043B\u044E\u0447 \u0445\u0440\u0430\u043D\u0438\u0442\u0441\u044F \u0432 \u0437\u0430\u0448\u0438\u0444\u0440\u043E\u0432\u0430\u043D\u043D\u043E\u043C \u0432\u0438\u0434\u0435. \u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 \u043C\u0430\u0433\u0430\u0437\u0438\u043D\u0430 \u043F\u0440\u043E\u0445\u043E\u0434\u0438\u0442 \u0431\u0435\u0437 \u0441\u043F\u0438\u0441\u0430\u043D\u0438\u044F \u0434\u0435\u043D\u0435\u0433."),
                connected ? h("p", null,
                    "\u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 ",
                    date(d.verified_at),
                    " \u00B7 ",
                    d.is_test ? "тестовый режим" : d.shop_active ? "боевой магазин" : "магазин отключён") : h("a", { href: "https://yookassa.ru/", target: "_blank", rel: "noopener noreferrer" }, "\u041F\u043E\u0434\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u043C\u0430\u0433\u0430\u0437\u0438\u043D \u0432 \u042EKassa"),
                d.source === "environment" && h("p", null, "\u0418\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442\u0441\u044F \u043A\u043E\u043D\u0444\u0438\u0433\u0443\u0440\u0430\u0446\u0438\u044F \u0441\u0435\u0440\u0432\u0435\u0440\u0430. \u0421\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u0435 \u043F\u0435\u0440\u0435\u043D\u0435\u0441\u0451\u0442 \u0443\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0435 \u0432 \u043F\u0430\u043D\u0435\u043B\u044C \u0438 \u043F\u0440\u0438\u043E\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442 \u043F\u0440\u043E\u0434\u0430\u0436\u0438.")),
            h("section", { class: "yk-card" },
                h("h3", null,
                    h(Icon, { name: "file" }),
                    "\u042D\u043B\u0435\u043A\u0442\u0440\u043E\u043D\u043D\u044B\u0435 \u0447\u0435\u043A\u0438"),
                h("label", null,
                    "\u0421\u0442\u0430\u0432\u043A\u0430 \u041D\u0414\u0421",
                    h("select", { value: rate, onChange: e => setRate(+e.currentTarget.value) }, vat.map((s, i) => h("option", { key: i, value: i + 1 }, s)))),
                h("label", null,
                    "\u0421\u0438\u0441\u0442\u0435\u043C\u0430 \u043D\u0430\u043B\u043E\u0433\u043E\u043E\u0431\u043B\u043E\u0436\u0435\u043D\u0438\u044F",
                    h("select", { value: system, onChange: e => setSystem(+e.currentTarget.value) }, tax.map((s, i) => h("option", { key: i, value: i }, s)))),
                h("p", null, "\u041F\u0440\u0438 \u043E\u043F\u043B\u0430\u0442\u0435 \u043F\u0435\u0440\u0435\u0434\u0430\u0451\u043C \u0432 \u043A\u0430\u0441\u0441\u0443 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0451\u043D\u043D\u0443\u044E \u043F\u043E\u0447\u0442\u0443 \u043F\u043E\u043A\u0443\u043F\u0430\u0442\u0435\u043B\u044F \u0438 \u0441\u0443\u043C\u043C\u0443 \u0437\u0430\u043A\u0430\u0437\u0430. \u041F\u0440\u0435\u0434\u043C\u0435\u0442 \u0440\u0430\u0441\u0447\u0451\u0442\u0430 \u2014 \u0443\u0441\u043B\u0443\u0433\u0430, \u043F\u043E\u043B\u043D\u044B\u0439 \u0440\u0430\u0441\u0447\u0451\u0442."),
                connected ? h("p", { class: d.receipts_enabled ? "" : "error" }, d.receipts_enabled ? "Чеки включены в ЮKassa" + (d.receipt_provider ? " · " + d.receipt_provider : "") : "Включите отправку чеков в ЮKassa и повторите проверку.") : h("a", { href: "https://yookassa.ru/developers/payment-acceptance/receipts/basics", target: "_blank", rel: "noopener noreferrer" }, "\u041A\u0430\u043A \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u0447\u0435\u043A\u0438"),
                d.last_receipt && h("p", null,
                    "\u041F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0439 \u0441\u0442\u0430\u0442\u0443\u0441 \u0447\u0435\u043A\u0430 \u00B7 ",
                    receiptText[d.last_receipt],
                    " \u00B7 ",
                    date(d.last_receipt_at)))),
        h("section", { class: "yk-card" },
            h("h3", null,
                h(Icon, { name: "bell" }),
                "\u0423\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F \u043E \u043F\u043B\u0430\u0442\u0435\u0436\u0430\u0445"),
            h("p", null,
                "\u0412 ",
                h("a", { href: "https://yookassa.ru/my/merchant/integration/http-notifications", target: "_blank", rel: "noopener noreferrer" }, "\u043A\u0430\u0431\u0438\u043D\u0435\u0442\u0435 \u042EKassa"),
                " \u043E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 \u00AB\u0418\u043D\u0442\u0435\u0433\u0440\u0430\u0446\u0438\u044F\u00BB \u2192 \u00ABHTTP-\u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F\u00BB. \u0414\u043E\u0431\u0430\u0432\u044C\u0442\u0435 \u044D\u0442\u043E\u0442 \u0430\u0434\u0440\u0435\u0441 \u0438 \u0432\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0442\u0440\u0438 \u0441\u043E\u0431\u044B\u0442\u0438\u044F."),
            h("div", { class: "yk-copy" },
                h("code", null, d.webhook_url),
                h("button", { type: "button", class: "ghost", onClick: () => void copyURL() }, "\u0421\u043A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u0442\u044C")),
            copy && h("p", { role: "status" }, copy),
            h("div", { class: "yk-events" }, events.map(event => h("code", { key: event }, event))),
            h("label", { class: "yk-check" },
                h("input", { type: "checkbox", checked: confirmed, disabled: !shop || d.enabled && d.source === "admin", onChange: e => setConfirmed(e.currentTarget.checked) }),
                h("span", null, "\u042F \u0434\u043E\u0431\u0430\u0432\u0438\u043B \u0430\u0434\u0440\u0435\u0441 \u0438 \u0432\u043A\u043B\u044E\u0447\u0438\u043B \u0432\u0441\u0435 \u0442\u0440\u0438 \u0441\u043E\u0431\u044B\u0442\u0438\u044F \u0434\u043B\u044F \u044D\u0442\u043E\u0433\u043E \u043C\u0430\u0433\u0430\u0437\u0438\u043D\u0430")),
            h("p", null, d.last_event ? "Последнее проверенное событие · " + d.last_event + " · " + date(d.last_event_at) : "Проверенных уведомлений пока нет. Отметка выше подтверждает только вашу настройку.")),
        h("div", { class: "yk-actions" },
            d.inn_mismatch && h("p", { class: "error" }, "\u0418\u041D\u041D \u043E\u043F\u0435\u0440\u0430\u0442\u043E\u0440\u0430 \u0438 \u043C\u0430\u0433\u0430\u0437\u0438\u043D\u0430 \u043D\u0435 \u0441\u043E\u0432\u043F\u0430\u0434\u0430\u044E\u0442."),
            !d.enabled && !ready && h("p", null, "\u0414\u043B\u044F \u0437\u0430\u043F\u0443\u0441\u043A\u0430 \u043F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0431\u043E\u0435\u0432\u043E\u0439 \u043C\u0430\u0433\u0430\u0437\u0438\u043D, \u0447\u0435\u043A\u0438 \u0438 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F. \u041E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u0442\u044C \u0440\u0435\u043A\u0432\u0438\u0437\u0438\u0442\u044B \u043C\u043E\u0436\u043D\u043E \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u043E \u043D\u0438\u0436\u0435."),
            d.enabled && changed && h("p", null, "\u0418\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u043F\u0440\u0438\u043C\u0435\u043D\u044F\u0442\u0441\u044F \u043A \u043D\u043E\u0432\u044B\u043C \u043F\u043E\u043A\u0443\u043F\u043A\u0430\u043C \u0441\u0440\u0430\u0437\u0443 \u043F\u043E\u0441\u043B\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u044F."),
            error && h("p", { class: "error", role: "alert" }, error),
            message && h("p", { role: "status" }, message),
            h("div", { class: "yk-buttons" },
                h("button", { class: "primary", type: "submit", disabled: busy }, busy ? "Подождите…" : "Проверить и сохранить"),
                !d.enabled && h("button", { class: "ghost", type: "button", disabled: busy || !ready || changed, onClick: () => void save("start") }, "\u0412\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u043F\u0440\u043E\u0434\u0430\u0436\u0438"))));
}
function OperatorForm({ data: d }) {
    const [op, setOp] = useState(d.operator);
    const [verified, setVerified] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    function field(k, label, n) {
        return h("label", null,
            label,
            h("input", { type: k === "email" ? "email" : "text", inputMode: k === "inn" ? "numeric" : undefined, pattern: k === "inn" ? "[0-9]{10}([0-9]{2})?" : undefined, required: true, maxLength: n, value: op[k], onInput: e => { setVerified(false); setError(""); setOp({ ...op, [k]: e.currentTarget.value }); } }));
    }
    async function publish(e) {
        e.preventDefault();
        if (!verified || busy || !confirm("Опубликовать реквизиты " + op.name + " (ИНН " + op.inn + ")? Все пользователи, включая вас, должны будут заново принять документы."))
            return;
        setBusy(true);
        setError("");
        try {
            await put(endpoint + "/operator", { ...op, publish: true });
            location.reload();
        }
        catch (err) {
            setError(problem(err));
            setBusy(false);
        }
    }
    return h("form", { class: "yk-card", onSubmit: publish },
        h("div", { class: "yk-row" },
            h("h3", null,
                h(Icon, { name: "shield" }),
                "\u0420\u0435\u043A\u0432\u0438\u0437\u0438\u0442\u044B \u043E\u043F\u0435\u0440\u0430\u0442\u043E\u0440\u0430"),
            h("a", { href: "/legal/privacy", target: "_blank", rel: "noopener" },
                "\u0420\u0435\u0434\u0430\u043A\u0446\u0438\u044F \u2116",
                op.revision)),
        h("p", null,
            d.operator_ready ? "Действующие реквизиты опубликованы." : "Укажите официальные данные оператора.",
            " \u041E\u043D\u0438 \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F \u0432 \u043E\u0442\u043A\u0440\u044B\u0442\u044B\u0445 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0430\u0445 SocialNet."),
        h("div", { class: "yk-grid" },
            field("name", "Наименование организации или ФИО ИП", 240),
            field("inn", "ИНН", 12),
            field("address", "Адрес оператора", 500),
            field("email", "Почта для обращений", 254)),
        h("label", { class: "yk-check" },
            h("input", { type: "checkbox", checked: verified, onChange: e => setVerified(e.currentTarget.checked) }),
            h("span", null, "\u042F \u043F\u0440\u043E\u0432\u0435\u0440\u0438\u043B \u0440\u0435\u043A\u0432\u0438\u0437\u0438\u0442\u044B \u0438 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0430\u044E \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u044E. \u0412\u0441\u0435\u043C \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F\u043C \u043F\u043E\u0442\u0440\u0435\u0431\u0443\u0435\u0442\u0441\u044F \u0437\u0430\u043D\u043E\u0432\u043E \u043F\u0440\u0438\u043D\u044F\u0442\u044C \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u044B.")),
        d.enabled && h("p", null, "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u043F\u0440\u0438\u043E\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u0435 \u043F\u0440\u043E\u0434\u0430\u0436\u0438."),
        error && h("p", { class: "error", role: "alert" }, error),
        h("div", null,
            h("button", { class: "primary", disabled: busy || !verified || d.enabled, type: "submit" }, "\u041E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u0442\u044C \u0440\u0435\u043A\u0432\u0438\u0437\u0438\u0442\u044B")));
}
