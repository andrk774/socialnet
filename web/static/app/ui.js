import { MixedName } from "./readersafety.js";
import { activeAnimations } from "./api.js";
import { Loader } from "./loaders.js";
import { useMe } from "./session.js";
import { MangoStatus, screenFor, VideoFailure } from "./mango-ui.js";
import { tr, translate, useLocale } from "./i18n.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { ApiError, fullName } from "./api.js";
import { guardedHref } from "./link-safety.js";
import { AccountBadge } from "./account-labels.js";
export function Avatar({ user, size = 40 }) {
    const letter = (user.first_name || user.username).slice(0, 1).toUpperCase();
    // оттенок из id — у каждого свой, но в пределах палитры
    const hue = 150 + ((user.id * 47) % 60);
    return user.avatar_url
        ? h("img", { class: "avatar", src: user.avatar_url, alt: "", width: size, height: size, loading: "lazy" })
        : h("span", { class: "avatar avatar-letter", style: { width: size, height: size, fontSize: size * 0.42, background: `hsl(${hue} 35% 38%)` }, "aria-hidden": "true" }, letter);
}
export function UserLink({ user }) {
    return h("a", { class: "user-link", href: `/u/${user.username}` },
        fullName(user),
        h(MixedName, { user: user }),
        h(AccountBadge, { id: user.id, compact: true }));
}
export function Time({ iso }) {
    const locale = useLocale();
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" }), dtf = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
    const d = new Date(iso);
    const sec = (d.getTime() - Date.now()) / 1000;
    let text;
    if (d.getFullYear() !== new Date().getFullYear())
        text = d.toLocaleString(locale, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    else if (Math.abs(sec) < 60)
        text = tr("только что");
    else if (Math.abs(sec) < 3600)
        text = rtf.format(Math.round(sec / 60), "minute");
    else if (Math.abs(sec) < 86400)
        text = rtf.format(Math.round(sec / 3600), "hour");
    else
        text = dtf.format(d);
    return h("time", { dateTime: iso, title: d.toLocaleString(locale) }, text);
}
// Текст поста: #хэштеги, @упоминания и http(s)-ссылки. Только текстовые узлы
// и <a> с проверенной схемой — никакого HTML из чужого текста.
const token = /(#[\p{L}\p{N}_]{1,64})|(@[A-Za-z0-9_]{3,32})|(https?:\/\/[^\s<>"']{2,500})/gu;
export function RichText({ text }) {
    const out = [];
    let last = 0;
    for (const m of text.matchAll(token)) {
        if (m.index > last)
            out.push(text.slice(last, m.index));
        if (m[1])
            out.push(h("a", { href: `/tag/${encodeURIComponent(m[1].slice(1))}` }, m[1]));
        else if (m[2])
            out.push(h("a", { href: `/u/${m[2].slice(1)}` }, m[2]));
        else {
            let url = m[3].replace(/[.,!?)]+$/, "");
            try {
                const u = new URL(url);
                out.push(h("a", { href: guardedHref(u.href), target: "_blank", rel: "noopener noreferrer nofollow ugc", "data-external": true }, url));
            }
            catch {
                out.push(url);
            }
            if (url.length < m[3].length)
                out.push(m[3].slice(url.length));
        }
        last = m.index + m[0].length;
    }
    out.push(text.slice(last));
    return h(Fragment, null, out);
}
export function errorText(e) {
    if (e instanceof DOMException) {
        if (e.name === "NotReadableError")
            return tr("Не удалось включить микрофон или камеру. Закройте другие приложения, использующие их, и повторите попытку.");
        if (e.name === "NotAllowedError")
            return tr("Нет разрешения на микрофон или камеру. Разрешите доступ в настройках приложения или браузера.");
        if (e.name === "NotFoundError")
            return tr("Микрофон или камера не найдены. Проверьте подключение устройства.");
        if (e.name === "OverconstrainedError")
            return tr("Выбранное устройство недоступно. Выберите другой микрофон или камеру.");
    }
    if (e instanceof ApiError) {
        const key = `errors.${e.code}`, translated = translate(key);
        if (translated !== key)
            return translated;
        const f = Object.values(e.fields);
        return f.length ? f.join("; ") : messages[e.code] ? tr(messages[e.code]) : e.message;
    }
    return tr("Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.");
}
const messages = {
    invalid_credentials: "Проверьте почту или логин и пароль.",
    rate_limited: "Слишком много попыток. Подождите минуту.",
    email_taken: "Эта почта уже зарегистрирована.",
    username_taken: "Это имя пользователя уже занято.",
    privacy: "Пользователь ограничил, кто может ему писать.",
    banned: "Аккаунт заблокирован.",
    payments_disabled: "Покупка монет пока не подключена.",
    email_unverified: "Сначала подтвердите почту — ссылка в письме после регистрации.",
    email_not_verified: "Сначала подтвердите почту — ссылка в письме после регистрации.",
    wallet_debt: "Сначала нужно погасить долг за возвращённую покупку.",
    already_claimed: "Бонус уже получен сегодня. Возвращайтесь завтра.",
};
export function ErrorNotice({ message, title, close }) {
    return h("div", { class: "error sn-error-card", role: "alert" },
        h("span", { class: "sn-error-symbol", "aria-hidden": "true" },
            h("svg", { width: "21", height: "21", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" },
                h("circle", { cx: "12", cy: "12", r: "9" }),
                h("path", { d: "M12 7.5v5M12 16v.1" }))),
        h("div", { class: "sn-error-body" },
            title && h("strong", null, title),
            h("span", null, message)),
        close && h("button", { type: "button", "aria-label": tr("Скрыть ошибку"), onClick: close },
            h("svg", { "aria-hidden": "true", width: "20", height: "20", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" },
                h("path", { d: "m6 6 12 12M6 18 18 6" }))));
}
let nextError = 0;
const actionErrorEvent = "sn-action-error";
// Native dialogs use the browser's top layer. Keep errors inside them.
export function showActionError(error, fallback, title = "") {
    const detail = { id: ++nextError, title: tr(title), message: errorText(error) };
    if (document.querySelector("dialog[open]") ||
        window.dispatchEvent(new CustomEvent(actionErrorEvent, { detail, cancelable: true })))
        fallback(error);
}
function PopupError({ item, remove }) {
    const [hover, setHover] = useState(false);
    const [focus, setFocus] = useState(false);
    useEffect(() => {
        if (hover || focus)
            return;
        const timer = setTimeout(() => remove(item.id), Math.max(8000, item.message.length * 70));
        return () => clearTimeout(timer);
    }, [item, hover, focus]);
    return h("div", { class: "sn-error-popup", onMouseEnter: () => setHover(true), onMouseLeave: () => setHover(false), onFocusIn: () => setFocus(true), onFocusOut: () => setFocus(false), onKeyDown: e => { if (e.key === "Escape") {
            e.stopPropagation();
            remove(item.id);
        } } },
        h(ErrorNotice, { ...item, close: () => remove(item.id) }));
}
export function ErrorToasts() {
    const [items, setItems] = useState([]);
    useEffect(() => {
        function add(e) {
            e.preventDefault();
            const next = e.detail;
            setItems(old => [next, ...old.filter(x => x.message !== next.message || x.title !== next.title)].slice(0, 3));
        }
        window.addEventListener(actionErrorEvent, add);
        return () => window.removeEventListener(actionErrorEvent, add);
    }, []);
    const remove = (id) => setItems(old => old.filter(x => x.id !== id));
    return items.length ? h("div", { class: "sn-error-stack" }, items.map(item => h(PopupError, { key: item.id, item: item, remove: remove }))) : null;
}
export function ErrorLine({ error, page, retry }) {
    useLocale();
    if (error instanceof VideoFailure)
        return h(MangoStatus, { kind: "video", compact: true, retry: error.retry, detail: error.message });
    if (error && page) {
        const kind = screenFor(error instanceof ApiError ? error.status : 0, navigator.onLine, page === "page" ? undefined : page);
        if (kind !== null)
            return h(MangoStatus, { kind: kind, retry: retry });
    }
    return error ? h(ErrorNotice, { message: errorText(error) }) : null;
}
// useLoad: загрузка данных с повтором по reload().
export function useLoad(fn, deps) {
    const [data, setData] = useState(undefined);
    const [error, setError] = useState(null);
    const [n, setN] = useState(0);
    useEffect(() => {
        let live = true;
        setError(null);
        fn().then((d) => live && setData(d), (e) => live && setError(e));
        return () => { live = false; };
    }, [...deps, n]);
    return { data, error, reload: () => setN((x) => x + 1), set: setData };
}
export function Empty({ children }) {
    return h("p", { class: "empty" }, children);
}
export function Loading() {
    const style = activeAnimations(useMe()).page_loader;
    return h("p", { class: "loading sn-page-loading" + (style === "off" ? "" : " mu-skeleton"), role: "status", "aria-live": "polite" },
        h(Loader, { style: style }),
        tr("Загрузка…"));
}
export const duration = (s) => {
    const seconds = Number.isFinite(s) ? Math.max(0, Math.floor(s)) : 0;
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};
