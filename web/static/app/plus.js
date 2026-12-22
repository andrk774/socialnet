// Подписка «Плюс» за монеты.
import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, patch, post } from "./api.js";
import { calendarEvent } from "./calendar-event.js";
import { coins } from "./coins.js";
import { loadMe, useMe } from "./session.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
const limitNames = {
    antennas: "Своих лент", companion_ads: "Открытых объявлений о попутчиках", articles_day: "Статей в сутки",
    offline_tiles: "Тайлов карты на офлайн-маршрут", club_emoji: "Эмодзи в вашем сообществе",
};
const dateFmt = new Intl.DateTimeFormat("ru", { day: "numeric", month: "long", year: "numeric" });
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
export function premiumCalendar(expiresAt) {
    const when = Date.parse(expiresAt);
    if (!Number.isFinite(when) || when <= Date.now())
        return;
    const body = calendarEvent({
        category: "premium", id: when, title: "Проверить подписку SocialNet Premium",
        starts_at: expiresAt, ends_at: new Date(when + 15 * 60000).toISOString(),
        notifyDayBefore: when - Date.now() > 86400000,
    }, location.hostname);
    const url = URL.createObjectURL(new Blob([body], { type: "text/calendar;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "socialnet-premium.ics";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function PlusPage() {
    const me = useMe();
    const wallet = useLoad(() => get("/wallet?limit=1"), []);
    const [receipt, setReceipt] = useState("");
    const st = useLoad(() => get("/plus"), []);
    const [key, setKey] = useState(newKey); // один ключ на одну покупку: повтор не спишет дважды
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    if (st.error)
        return h(ErrorLine, { error: st.error });
    if (!st.data)
        return h(Loading, null);
    const p = st.data;
    const terms = p.auto_renew ? "Автопродление включено." : "Без автоматических списаний.";
    const buy = async () => {
        if (busy || !confirm(`Списать ${coins(p.price)} за SocialNet Premium на ${p.days} дней? ${terms}`))
            return;
        setBusy(true);
        setError(null);
        setReceipt("");
        try {
            const result = await post("/plus/buy", { price: p.price, idempotency_key: key });
            setKey(newKey());
            st.set(result);
            wallet.reload();
            setReceipt("Подписка оплачена. На балансе " + coins(result.balance) + ".");
            await loadMe();
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    };
    const renew = async (on) => {
        if (busy || (on && !confirm(`Автоматически списывать ${coins(p.price)} за каждые ${p.days} дней SocialNet Premium? Отключить продление можно здесь.`)))
            return;
        setBusy(true);
        setError(null);
        setReceipt("");
        try {
            st.set(await patch("/plus", { auto_renew: on }));
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    };
    const insufficient = wallet.data && (wallet.data.debt > 0 || wallet.data.balance < p.price);
    return (h("section", { class: "plus-page" },
        h("header", { class: "premium-intro" },
            h("h1", null, "SocialNet Premium"),
            h("p", null,
                "\u041F\u043E\u0434\u043F\u0438\u0441\u043A\u0430 \u00AB\u041F\u043B\u044E\u0441\u00BB \u00B7 ",
                coins(p.price),
                " \u0437\u0430 ",
                p.days,
                " \u0434\u043D\u0435\u0439"),
            p.active && h("strong", null,
                "\u0414\u0435\u0439\u0441\u0442\u0432\u0443\u0435\u0442 \u0434\u043E ",
                dateFmt.format(new Date(p.expires_at))),
            h("p", null, terms),
            p.active && p.expires_at && Date.parse(p.expires_at) > Date.now() &&
                h("button", { class: "ghost", type: "button", onClick: () => premiumCalendar(p.expires_at) }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0434\u0430\u0442\u0443 \u043E\u043A\u043E\u043D\u0447\u0430\u043D\u0438\u044F \u0432 \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044C (.ics)"),
            p.expires_at && (p.active || p.auto_renew) && h("button", { class: "ghost", disabled: busy, onClick: () => renew(!p.auto_renew) }, p.auto_renew ? "Отключить автопродление" : "Включить автопродление")),
        h("table", { class: "plus-table" },
            h("thead", null,
                h("tr", null,
                    h("th", null, "\u0412\u043E\u0437\u043C\u043E\u0436\u043D\u043E\u0441\u0442\u0438"),
                    h("th", null, "\u041E\u0431\u044B\u0447\u043D\u043E"),
                    h("th", null, "Premium"))),
            h("tbody", null,
                Object.entries(p.limits).map(([k, [a, b]]) => h("tr", { key: k },
                    h("td", null, limitNames[k] ?? k),
                    h("td", null, a),
                    h("td", null,
                        h("strong", null, b)))),
                h("tr", null,
                    h("td", null, "\u041E\u0431\u0449\u0435\u043D\u0438\u0435, \u0437\u0432\u043E\u043D\u043A\u0438 \u0438 \u043C\u0443\u0437\u044B\u043A\u0430"),
                    h("td", null, "\u2713"),
                    h("td", null, "\u2713")),
                h("tr", null,
                    h("td", null, "\u0420\u0430\u0437\u043C\u0435\u0440 \u043E\u0434\u043D\u043E\u0433\u043E \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0430"),
                    h("td", null, "50 \u041C\u0411"),
                    h("td", null, "100 \u041C\u0411")),
                h("tr", null,
                    h("td", null, "\u0412\u0438\u0434\u0435\u043E\u0430\u0432\u0430\u0442\u0430\u0440"),
                    h("td", null, "\u2014"),
                    h("td", null, "\u2713")),
                h("tr", null,
                    h("td", null, "\u0411\u0435\u0437 \u0440\u0435\u043A\u043B\u0430\u043C\u043D\u044B\u0445 \u043E\u0431\u044A\u044F\u0432\u043B\u0435\u043D\u0438\u0439 \u043F\u043B\u0430\u0442\u0444\u043E\u0440\u043C\u044B"),
                    h("td", null, "\u2014"),
                    h("td", null, "\u2713")),
                h("tr", null,
                    h("td", null, "\u0417\u043D\u0430\u0447\u043E\u043A \u0432 \u043F\u0440\u043E\u0444\u0438\u043B\u0435"),
                    h("td", null, "\u2014"),
                    h("td", null,
                        h("span", { class: "plus-badge" }, "\u041F\u043B\u044E\u0441"))),
                h("tr", null,
                    h("td", null, "\u0421\u043F\u0438\u0441\u043E\u043A \u0433\u0440\u0443\u043F\u043F\u044B CSV \u0434\u043B\u044F \u0440\u0435\u0433\u0438\u0441\u0442\u0440\u0430\u0446\u0438\u0438 \u0432 \u041C\u0427\u0421"),
                    h("td", null, "\u2014"),
                    h("td", null, "\u2713")))),
        h(ErrorLine, { error: error || wallet.error }),
        receipt && h("p", { class: "note", role: "status" }, receipt),
        wallet.data && h("p", null,
            h("a", { href: "/wallet" },
                "\u0412 \u043A\u043E\u0448\u0435\u043B\u044C\u043A\u0435 \u00B7 ",
                coins(wallet.data.balance))),
        !me?.email_verified && h("p", null,
            "\u0414\u043B\u044F \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u044F ",
            h("a", { href: "/settings" }, "\u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u0435 \u043F\u043E\u0447\u0442\u0443"),
            "."),
        insufficient && h("p", null, wallet.data?.debt ? "Погасите долг в кошельке, чтобы оплатить подписку." : "Недостаточно монет для оплаты подписки."),
        h("button", { class: "primary", disabled: busy || insufficient || !me?.email_verified, onClick: buy },
            p.active ? "Продлить" : "Подключить",
            " \u0437\u0430 ",
            coins(p.price),
            " \u043D\u0430 ",
            p.days,
            " \u0434\u043D\u0435\u0439")));
}
