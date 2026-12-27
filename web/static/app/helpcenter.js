import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get } from "./api.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
import { DemoNotice } from "./legal.js";
import { Icon } from "./shellparts.js";
import { usePath } from "./router.js";
export const questions = [
    { id: "SN-201", category: "Монеты", q: "Как проверить покупку монет или запросить возврат?", a: "В кошельке откройте «Покупки за рубли» и проверьте статус заказа. Для обращения подготовьте номер, дату и сумму заказа. Не передавайте данные карты и коды подтверждения.", href: "/coins", label: "Монеты, платежи и возвраты" },
    { id: "SN-101", category: "Аккаунт", q: "Как найти все мои комментарии?", a: "Выгрузите сохранённые комментарии своего аккаунта в CSV. В файле будут текст, дата и ID записи. Удалённые комментарии не восстанавливаются.", href: "/help/comments", label: "Скачать мои комментарии" },
    { id: "SN-102", category: "Аккаунт", q: "Как настроить приватность профиля?", a: "Откройте настройки приватности. Выберите, кто видит профиль, список друзей и ваш статус онлайн, кто может писать вам и находить через поиск. Нажмите «Сохранить».", href: "/settings?tab=privacy", label: "Приватность" },
    { id: "SN-103", category: "Аккаунт", q: "Как защитить вход в аккаунт?", a: "Откройте настройки безопасности. Для профиля с входом через Mango ID выберите «Настроить защиту в Mango ID»: пароль и второй фактор проверяются там. Для локального аккаунта SocialNet подключите приложение-аутентификатор, подтвердите одноразовый код и сохраните резервные коды. Активные сеансы SocialNet доступны в этом же разделе.", href: "/settings?tab=security", label: "Безопасность" },
    { id: "SN-104", category: "Аккаунт", q: "Как восстановить пароль?", a: "На странице входа выберите восстановление пароля и укажите почту аккаунта. Для получения письма на сервере должна быть настроена почтовая доставка.", href: "/forgot-password", label: "Восстановить пароль" },
    { id: "SN-105", category: "Фото и истории", q: "Как загрузить несколько фотографий?", a: "В разделе «Фото» нажмите «Загрузить фото» и выберите несколько файлов JPEG, PNG или GIF. Размер каждого файла — до 10 МБ. После загрузки снимки появятся в галерее.", href: "/photos", label: "Мои фотографии" },
    { id: "SN-106", category: "Фото и истории", q: "Как выбрать альбомы для вкладки «Фото»?", a: "Нажмите шестерёнку в разделе «Фото», отметьте нужные альбомы и сохраните выбор. Настройка действует в этом браузере и не изменяет доступ к опубликованным снимкам.", href: "/photos", label: "Настроить фотографии" },
    { id: "SN-107", category: "Фото и истории", q: "Что происходит с фотографией в архиве?", a: "Архив скрывает снимок из основной фотогалереи. Фото остаётся в опубликованных записях и сообщениях. В меню «…» откройте архив, выберите снимок и нажмите «Восстановить».", href: "/photos", label: "Открыть галерею" },
    { id: "SN-108", category: "Фото и истории", q: "Сколько времени доступна история?", a: "История доступна 24 часа. Чтобы добавить её, нажмите «Моя история» в ленте, выберите фото, добавьте подпись и опубликуйте. При просмотре можно поставить историю на паузу или перейти к следующей.", href: "/", label: "Перейти в ленту" },
    { id: "SN-109", category: "Музыка и видео", q: "Какие аудиофайлы можно загрузить?", a: "Поддерживаются MP3, OGG, FLAC, WAV и M4A размером до 50 МБ и длительностью от 1 секунды до 20 минут. В разделе «Музыка» нажмите кнопку загрузки, выберите файл и заполните название и исполнителя.", href: "/music", label: "Открыть музыку" },
    { id: "SN-110", category: "Музыка и видео", q: "Почему видео не появляется сразу после загрузки?", a: "После загрузки видео обрабатывается сервером. В видеотеке отображается его состояние. Поддерживаются MP4, MOV, MKV и WEBM до 1 ГБ и 30 минут. При ошибке обработки попробуйте загрузить другой файл.", href: "/videos", label: "Мои видео" },
    { id: "SN-111", category: "Общение", q: "Как заблокировать пользователя?", a: "В настройках откройте «Чёрный список», нажмите «Добавить в чёрный список», найдите пользователя по имени и нажмите «Заблокировать». В этом же разделе можно снять блокировку.", href: "/settings?tab=blocks", label: "Чёрный список" },
    { id: "SN-112", category: "Общение", q: "Как изменить уведомления?", a: "В настройках уведомлений выберите нужные типы событий, Push и почтовую сводку. Сохраните изменения. Колокольчик сверху открывает последние события, а раздел «Уведомления» — полный список.", href: "/settings?tab=notifications", label: "Настроить уведомления" },
    { id: "SN-113", category: "Сообщества", q: "Как создать сообщество?", a: "Откройте «Сообщества», нажмите «Создать сообщество», заполните название и адрес. Выберите открытый доступ или закрытое сообщество со вступлением по заявке.", href: "/communities", label: "Мои сообщества" },
    { id: "SN-114", category: "Сообщества", q: "Где искать сообщества, которыми я управляю?", a: "В разделе «Сообщества» откройте вкладку «Управляемые». Она показывает сообщества, где вы владелец, администратор или редактор.", href: "/communities", label: "Открыть сообщества" },
    { id: "SN-115", category: "Походы", q: "Как найти поход и маршрут?", a: "В разделе «Походы» выберите мероприятие и ознакомьтесь с описанием, маршрутом и условиями участия. Для записи своего маршрута откройте «Записать трек» и разрешите доступ к геолокации.", href: "/hikes", label: "Найти поход" },
    { id: "SN-116", category: "Настройки", q: "Как изменить тему и боковое меню?", a: "В разделе «Аккаунт и внешний вид» выберите тему или откройте настройку пунктов меню. Тема и состав меню сохраняются в этом браузере. Основные разделы остаются доступными.", href: "/settings", label: "Внешний вид" },
    { id: "SN-117", category: "Монеты", q: "Где посмотреть баланс и подписку?", a: "Баланс и операции доступны в кошельке socialnet. Условия, срок действия и возможности подписки «Плюс» находятся в отдельном разделе подписки.", href: "/settings?tab=wallet", label: "Открыть кошелёк" },
];
const helpTopics = {
    "Аккаунт": { icon: "profile", description: "Вход, профиль и защита" },
    "Фото и истории": { icon: "photo", description: "Альбомы и публикации" },
    "Музыка и видео": { icon: "music", description: "Загрузка файлов" },
    "Общение": { icon: "message", description: "Сообщения и уведомления" },
    "Сообщества": { icon: "people", description: "Создание и управление" },
    "Походы": { icon: "route", description: "Маршруты и встречи" },
    "Настройки": { icon: "settings", description: "Внешний вид и меню" },
    "Монеты": { icon: "wallet", description: "Покупки и возвраты" },
};
function HelpArt() {
    return h("svg", { class: "help-art", "aria-hidden": "true", viewBox: "0 0 260 190", fill: "none" },
        h("defs", null,
            h("linearGradient", { id: "help-foam", x2: ".6", y2: ".95" },
                h("stop", { "stop-color": "#fff" }),
                h("stop", { offset: "1", "stop-color": "#bfdeff" })),
            h("linearGradient", { id: "help-panel", x2: ".2", y2: "1" },
                h("stop", { "stop-color": "#83ffed" }),
                h("stop", { offset: "1", "stop-color": "#0dc4d8" }))),
        h("circle", { cx: "123", cy: "94", r: "90", fill: "white", opacity: ".08" }),
        h("ellipse", { cx: "125", cy: "98", rx: "128", ry: "50", transform: "rotate(-22 125 98)", stroke: "#a9daff", opacity: ".6" }),
        h("g", { fill: "#fff" },
            h("path", { d: "M34 33l3 11 11 3-11 3-3 11-3-11-11-3 11-3zm178-13 4 13 13 4-13 4-4 13-4-13-13-4 13-4z" }),
            h("circle", { cx: "48", cy: "159", r: "4" })),
        h("g", { transform: "rotate(-10 122 90)" },
            h("path", { d: "M59 62q0-26 26-26h71q26 0 26 26v43q0 26-26 26h-46l-27 19v-19q-24-2-24-26Z", fill: "#2663c9", transform: "translate(3 7)" }),
            h("path", { d: "M59 62q0-26 26-26h71q26 0 26 26v43q0 26-26 26h-46l-27 19v-19q-24-2-24-26Z", fill: "url(#help-foam)", stroke: "white", "stroke-width": "2" }),
            h("path", { d: "M104 72c1-19 33-20 33-2 0 12-17 11-17 23", stroke: "#3263eb", "stroke-linecap": "round", "stroke-width": "10" }),
            h("circle", { cx: "120", cy: "110", r: "6", fill: "#3263eb" })),
        h("g", { transform: "rotate(10 189 132)" },
            h("path", { d: "M153 115q0-17 17-17h42q17 0 17 17v23q0 17-17 17h-3v12l-19-12h-20q-17 0-17-17z", fill: "url(#help-panel)", stroke: "#cefff8", "stroke-width": "2" }),
            h("path", { d: "M174 127h.01m17 0h.01m17 0h.01", stroke: "#164c93", "stroke-width": "9", "stroke-linecap": "round" })));
}
const quickHelp = [
    ["Восстановить доступ", "Как восстановить пароль?"],
    ["Уведомления", "Как изменить уведомления?"],
    ["Загрузка видео", "Почему видео не появляется сразу после загрузки?"]
];
const normalizeHelp = (s) => s.toLocaleLowerCase("ru").replace(/ё/g, "е").trim();
export function HelpPage() {
    const [q, setQ] = useState("");
    const [category, setCategory] = useState("Все");
    const [mode, setMode] = useState("topics");
    const input = useRef(null);
    const heading = useRef(null);
    const categories = Object.keys(helpTopics);
    const search = normalizeHelp(q);
    const words = search.split(/\s+/);
    const found = questions.filter(x => {
        const text = normalizeHelp(`${x.q} ${x.a} ${x.category}`);
        return (category === "Все" || x.category === category) && words.every(word => text.includes(word));
    });
    const showAnswers = () => requestAnimationFrame(() => {
        heading.current?.focus({ preventScroll: true });
        heading.current?.scrollIntoView({ block: "start" });
    });
    const reset = () => { setQ(""); setCategory("Все"); input.current?.focus(); };
    const groups = mode === "list" ? ["Все вопросы"] : categories.filter(c => found.some(x => x.category === c));
    const article = questions.find(x => x.id === new URLSearchParams(location.search).get("article"));
    if (article)
        return h("section", { class: "library-panel help-center" },
            h("a", { href: "/help" }, "\u2190 \u0421\u043F\u0440\u0430\u0432\u043A\u0430"),
            h("p", null,
                article.id,
                " \u00B7 ",
                article.category),
            h("h1", null, article.q),
            h("p", null, article.a),
            h("p", null,
                h("a", { href: article.href },
                    article.label,
                    " \u2192")),
            h("p", null,
                h("a", { href: `/support?article=${article.id}` }, "\u0417\u0430\u0434\u0430\u0442\u044C \u0432\u043E\u043F\u0440\u043E\u0441 \u043F\u043E \u0441\u0442\u0430\u0442\u044C\u0435")),
            h("a", { href: `/forms?article=${article.id}` }, "\u0417\u0430\u044F\u0432\u043A\u0430 \u0441 \u0444\u0430\u0439\u043B\u0430\u043C\u0438 \u0447\u0435\u0440\u0435\u0437 CloudBox"));
    return h("section", { class: "help-center help-redesign sn-guide" },
        h("header", { class: "help-hero sg-banner" },
            h("div", { class: "help-intro" },
                h("h1", null, "\u0427\u0435\u043C \u0432\u0430\u043C \u043F\u043E\u043C\u043E\u0447\u044C?"),
                h("form", { role: "search", class: "help-search-box", onSubmit: e => { e.preventDefault(); showAnswers(); } },
                    h(Icon, { name: "search" }),
                    h("input", { ref: input, type: "search", "aria-label": "\u041F\u043E\u0438\u0441\u043A \u043F\u043E \u0441\u043F\u0440\u0430\u0432\u043A\u0435", placeholder: "\u041F\u043E\u0438\u0441\u043A \u043F\u043E \u0441\u043F\u0440\u0430\u0432\u043A\u0435", value: q, onInput: e => { setQ(e.currentTarget.value); setCategory("Все"); } }),
                    q && h("button", { type: "button", class: "help-search-clear", "aria-label": "\u041E\u0447\u0438\u0441\u0442\u0438\u0442\u044C \u043F\u043E\u0438\u0441\u043A", onClick: reset },
                        h(Icon, { name: "close" }))),
                h("div", { class: "help-shortcuts", role: "group", "aria-label": "\u0411\u044B\u0441\u0442\u0440\u044B\u0435 \u043E\u0442\u0432\u0435\u0442\u044B" }, quickHelp.map(([label, query]) => h("button", { key: label, onClick: () => { setCategory("Все"); setQ(query); showAnswers(); } }, label)))),
            h(HelpArt, null)),
        !search && h("section", { class: "help-topic-section", "aria-label": "\u0422\u0435\u043C\u044B \u0441\u043F\u0440\u0430\u0432\u043A\u0438" },
            h("div", { class: "help-section-title" },
                h("h2", null, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0442\u0435\u043C\u0443"),
                h("a", { href: "/support" },
                    h(Icon, { name: "message" }),
                    "\u041C\u043E\u0438 \u043E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u044F")),
            h("div", { class: "help-topic-grid" }, categories.map(c => h("button", { key: c, class: "help-topic-card", "aria-pressed": category === c, onClick: () => { setCategory(category === c ? "Все" : c); showAnswers(); } },
                h("span", { class: "sg-symbol" },
                    h(Icon, { name: helpTopics[c].icon })),
                h("span", { class: "help-topic-copy" },
                    h("strong", null, c),
                    h("small", null, helpTopics[c].description)),
                h(NextIcon, null))))),
        h("div", { class: "help-content-grid" },
            h("div", { class: "help-answer-panel sg-panel" },
                h("div", { class: "help-answer-heading" },
                    h("h2", { ref: heading, tabIndex: -1 }, search ? "Результаты поиска" : category === "Все" ? "Вопросы и ответы" : category),
                    found.length > 0 && category === "Все" && h("div", { class: "help-view-toggle", role: "group", "aria-label": "\u0412\u0438\u0434 \u0441\u043F\u0440\u0430\u0432\u043A\u0438" },
                        h("button", { "aria-pressed": mode === "topics", onClick: () => setMode("topics") }, "\u041F\u043E \u0442\u0435\u043C\u0430\u043C"),
                        h("button", { "aria-pressed": mode === "list", onClick: () => setMode("list") }, "\u0421\u043F\u0438\u0441\u043A\u043E\u043C"))),
                h("div", { class: "help-result-count", role: "status", "aria-live": "polite" },
                    "\u041D\u0430\u0439\u0434\u0435\u043D\u043E \u0432\u043E\u043F\u0440\u043E\u0441\u043E\u0432 \u2014 ",
                    found.length,
                    (category !== "Все" || q) && h("button", { onClick: reset }, "\u0421\u0431\u0440\u043E\u0441\u0438\u0442\u044C \u0444\u0438\u043B\u044C\u0442\u0440\u044B")),
                found.length === 0 ? h("div", { class: "help-no-results" },
                    h(Icon, { name: "search" }),
                    h("h3", null, "\u041F\u043E\u043A\u0430 \u043D\u0438\u0447\u0435\u0433\u043E \u043D\u0435 \u043D\u0430\u0448\u043B\u043E\u0441\u044C"),
                    h("p", null, "\u0421\u043E\u043A\u0440\u0430\u0442\u0438\u0442\u0435 \u0437\u0430\u043F\u0440\u043E\u0441 \u0438\u043B\u0438 \u043F\u043E\u043F\u0440\u043E\u0431\u0443\u0439\u0442\u0435 \u0434\u0440\u0443\u0433\u0438\u0435 \u0441\u043B\u043E\u0432\u0430."),
                    h("button", { class: "help-primary-link", onClick: reset }, "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0432\u0441\u0435 \u0432\u043E\u043F\u0440\u043E\u0441\u044B")) : groups.map(c => h("section", { class: "help-answer-group", key: c },
                    mode === "topics" && category === "Все" && h("h3", null, c),
                    found.filter(x => mode === "list" || x.category === c).map(x => h("details", { class: "help-question", key: x.q },
                        h("summary", null,
                            h("span", null, x.q),
                            h(NextIcon, null)),
                        h("div", { class: "help-answer-body" },
                            h("p", null, x.a),
                            h("p", null,
                                h("a", { href: `/help?article=${x.id}` },
                                    "\u0421\u0442\u0430\u0442\u044C\u044F ",
                                    x.id,
                                    " \u00B7 \u043F\u043E\u043C\u043E\u0449\u044C")),
                            h("a", { href: x.href },
                                x.label,
                                h(NextIcon, null)))))))),
            h("aside", { class: "help-side" },
                h("section", { class: "help-contact-card sg-panel" },
                    h("span", { class: "sg-symbol" },
                        h(Icon, { name: "message" })),
                    h("h2", null, "\u041D\u0443\u0436\u043D\u0430 \u043F\u043E\u043C\u043E\u0449\u044C?"),
                    h("p", null, "\u041E\u043F\u0438\u0448\u0438\u0442\u0435, \u0447\u0442\u043E \u043F\u0440\u043E\u0438\u0437\u043E\u0448\u043B\u043E. \u041E\u0442\u0432\u0435\u0442 \u043F\u043E\u044F\u0432\u0438\u0442\u0441\u044F \u0432 \u0440\u0430\u0437\u0434\u0435\u043B\u0435 \u00AB\u041C\u043E\u0438 \u043E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u044F\u00BB."),
                    h("a", { class: "help-primary-link", href: "/support" }, "\u041E\u0431\u0440\u0430\u0442\u0438\u0442\u044C\u0441\u044F \u0432 \u043F\u043E\u0434\u0434\u0435\u0440\u0436\u043A\u0443"),
                    h("p", null,
                        h("a", { href: "/reports/mine" }, "\u041C\u043E\u0438 \u0436\u0430\u043B\u043E\u0431\u044B \u0438 \u043E\u0431\u0436\u0430\u043B\u043E\u0432\u0430\u043D\u0438\u044F"))),
                h("nav", { class: "help-useful-links sg-panel", "aria-label": "\u041F\u043E\u043B\u0435\u0437\u043D\u044B\u0435 \u0441\u0441\u044B\u043B\u043A\u0438" },
                    h("a", { href: "/coins" },
                        "\u041C\u043E\u043D\u0435\u0442\u044B \u0438 \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u044B",
                        h(NextIcon, null)),
                    h("a", { href: "/safety" },
                        "\u0426\u0435\u043D\u0442\u0440 \u0431\u0435\u0437\u043E\u043F\u0430\u0441\u043D\u043E\u0441\u0442\u0438",
                        h(NextIcon, null)),
                    h("a", { href: "/legal-info" },
                        "\u041F\u0440\u0430\u0432\u0438\u043B\u0430 \u0438 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u044B",
                        h(NextIcon, null)),
                    h("a", { href: "/about" },
                        "\u041E SocialNet",
                        h(NextIcon, null))))));
}
function GuideHero({ title, description, safety = false, topic }) {
    return h("div", { class: "sg-banner" + (safety ? " sg-protect" : "") },
        h("div", null,
            h("h1", null, title),
            h("p", null, description)),
        h("svg", { class: "sg-art", viewBox: "0 0 270 188", "aria-hidden": "true", fill: "none" },
            h("defs", null,
                h("linearGradient", { id: "sn-page", x1: "0", x2: "0.72", y1: "0", y2: "1" },
                    h("stop", { "stop-color": "white" }),
                    h("stop", { offset: "1", "stop-color": "#c4daff" })),
                h("linearGradient", { id: "sn-badge", x1: ".2", x2: ".8", y1: "0", y2: "1" },
                    h("stop", { "stop-color": "#8fffe4" }),
                    h("stop", { offset: "1", "stop-color": "#00b6c8" }))),
            h("circle", { cx: "143", cy: "99", r: "83", fill: "#fff", opacity: ".1" }),
            h("ellipse", { cx: "137", cy: "99", rx: "128", ry: "49", stroke: "white", opacity: ".45", transform: "rotate(-21 137 99)" }),
            h("g", { fill: "#fff" },
                h("path", { d: "M40 42l3 10 10 3-10 3-3 10-3-10-10-3 10-3zm172 78 3 9 9 3-9 3-3 9-3-9-9-3 9-3z" }),
                h("circle", { cx: "202", cy: "28", r: "4" }),
                h("circle", { cx: "75", cy: "156", r: "3" })),
            topic ? h("g", null,
                h("g", { transform: "rotate(-12 105 83)" },
                    h("rect", { x: "58", y: "28", width: "110", height: "99", rx: "22", fill: "url(#sn-page)" }),
                    h("rect", { x: "68", y: "38", width: "90", height: "79", rx: "14", fill: "#729cff" }),
                    h("circle", { cx: "126", cy: "61", r: "12", fill: "#ffe085" }),
                    h("path", { d: "M68 100 97 68l24 26 13-13 24 22v1q0 13-13 13H81q-13 0-13-13z", fill: "#c4e6ff" })),
                h("g", { transform: "rotate(10 162 118)" },
                    h("path", { d: "M120 80h76a18 18 0 0 1 18 18v30a18 18 0 0 1-18 18h-8l-18 17v-17h-50a18 18 0 0 1-18-18V98a18 18 0 0 1 18-18z", fill: "url(#sn-badge)", stroke: "#fff", "stroke-width": "3" }),
                    topic === "authors" ? h("path", { d: "m149 96 28 17-28 17Z", fill: "white" }) : h("path", { d: "M133 114h.01m24 0h.01m24 0h.01", stroke: "#fff", "stroke-width": "11", "stroke-linecap": "round" }))) : safety ?
                h("g", { transform: "rotate(8 140 95)" },
                    h("path", { d: "M138 22 202 46v44q0 45-64 78-64-33-64-78V46z", fill: "url(#sn-page)", stroke: "#fff", "stroke-width": "3" }),
                    h("path", { d: "M138 35 190 55v35q0 37-52 64-52-27-52-64V55z", fill: "#4275f9" }),
                    h("path", { d: "M119 86V74a19 19 0 1 1 38 0v12", stroke: "white", "stroke-width": "8" }),
                    h("rect", { x: "107", y: "82", width: "62", height: "45", rx: "12", fill: "url(#sn-badge)" }),
                    h("path", { d: "M138 100v9", stroke: "#174089", "stroke-width": "7", "stroke-linecap": "round" })) : h("g", null,
                h("rect", { x: "77", y: "35", width: "96", height: "122", rx: "13", fill: "#95baff", transform: "rotate(-13 125 96)" }),
                h("g", { transform: "rotate(9 143 86)" },
                    h("rect", { x: "96", y: "22", width: "97", height: "128", rx: "13", fill: "url(#sn-page)", stroke: "white", "stroke-width": "2" }),
                    h("path", { d: "M116 49h28", stroke: "#3c66ec", "stroke-width": "9", "stroke-linecap": "round" }),
                    h("path", { d: "M116 73h56m-56 15h56m-56 15h32m-32 15h21", stroke: "#9fb8f4", "stroke-width": "6", "stroke-linecap": "round" })),
                h("circle", { cx: "184", cy: "134", r: "30", fill: "url(#sn-badge)", stroke: "white", "stroke-width": "3" }),
                h("path", { d: "m171 134 9 9 17-18", stroke: "white", "stroke-width": "6", "stroke-linejoin": "round", "stroke-linecap": "round" }))));
}
function NextIcon() {
    return h("svg", { class: "sg-next", "aria-hidden": "true", width: "20", height: "20", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" },
        h("path", { d: "m9 5 7 7-7 7" }));
}
const docIcons = { terms: "file", privacy: "shield", consent: "edit", community: "people", moderation: "message" };
function displayDate(version) {
    const date = version.match(/^(\d{4})-(\d\d)-(\d\d)$/);
    return date ? [date[3], date[2], date[1]].join(".") : version;
}
export function LegalIndex() {
    const docs = useLoad(() => get("/legal"), []);
    return h("section", { class: "sn-guide sg-documents" },
        h(GuideHero, { title: "\u041F\u0440\u0430\u0432\u043E\u0432\u0430\u044F \u0438\u043D\u0444\u043E\u0440\u043C\u0430\u0446\u0438\u044F", description: "\u041F\u0440\u0430\u0432\u0438\u043B\u0430 SocialNet, \u0443\u0441\u043B\u043E\u0432\u0438\u044F \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u043D\u0438\u044F \u0441\u0435\u0440\u0432\u0438\u0441\u0430 \u0438 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u044B \u043E \u0437\u0430\u0449\u0438\u0442\u0435 \u0432\u0430\u0448\u0438\u0445 \u0434\u0430\u043D\u043D\u044B\u0445." }),
        docs.data?.test_operator && h(DemoNotice, null),
        h("div", { class: "sg-panel" },
            h("h2", null, "\u0414\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u044B"),
            docs.error ? h("div", null,
                h(ErrorLine, { error: docs.error }),
                h("button", { class: "ghost", onClick: docs.reload }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0443"))
                : !docs.data ? h(Loading, null) : docs.data.documents.length === 0 ? h("p", null, "\u0414\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u043E\u0432 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442.")
                    : h("ul", { class: "sg-list" }, docs.data.documents.map(d => h("li", { key: d.key },
                        h("a", { href: d.url, "data-external": true },
                            h("span", { class: "sg-symbol" },
                                h(Icon, { name: docIcons[d.key] || "file" })),
                            h("span", { class: "sg-name" }, d.title),
                            h("span", { class: "sg-edition" },
                                "\u0420\u0435\u0434\u0430\u043A\u0446\u0438\u044F ",
                                displayDate(d.version)),
                            h(NextIcon, null)))))),
        h("div", { class: "sg-shortcuts" },
            h("a", { href: "/coins" },
                h(Icon, { name: "wallet" }),
                "\u041C\u043E\u043D\u0435\u0442\u044B, \u043F\u043B\u0430\u0442\u0435\u0436\u0438 \u0438 \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u044B",
                h(NextIcon, null)),
            h("a", { href: "/safety" },
                h(Icon, { name: "shield" }),
                "\u0426\u0435\u043D\u0442\u0440 \u0446\u0438\u0444\u0440\u043E\u0432\u043E\u0433\u043E \u043A\u043E\u043C\u0444\u043E\u0440\u0442\u0430",
                h(NextIcon, null))));
}
function SafetyGuide() {
    const { title, intro, cards } = pages.safety;
    return h("section", { class: "sn-guide sg-safety" },
        h(GuideHero, { title: title, description: intro, safety: true }),
        h("div", { class: "sg-grid" }, cards.map(([heading, description, url, label], i) => h("a", { class: "sg-safety-link", key: url, href: url },
            h("span", { class: "sg-symbol" },
                h(Icon, { name: ["shield", "people", "profile", "bell"][i] })),
            h("h2", null, heading),
            h("p", null, description),
            h("span", { class: "sg-action" },
                label,
                h(NextIcon, null))))),
        h("div", { class: "sg-panel sg-faq" },
            h("h2", null, "\u0427\u0430\u0441\u0442\u044B\u0435 \u0432\u043E\u043F\u0440\u043E\u0441\u044B"),
            h("details", null,
                h("summary", null, "\u0427\u0442\u043E \u0434\u0435\u043B\u0430\u0442\u044C, \u0435\u0441\u043B\u0438 \u044F \u0437\u0430\u043C\u0435\u0442\u0438\u043B \u0447\u0443\u0436\u043E\u0439 \u0432\u0445\u043E\u0434?"),
                h("p", null, "\u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0430\u043A\u0442\u0438\u0432\u043D\u044B\u0435 \u0441\u0435\u0430\u043D\u0441\u044B \u0438 \u0437\u0430\u0432\u0435\u0440\u0448\u0438\u0442\u0435 \u043D\u0435\u0437\u043D\u0430\u043A\u043E\u043C\u044B\u0435. \u0421\u043C\u0435\u043D\u0438\u0442\u0435 \u043F\u0430\u0440\u043E\u043B\u044C \u0438 \u0432\u043A\u043B\u044E\u0447\u0438\u0442\u0435 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u0438\u0435 \u0432\u0445\u043E\u0434\u0430. \u0415\u0441\u043B\u0438 \u0432\u044B \u0432\u0445\u043E\u0434\u0438\u0442\u0435 \u0447\u0435\u0440\u0435\u0437 Mango ID, \u043F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0437\u0430\u0449\u0438\u0442\u0443 \u0438 \u0432 \u0441\u0430\u043C\u043E\u043C Mango ID."),
                h("a", { href: "/settings?tab=security" }, "\u041F\u0440\u043E\u0432\u0435\u0440\u0438\u0442\u044C \u0431\u0435\u0437\u043E\u043F\u0430\u0441\u043D\u043E\u0441\u0442\u044C")),
            h("details", null,
                h("summary", null, "\u041A\u0430\u043A \u043E\u0433\u0440\u0430\u043D\u0438\u0447\u0438\u0442\u044C \u043D\u0435\u0436\u0435\u043B\u0430\u0442\u0435\u043B\u044C\u043D\u044B\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F?"),
                h("p", null, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435, \u043A\u0442\u043E \u043C\u043E\u0436\u0435\u0442 \u043F\u0438\u0441\u0430\u0442\u044C \u0432\u0430\u043C, \u0432 \u0440\u0430\u0437\u0434\u0435\u043B\u0435 \u00AB\u041F\u0440\u0438\u0432\u0430\u0442\u043D\u043E\u0441\u0442\u044C\u00BB. \u0414\u043B\u044F \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u043E\u0433\u043E \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F \u043E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 \u00AB\u0427\u0451\u0440\u043D\u044B\u0439 \u0441\u043F\u0438\u0441\u043E\u043A\u00BB."),
                h("a", { href: "/settings?tab=privacy" }, "\u041D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u043F\u0440\u0438\u0432\u0430\u0442\u043D\u043E\u0441\u0442\u044C")),
            h("details", null,
                h("summary", null, "\u041A\u0430\u043A \u043E\u0431\u0436\u0430\u043B\u043E\u0432\u0430\u0442\u044C \u0440\u0435\u0448\u0435\u043D\u0438\u0435 \u043C\u043E\u0434\u0435\u0440\u0430\u0446\u0438\u0438?"),
                h("p", null, "\u041F\u043E\u0441\u043C\u043E\u0442\u0440\u0438\u0442\u0435 \u043F\u043E\u0440\u044F\u0434\u043E\u043A \u043E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u044F \u0438 \u0441\u0432\u0435\u0434\u0435\u043D\u0438\u044F, \u043A\u043E\u0442\u043E\u0440\u044B\u0435 \u043D\u0443\u0436\u043D\u043E \u043F\u0440\u0438\u043B\u043E\u0436\u0438\u0442\u044C \u043A \u0436\u0430\u043B\u043E\u0431\u0435."),
                h("a", { href: "/legal/moderation", "data-external": true }, "\u041C\u043E\u0434\u0435\u0440\u0430\u0446\u0438\u044F \u0438 \u043E\u0431\u0436\u0430\u043B\u043E\u0432\u0430\u043D\u0438\u0435"))),
        h("div", { class: "sg-shortcuts" },
            h("a", { href: "/help" },
                h(Icon, { name: "help" }),
                "\u0421\u043F\u0440\u0430\u0432\u043E\u0447\u043D\u044B\u0439 \u0446\u0435\u043D\u0442\u0440",
                h(NextIcon, null)),
            h("a", { href: "/legal-info" },
                h(Icon, { name: "file" }),
                "\u041F\u0440\u0430\u0432\u043E\u0432\u0430\u044F \u0438\u043D\u0444\u043E\u0440\u043C\u0430\u0446\u0438\u044F",
                h(NextIcon, null))));
}
const pages = {
    about: { title: "Общение начинается с интереса", intro: "SocialNet объединяет ленту, сообщества, музыку, фотографии и инструменты для совместных походов.", cards: [["Делитесь моментами", "Публикуйте записи, фотографии и истории.", "/", "Открыть ленту"], ["Находите своих", "Создавайте сообщества вокруг общих интересов.", "/communities", "Сообщества"], ["Отправляйтесь вместе", "Находите походы, маршруты и попутчиков.", "/hikes", "Походы"]] },
    authors: { title: "Всё для авторов SocialNet", intro: "Истории, фотографии, видео и сообщества — выберите свой способ рассказать о важном.", cards: [["Соберите сообщество", "Создайте место для читателей и участников.", "/communities", "Создать сообщество"], ["Пишите статьи", "Подготовьте подробный материал и поделитесь опытом.", "/articles/new", "Написать статью"], ["Планируйте публикации", "Просматривайте и управляйте отложенными записями.", "/scheduled", "Отложенные записи"], ["Публикуйте видео", "Загружайте ролики и следите за их обработкой.", "/videos", "Мои видео"]] },
    business: { title: "Ваше сообщество в SocialNet", intro: "Рассказывайте о проекте, публикуйте новости и собирайте участников на мероприятия.", cards: [["Страница проекта", "Открытое или закрытое сообщество с ролями участников.", "/communities", "Открыть сообщества"], ["Встречи и походы", "Организуйте мероприятие с описанием и маршрутом.", "/hikes/new", "Создать поход"], ["Полезные материалы", "Публикуйте статьи для участников сообщества.", "/articles", "Читать статьи"]] },
    safety: { title: "Центр цифрового комфорта", intro: "Управляйте общением, видимостью профиля и безопасностью аккаунта.", cards: [["Защитите вход", "Подключите одноразовые коды и проверьте активные сеансы.", "/settings?tab=security", "Безопасность"], ["Выберите аудиторию", "Настройте доступ к профилю и личным сообщениям.", "/settings?tab=privacy", "Приватность"], ["Управляйте общением", "Добавляйте пользователей в чёрный список и снимайте блокировку.", "/settings?tab=blocks", "Чёрный список"], ["Настройте события", "Выберите уведомления, которые хотите получать.", "/settings?tab=notifications", "Уведомления"]] },
};
const infoSymbols = {
    about: ["photo", "people", "hike"], authors: ["people", "edit", "clock", "video"], business: ["people", "calendar", "file"]
};
export function InfoPage({ kind }) {
    if (kind === "safety")
        return h(SafetyGuide, null);
    const page = pages[kind] ?? pages.about;
    return h("section", { class: "sn-guide sg-" + kind },
        h(GuideHero, { title: page.title, description: page.intro, topic: kind }),
        h("div", { class: "sg-grid" + (page.cards.length === 3 ? " sg-three" : "") }, page.cards.map(([title, description, url, label], i) => h("a", { class: "sg-safety-link", key: url, href: url },
            h("span", { class: "sg-symbol" },
                h(Icon, { name: infoSymbols[kind]?.[i] || "file" })),
            h("h2", null, title),
            h("p", null, description),
            h("span", { class: "sg-action" },
                label,
                h(NextIcon, null))))),
        h("div", { class: "sg-shortcuts" },
            h("a", { href: "/help" },
                h(Icon, { name: "help" }),
                "\u0421\u043F\u0440\u0430\u0432\u043E\u0447\u043D\u044B\u0439 \u0446\u0435\u043D\u0442\u0440",
                h(NextIcon, null)),
            h("a", { href: "/safety" },
                h(Icon, { name: "shield" }),
                "\u0426\u0435\u043D\u0442\u0440 \u0446\u0438\u0444\u0440\u043E\u0432\u043E\u0433\u043E \u043A\u043E\u043C\u0444\u043E\u0440\u0442\u0430",
                h(NextIcon, null))));
}
export function SidebarFooter() { const ref = useRef(null); const path = usePath(); useEffect(() => { if (ref.current)
    ref.current.open = false; }, [path]); useEffect(() => { const outside = (e) => { if (ref.current && !ref.current.contains(e.target))
    ref.current.open = false; }; const esc = (e) => { if (e.key === "Escape" && ref.current?.open) {
    ref.current.open = false;
    ref.current.querySelector("summary")?.focus();
} }; document.addEventListener("pointerdown", outside); document.addEventListener("keydown", esc); return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", esc); }; }, []); return h("footer", { class: "sidebar-footer" },
    h("div", null,
        h("a", { href: "/authors" }, "\u0410\u0432\u0442\u043E\u0440\u0430\u043C"),
        h("a", { href: "/business" }, "\u0414\u043B\u044F \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432"),
        h("a", { href: "/developers" }, "\u0420\u0430\u0437\u0440\u0430\u0431\u043E\u0442\u0447\u0438\u043A\u0430\u043C")),
    h("details", { ref: ref },
        h("summary", null, "\u0415\u0449\u0451 \u2304"),
        h("div", { class: "sidebar-footer-menu" },
            h("a", { href: "/about" }, "\u041E socialnet"),
            h("a", { href: "/legal-info" }, "\u041F\u0440\u0430\u0432\u043E\u0432\u0430\u044F \u0438\u043D\u0444\u043E\u0440\u043C\u0430\u0446\u0438\u044F"),
            h("a", { href: "/data_protection?section=rules" }, "\u0417\u0430\u0449\u0438\u0442\u0430 \u0434\u0430\u043D\u043D\u044B\u0445"),
            h("a", { href: "/safety" }, "\u0426\u0438\u0444\u0440\u043E\u0432\u043E\u0439 \u043A\u043E\u043C\u0444\u043E\u0440\u0442"),
            h("a", { href: "/help" }, "\u041F\u043E\u043C\u043E\u0449\u044C"),
            h("span", null, "\u042F\u0437\u044B\u043A: \u0440\u0443\u0441\u0441\u043A\u0438\u0439")))); }
