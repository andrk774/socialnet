// Public, offline examples. Nothing here depends on an account, SMTP or the outbox.
import { h, render } from "../vendor/preact/index.js";
import { useState, useEffect } from "../vendor/preact/hooks.js";
const samples = [
    { id: "week", name: "Подборка недели", subject: "Где увидеть звёзды и встретить рассвет", category: "Подборка недели", title: "Два маршрута на выходные",
        intro: "В ваших сообществах обсуждают, куда выбраться за город. Вот две записи, которые читатели чаще всего сохраняли на этой неделе.",
        cards: [["НН", "Ночное небо", "Как найти Орион вдали от фонарей. Карта на декабрь и три точки для наблюдений.", "86 отметок «Нравится» · 12 комментариев"],
            ["ПР", "Пешком по региону", "Встречаем рассвет на Чёрной скале. Фотографии тропы и маршрут до смотровой площадки.", "52 отметки «Нравится» · 9 комментариев"]],
        action: "Открыть подборку", reason: "Вы подписались на еженедельную подборку сообществ.", optional: true },
    { id: "people", name: "Рекомендации людей", subject: "Вам могут быть интересны Анна и Михаил", category: "Знакомства по интересам", title: "С кем пойти в поход?",
        intro: "Вы состоите в клубе «Пешком по региону». Эти участники тоже ходят по Южному Уралу.",
        cards: [["АК", "Анна Крылова", "Снимает пейзажи и собирает маршруты для начинающих.", "3 общих друга"],
            ["МЗ", "Михаил Зорин", "Организует однодневные походы по выходным.", "2 общих сообщества"]],
        action: "Посмотреть профили", reason: "Вы включили рекомендации людей по общим интересам.", optional: true },
    { id: "likes", name: "Реакции на запись", subject: "Анне и ещё 7 людям понравилась ваша запись", category: "Реакции", title: "Ваша запись собрала 8 отметок «Нравится»",
        intro: "Анна Крылова, Михаил Зорин и ещё 6 человек оценили вашу публикацию.",
        cards: [["8", "Утро на озере", "Успели к самому рассвету. Делюсь фотографиями и тропой, по которой мы дошли до берега.", "8 реакций · 2 комментария"]],
        action: "Посмотреть запись", reason: "Вы включили письма о реакциях на ваши публикации.", optional: true },
    { id: "account", name: "Смена имени", subject: "В SocialNet изменилось ваше имя пользователя", category: "Учётная запись", title: "Имя пользователя изменено",
        intro: "Теперь ваш профиль открывается под именем @lena.trail. Используйте новое имя при следующем входе по логину.",
        cards: [["Л", "@lena.trail", "Прежнее имя — @lena.photo.", "14 декабря 2026, 18:45 МСК"]],
        action: "Проверить активные сеансы", second: "Связаться с поддержкой",
        reason: "Это служебное уведомление об изменении аккаунта. Если вы не меняли имя, откройте SocialNet самостоятельно, проверьте активные сеансы и смените пароль.", optional: false },
    { id: "receipt", name: "Чек за покупку", subject: "Электронный чек по заказу № 1042", category: "Покупка", title: "Ваш чек готов",
        intro: "Магазин «Север» подтвердил оплату заказа. Чек можно открыть в истории покупок.",
        cards: [["01", "Термокружка, 350 мл", "1 шт. · Заказ № 1042", "Оплачено 890 ₽"]],
        action: "Открыть чек", second: "Перейти к заказу", reason: "Уведомление о покупке. Данные вымышлены. Образец письма не является кассовым чеком.", optional: false },
    { id: "bonus", name: "Начисление бонусов", subject: "На ваш счёт зачислено 45 бонусов", category: "Программа лояльности", title: "У вас теперь 120 бонусов",
        intro: "За заказ № 1042 магазин «Север» начислил ещё 45 бонусов. Они уже на счёте.",
        cards: [["+45", "Бонусы за покупку", "При следующем заказе выберите «Списать бонусы».", "Доступны до 14 марта 2027 года"]],
        action: "Проверить баланс", reason: "Вы подписаны на новости программы лояльности.", optional: true },
    { id: "event", name: "Приглашение", subject: "20 декабря учимся снимать зимний пейзаж", category: "Встречи клуба", title: "Фотопрогулка у озера",
        intro: "Приглашаем вас на утреннюю прогулку с фотографом Анной Крыловой. Подойдёт даже камера телефона.",
        cards: [["20", "Воскресенье, 20 декабря", "Встречаемся у входа в парк в 09:30 по местному времени.", "Участие бесплатное · 90 минут"],
            ["АБ", "Что будем снимать", "Поймаем мягкий свет на снегу и отражения деревьев во льду. В конце обсудим по одному кадру каждого участника."]],
        action: "Посмотреть программу", second: "Написать организатору", reason: "Вы подписаны на приглашения клуба «Пешком по региону».", optional: true },
    { id: "update", name: "Обновление Android", subject: "Обновление SocialNet для Android", category: "Новая версия", title: "Что изменилось в плеере",
        intro: "Теперь можно остановить музыку в конце трека. Для долгих поездок в таймере появились ещё два варианта.",
        cards: [["45", "Таймер на 45 и 90 минут", "Откройте настройки плеера и выберите удобное время."],
            ["✓", "Больше места для музыки", "Плеер убирает остатки прерванных загрузок. Треки, скачанные вручную, сохраняются."]],
        action: "Как проверить обновление", reason: "Вы подписаны на новости о версиях SocialNet. Проверяйте доступность обновления в самом приложении.", optional: true }
];
const optionalLinks = ["Настройки писем", "Отписаться"];
function plainContent(s) {
    return ["SocialNet · Образец письма", s.category, s.title, s.intro,
        ...s.cards.map(([, head, body, stat]) => [head, body, stat].filter(Boolean).join("\n")),
        s.action, s.second, s.reason, ...(s.optional ? optionalLinks : []), "Демонстрация. Действия отключены."].filter(Boolean).join("\n\n");
}
function Letter({ s }) {
    return h("article", { class: "letter", lang: "ru", "aria-label": "\u041F\u0438\u0441\u044C\u043C\u043E SocialNet" },
        h("table", { role: "presentation", class: "inner", width: "100%" },
            h("tbody", null,
                h("tr", null,
                    h("td", { class: "padded" },
                        h("p", { class: "word" },
                            h("span", { class: "sign" }, "S"),
                            "SocialNet"),
                        h("p", { class: "tagline" }, s.category),
                        h("h3", { class: "headline" }, s.title),
                        h("p", { class: "intro" }, s.intro),
                        s.cards.map(([icon, title, description, metric], i) => h("div", { key: title, class: "tile " + (i ? "violet" : s.id === "bonus" || s.id === "receipt" ? "green" : "") },
                            h("table", { role: "presentation", class: "inner", width: "100%" },
                                h("tbody", null,
                                    h("tr", null,
                                        h("td", { class: "initials", width: "48", "aria-hidden": "true" },
                                            h("b", null, icon)),
                                        h("td", { class: "details" },
                                            h("h4", { class: "cardtitle" }, title),
                                            h("p", { class: "description" }, description),
                                            metric && h("p", { class: "metric" }, metric))))))),
                        h("a", { class: "action", href: "#demo" }, s.action),
                        s.second && h("a", { class: "second", href: "#demo" }, s.second),
                        h("div", { class: "footer" },
                            s.reason,
                            s.optional && h("div", null, optionalLinks.map(t => h("a", { key: t, class: "footlink", href: "#demo" }, t)))))))));
}
// Preserve presentation in clients that discard stylesheets. Export inert samples only.
function letterHTML() {
    const source = document.querySelector(".letter");
    const copy = source.cloneNode(true);
    const sheet = document.querySelector("#letter-css").sheet;
    for (const rule of Array.from(sheet.cssRules)) {
        if (!(rule instanceof CSSStyleRule))
            continue;
        const nodes = Array.from(copy.querySelectorAll(rule.selectorText));
        if (copy.matches(rule.selectorText))
            nodes.push(copy);
        for (const node of nodes)
            node.style.cssText += ";" + rule.style.cssText;
    }
    for (const link of copy.querySelectorAll("a"))
        link.removeAttribute("href");
    return '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><div style="max-width:600px;margin:auto"><p style="font:14px Arial;color:#526882;padding:12px">Образец SocialNet. Действия отключены.</p>' + copy.outerHTML + "</div></body></html>";
}
function encode(text) {
    return btoa(String.fromCharCode(...new TextEncoder().encode(text)));
}
function download(s) {
    const boundary = "socialnet-sample-" + s.id;
    const part = (kind, text) => ["--" + boundary, "Content-Type: text/" + kind + "; charset=UTF-8",
        "Content-Transfer-Encoding: base64", "", encode(text.replace(/\r?\n/g, "\r\n")).match(/.{1,76}/g).join("\r\n")];
    const title = Array.from("[Пример] " + s.subject);
    const subject = [];
    while (title.length)
        subject.push("=?UTF-8?B?" + encode(title.splice(0, 18).join("")) + "?=");
    const file = ["From: SocialNet <preview@socialnet.example>", "To: demo@example.org", "Date: " + new Date().toUTCString().replace("GMT", "+0000"),
        "Subject: " + subject.join("\r\n "), "MIME-Version: 1.0", 'Content-Type: multipart/alternative; boundary="' + boundary + '"', "",
        ...part("plain", plainContent(s)), ...part("html", letterHTML()), "--" + boundary + "--", ""].join("\r\n");
    const url = URL.createObjectURL(new Blob([file], { type: "message/rfc822" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "SocialNet-" + s.id + ".eml";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
}
function selected() { return samples.find(s => location.hash === "#" + s.id) ?? samples[0]; }
function Gallery() {
    const [s, set] = useState(selected()), [view, mode] = useState("html"), [hint, notify] = useState("");
    useEffect(() => {
        function change() { set(selected()); notify(""); }
        window.addEventListener("hashchange", change);
        return () => window.removeEventListener("hashchange", change);
    }, []);
    return h("div", null,
        h("header", null,
            h("div", { class: "bar" },
                h("a", { class: "brand", href: "/" },
                    h("b", null, "S"),
                    "SocialNet"),
                h("small", null, "\u041F\u043E\u0447\u0442\u043E\u0432\u044B\u0435 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F"))),
        h("main", { class: "layout" },
            h("aside", null,
                h("h1", null, "\u041F\u0440\u0438\u043C\u0435\u0440\u044B \u043F\u0438\u0441\u0435\u043C"),
                h("p", { class: "hint" }, "\u0412\u043E\u0441\u0435\u043C\u044C \u043E\u0431\u0440\u0430\u0437\u0446\u043E\u0432 \u0441 \u0432\u044B\u043C\u044B\u0448\u043B\u0435\u043D\u043D\u044B\u043C\u0438 \u0434\u0430\u043D\u043D\u044B\u043C\u0438. \u041F\u0438\u0441\u044C\u043C\u0430 \u043D\u0438\u043A\u0443\u0434\u0430 \u043D\u0435 \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u044F\u044E\u0442\u0441\u044F."),
                h("nav", { "aria-label": "\u0422\u0438\u043F \u043F\u0438\u0441\u044C\u043C\u0430" }, samples.map((ex, i) => h("a", { href: "#" + ex.id, key: ex.id, "aria-current": ex === s ? "page" : undefined },
                    h("span", null,
                        "0",
                        i + 1),
                    ex.name))),
                h("select", { "aria-label": "\u0422\u0438\u043F \u043F\u0438\u0441\u044C\u043C\u0430", value: s.id, onChange: e => { location.hash = e.currentTarget.value; } }, samples.map(ex => h("option", { key: ex.id, value: ex.id }, ex.name)))),
            h("section", { class: "stage" },
                h("div", { class: "tools" },
                    h("div", { class: "size" }, [["html", "Письмо"], ["mobile", "Телефон"], ["plain", "Текст"]].map(([v, label]) => h("button", { key: v, class: v + "-toggle", "aria-pressed": view === v, onClick: () => { mode(v); notify(""); } }, label))),
                    h("button", { class: "file", onClick: () => { try {
                            download(s);
                            notify("");
                        }
                        catch {
                            notify("Обновите страницу и повторите скачивание.");
                        } } }, "\u0421\u043A\u0430\u0447\u0430\u0442\u044C .eml")),
                h("div", { class: "pane" + (view === "mobile" ? " narrow" : ""), "aria-live": "polite" },
                    h("div", { class: "kicker" }, "\u0422\u0435\u043C\u0430 \u043F\u0438\u0441\u044C\u043C\u0430"),
                    h("h2", { class: "subject" }, s.subject),
                    hint && h("div", { class: "notice", role: "status" }, hint),
                    h("div", { class: "preview", onClick: e => { const a = e.target.closest("a"); if (a) {
                            e.preventDefault();
                            notify("«" + a.textContent + "» — пример действия. Переходы и изменение подписок отключены.");
                        } } },
                        h("div", { hidden: view === "plain" },
                            h(Letter, { s: s })),
                        view === "plain" && h("pre", { class: "plain" }, plainContent(s)))))));
}
render(h(Gallery, null), document.getElementById("gallery"));
