import { Fragment, h } from "../vendor/preact/index.js";
import { useRef, useState } from "../vendor/preact/hooks.js";
import { del, get, post } from "./api.js";
import { coins } from "./coins.js";
import { query } from "./router.js";
import { useMe } from "./session.js";
import { Empty, ErrorLine, Loading, useLoad } from "./ui.js";
function PublishProduct({ reload }) {
    const [subscription, setSubscription] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [sent, setSent] = useState(false);
    async function publish(form) {
        const f = new FormData(form);
        const price = Number(f.get("price"));
        if (busy || !confirm(`Опубликовать «${f.get("title")}» за ${coins(price)}? После публикации можно остановить продажи. Цена и исходный текст останутся прежними.`))
            return;
        setBusy(true);
        setSent(false);
        setError(null);
        try {
            await post("/creator-products", {
                kind: f.get("kind"), title: f.get("title"), description: f.get("description"), body: f.get("body"), price,
            });
            form.reset();
            setSubscription(false);
            setSent(true);
            reload();
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("details", { class: "sn-panel" },
        h("summary", null, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u0442\u043E\u0432\u0430\u0440 \u0438\u043B\u0438 \u043F\u043B\u0430\u0442\u043D\u0443\u044E \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0443"),
        h("p", null, "\u0423\u043A\u0430\u0436\u0438\u0442\u0435, \u0447\u0442\u043E \u043F\u043E\u043B\u0443\u0447\u0438\u0442 \u043F\u043E\u043A\u0443\u043F\u0430\u0442\u0435\u043B\u044C. \u0414\u043E\u0431\u0430\u0432\u043B\u044F\u0439\u0442\u0435 \u0442\u043E\u043B\u044C\u043A\u043E \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u044B, \u043D\u0430 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u044E \u043A\u043E\u0442\u043E\u0440\u044B\u0445 \u0443 \u0432\u0430\u0441 \u0435\u0441\u0442\u044C \u043F\u0440\u0430\u0432\u0430."),
        h("form", { onSubmit: e => { e.preventDefault(); void publish(e.currentTarget); } },
            h("label", null,
                "\u0424\u043E\u0440\u043C\u0430\u0442",
                h("select", { value: subscription ? "subscription" : "digital", name: "kind", onChange: e => setSubscription(e.currentTarget.value === "subscription") },
                    h("option", { value: "digital" }, "\u0422\u0435\u043A\u0441\u0442\u043E\u0432\u044B\u0439 \u0444\u0430\u0439\u043B (.txt) \u00B7 \u0440\u0430\u0437\u043E\u0432\u0430\u044F \u043F\u043E\u043A\u0443\u043F\u043A\u0430"),
                    h("option", { value: "subscription" }, "\u041C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u044B \u0430\u0432\u0442\u043E\u0440\u0430 \u00B7 \u0434\u043E\u0441\u0442\u0443\u043F \u043D\u0430 30 \u0434\u043D\u0435\u0439"))),
            h("label", null,
                "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435",
                h("input", { name: "title", required: true, maxLength: 120, placeholder: subscription ? "Дневник путешественника" : "Чек-лист для похода" })),
            h("label", null,
                "\u041E\u043F\u0438\u0441\u0430\u043D\u0438\u0435 \u0432 \u043C\u0430\u0433\u0430\u0437\u0438\u043D\u0435",
                h("textarea", { name: "description", required: true, rows: 2, maxLength: 600 })),
            h("label", null,
                "\u0426\u0435\u043D\u0430 \u0432 \u043C\u043E\u043D\u0435\u0442\u0430\u0445",
                subscription && " за 30 дней",
                h("input", { type: "number", name: "price", required: true, min: 1, max: 100000 })),
            h("label", null,
                subscription ? "Первая запись для подписчиков" : "Текст файла для покупателя",
                h("textarea", { name: "body", required: true, rows: 6, maxLength: 16000 })),
            h("small", null,
                "\u0422\u0435\u043A\u0441\u0442 \u0443\u0432\u0438\u0434\u044F\u0442 \u0442\u043E\u043B\u044C\u043A\u043E \u043F\u043E\u043A\u0443\u043F\u0430\u0442\u0435\u043B\u0438 \u0438 \u0432\u044B. ",
                subscription && "После публикации можно добавлять новые записи. Автопродления нет."),
            h("button", { class: "primary", disabled: busy }, busy ? "Публикуем…" : "Опубликовать")),
        h(ErrorLine, { error: error }),
        sent && h("p", { class: "note", role: "status" }, "\u041E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u043D\u043E. \u0412\u0438\u0434\u0438\u043C\u043E\u0441\u0442\u044C \u0437\u0430\u0432\u0438\u0441\u0438\u0442 \u043E\u0442 \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043A \u043F\u0440\u043E\u0444\u0438\u043B\u044F \u0438 \u043F\u043E\u0438\u0441\u043A\u0430."));
}
function saveText(product) {
    if (!product.body)
        return;
    const url = URL.createObjectURL(new Blob([product.body], { type: "text/plain;charset=utf-8" }));
    const file = document.createElement("a");
    file.href = url;
    file.download = `socialnet-${product.id}.txt`;
    file.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function ProductCard({ item, reload, wallet }) {
    const me = useMe();
    const [key] = useState(() => crypto.randomUUID());
    const lock = useRef(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [status, setStatus] = useState("");
    const own = item.author_id === me?.id;
    const sub = item.kind === "subscription";
    const insufficient = wallet && (wallet.balance < item.price || wallet.debt > 0);
    const path = "/creator-products/" + item.id;
    const remaining = 64000 - [...(item.body ?? "")].length - 2;
    async function change(question, perform) {
        if (lock.current || !confirm(question))
            return;
        lock.current = true;
        setBusy(true);
        setStatus("");
        setError(null);
        try {
            setStatus(await perform());
            reload();
        }
        catch (e) {
            setError(e);
        }
        finally {
            lock.current = false;
            setBusy(false);
        }
    }
    function buy() {
        const terms = sub ? "30 дней доступа без автопродления" : "текстовый файл (.txt)";
        void change(`Перевести ${coins(item.price)} автору @${item.username} за «${item.title}»? Вы получите ${terms}.`, async () => {
            const receipt = await post(path + "/buy", { price: item.price, idempotency_key: key });
            return (receipt.replayed ? "Покупка уже учтена." : "Оплачено.") + " Баланс — " + coins(receipt.balance) + ".";
        });
    }
    return h("section", { class: "creator-item" },
        h("header", null,
            h("span", { class: "creator-kind" }, sub ? "Подписка · 30 дней" : "Текстовый файл · TXT"),
            h("a", { href: "/u/" + item.username },
                "@",
                item.username)),
        h("h2", null, item.title),
        h("p", null, item.description),
        item.archived && h("p", { class: "muted" }, "\u041F\u0440\u043E\u0434\u0430\u0436\u0438 \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u044B"),
        item.expires_at && h("p", { class: "note" },
            item.body ? "Доступ до " : "Срок доступа истёк ",
            new Date(item.expires_at).toLocaleString("ru")),
        item.body && h("details", { class: "creator-reader" },
            h("summary", null, sub ? "Читать записи" : "Открыть материал"),
            h("p", null, item.body),
            !sub && h("button", { type: "button", class: "ghost", onClick: () => saveText(item) }, "\u0421\u043A\u0430\u0447\u0430\u0442\u044C .txt")),
        !own && !item.body && !item.archived && h(Fragment, null,
            h("button", { class: "primary", disabled: busy || !me?.email_verified || insufficient, onClick: buy },
                sub ? "Подписаться на 30 дней" : "Купить",
                " \u00B7 ",
                coins(item.price)),
            !me?.email_verified ? h("p", null,
                "\u0414\u043B\u044F \u043F\u043E\u043A\u0443\u043F\u043A\u0438 ",
                h("a", { href: "/settings" }, "\u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u0435 \u043F\u043E\u0447\u0442\u0443"),
                ".") :
                insufficient && h("p", { class: "muted" },
                    wallet.debt ? "Погасите долг в кошельке." : "Недостаточно монет.",
                    " ",
                    h("a", { href: "/wallet" }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043A\u043E\u0448\u0435\u043B\u0451\u043A"))),
        own && h(Fragment, null,
            h("p", { class: "muted" },
                coins(item.price),
                " \u00B7 \u041F\u0440\u043E\u0434\u0430\u0436 \u0437\u0430 \u0432\u0441\u0451 \u0432\u0440\u0435\u043C\u044F \u2014 ",
                item.sales),
            sub && (remaining > 0 ? h("details", null,
                h("summary", null, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0437\u0430\u043F\u0438\u0441\u044C \u0434\u043B\u044F \u043F\u043E\u0434\u043F\u0438\u0441\u0447\u0438\u043A\u043E\u0432"),
                h("form", { onSubmit: e => {
                        e.preventDefault();
                        const form = e.currentTarget;
                        const body = String(new FormData(form).get("body"));
                        void change("Добавить запись в начало подборки? Её увидят действующие и новые подписчики.", async () => {
                            await post(path + "/notes", { body });
                            form.reset();
                            return "Запись добавлена.";
                        });
                    } },
                    h("label", null,
                        "\u0422\u0435\u043A\u0441\u0442 \u0437\u0430\u043F\u0438\u0441\u0438",
                        h("textarea", { required: true, rows: 4, name: "body", maxLength: Math.min(remaining, 16000) })),
                    h("small", null,
                        "\u041E\u0441\u0442\u0430\u043B\u043E\u0441\u044C \u043C\u0435\u0441\u0442\u0430 \u0432 \u043F\u043E\u0434\u0431\u043E\u0440\u043A\u0435 \u2014 ",
                        remaining.toLocaleString("ru"),
                        " \u0441\u0438\u043C\u0432."),
                    h("button", { class: "primary", disabled: busy }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C"))) : h("p", null, "\u041F\u043E\u0434\u0431\u043E\u0440\u043A\u0430 \u0434\u043E\u0441\u0442\u0438\u0433\u043B\u0430 \u043B\u0438\u043C\u0438\u0442\u0430 \u0432 64 000 \u0441\u0438\u043C\u0432\u043E\u043B\u043E\u0432.")),
            !item.archived && h("button", { class: "ghost", disabled: busy, onClick: () => change("Остановить продажи? Купленные материалы останутся в библиотеке покупателей.", async () => {
                    await del(path);
                    return "Продажи остановлены.";
                }) }, "\u041E\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u044C \u043F\u0440\u043E\u0434\u0430\u0436\u0438")),
        status && h("p", { role: "status" }, status),
        h(ErrorLine, { error: error }));
}
function Catalog({ filters, own, library, base, before }) {
    const me = useMe();
    const products = useLoad(() => get(`/creator-products?limit=10${filters}${before ? "&before=" + before : ""}`), []);
    const wallet = useLoad(() => get("/wallet?limit=1"), []);
    const reload = () => { products.reload(); wallet.reload(); };
    const data = products.data;
    return h(Fragment, null,
        wallet.data && h("p", null,
            h("a", { href: "/wallet" },
                "\u0412 \u043A\u043E\u0448\u0435\u043B\u044C\u043A\u0435 \u00B7 ",
                coins(wallet.data.balance)),
            wallet.data.debt > 0 && " · Для покупок погасите долг"),
        own && !before && (me?.email_verified ? h(PublishProduct, { reload: reload }) : h("p", null,
            "\u0414\u043B\u044F \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438 ",
            h("a", { href: "/settings" }, "\u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u0435 \u043F\u043E\u0447\u0442\u0443"),
            ".")),
        h(ErrorLine, { error: products.error || wallet.error }),
        !data && !products.error && h(Loading, null),
        !data?.items.length && data && h(Empty, null, before ? "Больше материалов нет." : library ? "Здесь появятся купленные материалы и подписки на авторов." : own ? "Создайте первую публикацию для магазина." : "Пока нет материалов в продаже."),
        data?.items.map(item => h(ProductCard, { key: item.id, item: item, reload: reload, wallet: wallet.data })),
        h("nav", { class: "row", "aria-label": "\u0421\u0442\u0440\u0430\u043D\u0438\u0446\u044B \u043C\u0430\u0433\u0430\u0437\u0438\u043D\u0430" },
            !!before && h("a", { href: base }, "\u0412 \u043D\u0430\u0447\u0430\u043B\u043E"),
            data?.next_cursor && h("a", { href: base + (filters ? "&" : "?") + "before=" + data.next_cursor }, "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0430\u044F \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0430 \u2192")));
}
export function DigitalShop() {
    const me = useMe();
    const library = query("library") === "1";
    const author = library ? 0 : Number(query("author")) || 0;
    const own = author === me?.id;
    const before = Number(query("before")) || 0;
    const filters = library ? "&library=1" : author ? "&author=" + author : "";
    const base = "/digital" + (filters ? "?" + filters.slice(1) : "");
    return h("div", { class: "sn-studio creator-shop" },
        h("section", null,
            h("h1", null, "\u041C\u0430\u0433\u0430\u0437\u0438\u043D \u0446\u0438\u0444\u0440\u043E\u0432\u044B\u0445 \u0442\u043E\u0432\u0430\u0440\u043E\u0432"),
            h("p", null, "\u0421\u043A\u0430\u0447\u0438\u0432\u0430\u0439\u0442\u0435 \u0442\u0435\u043A\u0441\u0442\u043E\u0432\u044B\u0435 \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u044B \u0438\u043B\u0438 \u0447\u0438\u0442\u0430\u0439\u0442\u0435 \u0437\u0430\u043F\u0438\u0441\u0438 \u0430\u0432\u0442\u043E\u0440\u043E\u0432 \u043F\u043E \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0435 \u043D\u0430 30 \u0434\u043D\u0435\u0439. \u041C\u043E\u043D\u0435\u0442\u044B \u043F\u043E\u043B\u0443\u0447\u0430\u0435\u0442 \u0430\u0432\u0442\u043E\u0440. \u0410\u0432\u0442\u043E\u043F\u0440\u043E\u0434\u043B\u0435\u043D\u0438\u044F \u043D\u0435\u0442."),
            h("nav", { "aria-label": "\u041C\u0430\u0433\u0430\u0437\u0438\u043D" },
                h("a", { href: "/digital", "aria-current": !library && !author ? "page" : undefined }, "\u0412\u0438\u0442\u0440\u0438\u043D\u0430"),
                h("a", { href: "/digital?library=1", "aria-current": library ? "page" : undefined }, "\u041C\u043E\u0438 \u043F\u043E\u043A\u0443\u043F\u043A\u0438 \u0438 \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0438"),
                me && h("a", { href: "/digital?author=" + me.id, "aria-current": own ? "page" : undefined }, "\u041C\u043E\u0438 \u0442\u043E\u0432\u0430\u0440\u044B"),
                !!author && !own && h("a", { href: base, "aria-current": "page" }, "\u0423 \u0430\u0432\u0442\u043E\u0440\u0430"))),
        h(Catalog, { key: base + ":" + before, filters: filters, own: own, library: library, base: base, before: before }));
}
