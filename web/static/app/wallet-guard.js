import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { me } from "./session.js";
import { get } from "./api.js";
const review = "https://mangoecosystem.ru/footprint#transfers";
const key = (id, flag) => "sn.wallet.v1." + id + "." + flag;
const transient = new Map();
function read(id, flag) {
    const name = key(id, flag);
    if (transient.has(name))
        return transient.get(name);
    try {
        return localStorage.getItem(name) === "1";
    }
    catch {
        return false;
    }
}
function store(id, flag, on) {
    const name = key(id, flag);
    try {
        localStorage.setItem(name, on ? "1" : "0");
        transient.delete(name);
        return true;
    }
    catch {
        transient.set(name, on);
        return false;
    }
}
export const anonymousDefault = () => !!me() && read(me().id, "anonymous");
let pending = false;
function closeDetail() {
    document.querySelector("dialog[data-sn-receipt]")?.close();
}
export function WalletGuard({ owner, children }) {
    const [hidden, mask] = useState(() => !!owner && read(owner, "private"));
    const [revealed, reveal] = useState(false);
    const [anon, choose] = useState(anonymousDefault);
    const [temporary, warn] = useState(false);
    useEffect(() => {
        function conceal() { reveal(false); closeDetail(); }
        function refresh(e) {
            if (!owner || (e.key && !e.key.startsWith("sn.wallet.v1." + owner + ".")))
                return;
            conceal();
            mask(read(owner, "private"));
            choose(anonymousDefault());
        }
        function visibility() { if (document.hidden)
            conceal(); }
        window.addEventListener("storage", refresh);
        document.addEventListener("visibilitychange", visibility);
        window.addEventListener("pagehide", conceal);
        return () => {
            closeDetail();
            window.removeEventListener("storage", refresh);
            document.removeEventListener("visibilitychange", visibility);
            window.removeEventListener("pagehide", conceal);
        };
    }, [owner]);
    if (!owner)
        return null;
    return h("div", { class: "sn-wallet-body" },
        h("div", { class: "sw-options" },
            h("label", null,
                h("input", { type: "checkbox", role: "switch", checked: hidden, onChange: e => {
                        const value = e.currentTarget.checked;
                        reveal(false);
                        mask(value);
                        if (!store(owner, "private", value))
                            warn(true);
                    } }),
                "\u041F\u0440\u0438\u0432\u0430\u0442\u043D\u044B\u0439 \u0440\u0435\u0436\u0438\u043C"),
            h("label", null,
                h("input", { type: "checkbox", role: "switch", checked: anon, onChange: e => {
                        const value = e.currentTarget.checked;
                        choose(value);
                        if (!store(owner, "anonymous", value))
                            warn(true);
                    } }),
                "\u0410\u043D\u043E\u043D\u0438\u043C\u043D\u043E \u043F\u043E \u0443\u043C\u043E\u043B\u0447\u0430\u043D\u0438\u044E"),
            h("small", null, "\u0414\u043B\u044F \u043F\u043E\u0434\u0430\u0440\u043A\u043E\u0432 \u0438 \u0432\u0437\u043D\u043E\u0441\u043E\u0432 \u0432 \u0441\u0431\u043E\u0440\u044B. \u0412\u044B\u0431\u043E\u0440 \u043C\u043E\u0436\u043D\u043E \u0438\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u043F\u0435\u0440\u0435\u0434 \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u043E\u0439."),
            h("small", null, temporary ? "Настройки действуют до закрытия страницы." : "Настройки сохранены для этого профиля в браузере."),
            h("a", { href: review, target: "_blank", rel: "noopener noreferrer" }, "\u041F\u0440\u043E\u0432\u0435\u0440\u0438\u0442\u044C \u0432\u0445\u043E\u0434\u044B \u0432 Mango Anti-Fraud \u2197")),
        hidden && h("div", { class: "sw-lock" },
            h("strong", null, revealed ? "Данные открыты до ухода со страницы" : "Баланс, операции и покупки скрыты"),
            h("button", { type: "button", class: "ghost", onClick: () => { closeDetail(); reveal(!revealed); } }, revealed ? "Скрыть снова" : "Показать временно")),
        (!hidden || revealed) && children);
}
function add(parent, tag, value) {
    const el = document.createElement(tag);
    el.textContent = value;
    parent.append(el);
    return el;
}
function sheet(title, rows, reasons) {
    const dialog = document.createElement("dialog");
    dialog.className = "sw-sheet";
    dialog.setAttribute("aria-label", title);
    if (!reasons)
        dialog.dataset.snReceipt = "yes";
    add(dialog, "h2", title);
    const data = add(dialog, "dl", "");
    for (const [key, value] of rows) {
        add(data, "dt", key);
        add(data, "dd", value);
    }
    if (reasons) {
        if (reasons.length) {
            const alert = add(dialog, "div", "");
            alert.className = "sw-warning";
            alert.setAttribute("role", "alert");
            add(alert, "strong", "Mango Anti-Fraud · проверьте перевод");
            for (const reason of reasons)
                add(alert, "p", reason);
        }
        add(dialog, "p", "Проверка в браузере. Если вас торопят или просят назвать код, отмените перевод.");
        const link = document.createElement("a");
        link.href = review;
        link.rel = "noopener noreferrer";
        link.target = "_blank";
        link.textContent = "Проверить входы в Mango ID ↗";
        dialog.append(link);
    }
    else
        add(dialog, "p", "Сведения из личного кошелька. Это не кассовый чек.");
    const actions = add(dialog, "div", "");
    actions.className = "sw-buttons";
    const cancel = add(actions, "button", reasons ? "Отменить" : "Закрыть");
    cancel.className = "ghost";
    cancel.onclick = () => dialog.close();
    if (reasons) {
        const accept = add(actions, "button", reasons.length ? "Проверил, перевести" : "Подтвердить перевод");
        accept.className = "primary";
        accept.onclick = () => dialog.close("ok");
    }
    return new Promise(resolve => {
        const dismiss = () => dialog.close();
        const visibility = () => { if (document.hidden)
            dismiss(); };
        const done = () => {
            document.removeEventListener("visibilitychange", visibility);
            window.removeEventListener("pagehide", dismiss);
            window.removeEventListener("popstate", dismiss);
            dialog.remove();
            resolve(dialog.returnValue === "ok");
        };
        document.body.append(dialog);
        dialog.addEventListener("close", done, { once: true });
        document.addEventListener("visibilitychange", visibility);
        window.addEventListener("pagehide", dismiss);
        window.addEventListener("popstate", dismiss);
        try {
            dialog.showModal();
            cancel.focus();
        }
        catch {
            done();
        }
    });
}
const date = (value) => new Date(value).toLocaleString("ru-RU");
export function receipt(t, label) {
    void sheet("Квитанция об операции", [
        ["Номер", String(t.id)], ["Дата", date(t.created_at)], ["Операция", label],
        [t.direction === "in" ? "Отправитель" : "Получатель", t.counterparty.name],
        [t.direction === "in" ? "Зачислено" : "Списано", t.amount.toLocaleString("ru-RU") + " мон."],
        ["Назначение", t.memo || "Без комментария"]
    ]);
}
export function purchaseReceipt(id, when, amount, quantity, status) {
    void sheet("Квитанция о пополнении", [
        ["Заказ", id], ["Дата", date(when)], ["Сумма заказа", amount], ["Пакет", quantity], ["Статус", status]
    ]);
}
export async function confirmTransfer({ amount, recipient, kind }) {
    const owner = me()?.id;
    if (!owner || pending || !Number.isSafeInteger(amount) || amount < 1)
        return false;
    const current = location.href;
    pending = true;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2400);
    try {
        const reasons = [];
        const w = await get("/wallet", ctrl.signal).catch(() => null);
        if (!w || !Array.isArray(w.transactions?.items))
            reasons.push("Не удалось проверить недавние списания.");
        else {
            if (w.balance > 0 && amount * 2 >= w.balance)
                reasons.push("Сумма составляет не меньше половины доступных монет.");
            const recent = w.transactions.items.filter(t => t.direction === "out" && Math.abs(Date.now() - Date.parse(t.created_at)) < 300000);
            if (recent.some(t => t.amount === amount))
                reasons.push("За пять минут уже было списание на эту сумму.");
            if (recent.length >= 3)
                reasons.push("За пять минут прошло несколько списаний подряд.");
        }
        if (amount >= 1000)
            reasons.push("Крупный перевод от 1 000 монет.");
        const valid = () => me()?.id === owner && location.href === current && !document.hidden;
        if (!valid())
            return false;
        const labels = { person: "Получатель", community: "Сообщество", live: "Эфир", fundraiser: "Сбор" };
        return await sheet("Проверка перевода", [[labels[kind], recipient], ["К списанию", amount.toLocaleString("ru-RU") + " мон."]], reasons) && valid();
    }
    finally {
        clearTimeout(timer);
        pending = false;
    }
}
