import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
export class VideoFailure extends Error {
    retry;
    constructor(retry) {
        super("Не удалось загрузить видео. Выберите другое качество или повторите позже.");
        this.retry = retry;
    }
}
const screens = {
    404: ["404", "PAGE_NOT_FOUND", "Страница не найдена", "Проверьте адрес или найдите нужную страницу через поиск.", "search"],
    403: ["403", "ACCESS_DENIED", "Доступ ограничен", "Посмотреть этот раздел могут только пользователи с разрешением.", "help"],
    500: ["500", "SERVER_ERROR", "Не удалось загрузить страницу", "На сервере произошла ошибка. Попробуйте ещё раз чуть позже.", "retry"],
    503: ["503", "UNAVAILABLE", "Сервис временно недоступен", "Подождите немного и повторите попытку.", "retry"],
    offline: ["Wi-Fi", "OFFLINE", "Нет подключения к сети", "Проверьте соединение. Сохранённые материалы доступны без интернета.", "offline"],
    post: ["404", "POST_MISSING", "Запись недоступна", "Возможно, автор удалил запись или изменил настройки доступа.", "search"],
    music: ["♪", "TRACK_MISSING", "Трек недоступен", "Попробуйте включить трек снова или выберите другую композицию.", "retry"],
    video: ["▶", "VIDEO_MISSING", "Видео недоступно", "Проверьте подключение или выберите другое видео.", "retry"],
};
export function screenFor(status, online, resource) {
    if (status === 403)
        return 403;
    if (status === 404 || status === 410)
        return resource ?? 404;
    if (!online && !status)
        return "offline";
    if (status === 503 || status === 502 || status === 504)
        return 503;
    return status >= 500 ? 500 : null;
}
export function MangoStatus({ kind, retry, compact = false, detail }) {
    const [number, code, title, description, action] = screens[kind];
    const again = retry ?? (() => location.reload());
    const target = action === "search" ? "/search" : action === "help" ? "/help" : action === "offline" ? "/offline" : "/";
    return h("section", { class: "mango-status" + (compact ? " mango-compact" : ""), "data-kind": kind, role: "alert" },
        !compact && h("div", { class: "mango-scene", "aria-hidden": "true" },
            h("div", { class: "mango-number", "data-number": number },
                h("span", null,
                    "\u25CF ",
                    action === "offline" ? "БЕЗ СЕТИ" : "СИСТЕМНОЕ СООБЩЕНИЕ"),
                h("b", null, number)),
            h("div", { class: "mango-console", dir: "ltr" },
                h("div", null,
                    h("i", null),
                    h("i", null),
                    h("i", null),
                    h("small", null, "\u203A_ SOCIALNET")),
                h("code", null,
                    h("em", null, "const"),
                    " status = ",
                    h("strong", null,
                        "\"",
                        code,
                        "\""),
                    ";",
                    h("br", null),
                    h("em", null, "const"),
                    " next = ",
                    h("mark", null,
                        "\"",
                        action,
                        "()\""),
                    ";"),
                h("img", { width: "96", height: "96", src: "/static/link-bengal.webp", alt: "" }))),
        compact && h("img", { width: "52", height: "52", src: "/static/link-bengal.webp", alt: "" }),
        h("h2", null, title),
        h("p", null, detail || description),
        h("div", { class: "mango-actions" },
            action === "retry" || action === "offline" ? h("button", { type: "button", onClick: again }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C") : h("a", { href: "/" }, "\u0412 \u043B\u0435\u043D\u0442\u0443"),
            !compact && h("a", { href: target }, action === "offline" ? "Открыть сохранённое" : action === "help" ? "Помощь" : action === "search" ? "Поиск" : "В ленту")));
}
export function MangoDock({ children }) {
    const dialog = useRef(null);
    const show = () => dialog.current?.showModal();
    useEffect(() => {
        const key = (e) => {
            if (!(e.ctrlKey || e.metaKey) || e.code !== "KeyK" || e.defaultPrevented || e.altKey || e.shiftKey ||
                document.querySelector("dialog[open]") || e.target?.closest?.("input,textarea,[contenteditable=true]"))
                return;
            e.preventDefault();
            show();
        };
        document.addEventListener("keydown", key);
        return () => document.removeEventListener("keydown", key);
    }, []);
    return h("div", { class: "mango-launch" },
        h("dialog", { class: "mango-dock", ref: dialog, "aria-label": "\u0411\u044B\u0441\u0442\u0440\u044B\u0439 \u0434\u043E\u0441\u0442\u0443\u043F", onClick: e => {
                if (e.target === dialog.current || e.target.closest("a"))
                    dialog.current?.close();
            } },
            h("div", null,
                h("header", null,
                    h("strong", null, "\u0411\u044B\u0441\u0442\u0440\u044B\u0439 \u0434\u043E\u0441\u0442\u0443\u043F"),
                    h("button", { type: "button", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C", onClick: () => dialog.current?.close() }, "\u00D7")),
                h("nav", null, children))));
}
export function MangoToast({ count }) {
    const [shown, setShown] = useState(false);
    useEffect(() => {
        if (!count)
            return;
        setShown(true);
        const timer = setTimeout(() => setShown(false), 5300);
        return () => clearTimeout(timer);
    }, [count]);
    return shown ? h("div", { role: "status", class: "mango-toast", key: count },
        h("a", { href: "/notifications", onClick: () => setShown(false) },
            "\u041D\u043E\u0432\u043E\u0435 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u0435 ",
            h("span", null, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u2192")),
        h("button", { type: "button", "aria-label": "\u0421\u043A\u0440\u044B\u0442\u044C \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u0435", onClick: () => setShown(false) }, "\u00D7")) : null;
}
export function reorder(rows, from, to, current) {
    if (from === to || from < 0 || to < 0 || from >= rows.length || to >= rows.length)
        return { rows, current };
    const list = rows.slice();
    list.splice(to, 0, ...list.splice(from, 1));
    if (current === from)
        current = to;
    else if (from < current && current <= to)
        current--;
    else if (from > current && current >= to)
        current++;
    return { rows: list, current };
}
// Capture only the handle so normal scrolling still works everywhere else in the list.
export function QueueGrip({ index, move }) {
    const drag = useRef(null);
    function end(commit) {
        const d = drag.current;
        if (!d)
            return;
        drag.current = null;
        d.row.classList.remove("mango-moving");
        d.over?.classList.remove("mango-target");
        if (commit && d.over && d.over.parentElement === d.row.parentElement && d.over !== d.row)
            move(index, Number(d.over.dataset.position) - index);
    }
    useEffect(() => () => end(false), [index]);
    return h("span", { class: "mango-grip", title: "\u041F\u0435\u0440\u0435\u0442\u0430\u0449\u0438\u0442\u0435 \u0442\u0440\u0435\u043A", "aria-hidden": "true", onPointerDown: e => {
            const row = e.currentTarget.closest("article");
            if (!e.isPrimary || e.button !== 0 || !row)
                return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { id: e.pointerId, row, over: null };
            row.classList.add("mango-moving");
        }, onPointerMove: e => {
            const d = drag.current;
            if (!d || d.id !== e.pointerId)
                return;
            const over = document.elementFromPoint(e.clientX, e.clientY)?.closest("article[data-position]");
            d.over?.classList.remove("mango-target");
            d.over = over && over.parentElement === d.row.parentElement ? over : null;
            d.over?.classList.add("mango-target");
            if (d.over)
                d.over.scrollIntoView({ block: "nearest" });
        }, onLostPointerCapture: () => end(false), onPointerCancel: () => end(false), onPointerUp: () => end(true) }, "\u283F");
}
export function animateRemoval(button, remove) {
    const item = button.closest("article");
    if (item && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const ghost = item.cloneNode(true);
        const rect = item.getBoundingClientRect();
        ghost.inert = true;
        ghost.setAttribute("aria-hidden", "true");
        ghost.className = "mango-removed";
        Object.assign(ghost.style, { position: "fixed", top: rect.top + "px", left: rect.left + "px", width: rect.width + "px", height: rect.height + "px" });
        (item.closest("dialog") ?? document.body).append(ghost);
        setTimeout(() => ghost.remove(), 260);
    }
    remove();
}
