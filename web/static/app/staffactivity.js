import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, del, get, post, put } from "./api.js";
import { useMe } from "./session.js";
import { ErrorLine, Loading } from "./ui.js";
const sections = {
    logins: ["Входы и IP", "Адрес сети, примерное место входа и устройство. Местоположение может отличаться при использовании VPN или мобильной сети."],
    search: ["Поиск", "Только сохранённые запросы общего поиска. Владелец аккаунта может отключить историю и удалить записи."],
    videos: ["Видео", "Последние позиции просмотра доступных обоим видео. Позиция плеера не показывает, сколько времени человек смотрел видео."],
    music: ["Музыка", "Одна запись на трек за день по UTC. Текущий трек виден при включённой трансляции и свежем сигнале плеера."]
};
const media = ["videos", "music"];
const events = {
    register: "Регистрация", login: "Вход", login_new_device: "Новое устройство", login_oidc: "Вход через Mango ID",
    login_mobile: "Mango ID · мобильное приложение", login_failed: "Неудачная попытка", "2fa_failed": "Неудачная проверка 2FA"
};
const service = "/staff/private/reviews";
const sharing = "/users/me/support-sharing";
const stamp = (v) => new Date(v).toLocaleString("ru-RU", { dateStyle: "medium", timeStyle: "medium" });
const clock = (n = 0) => Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
function device(ua = "") {
    const system = ["Android", "iPhone", "iPad", "Windows", "Macintosh", "Linux"].find(key => ua.includes(key));
    const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /okhttp/i.test(ua) ? "Приложение" : "";
    return [system, browser].filter(Boolean).join(" · ") || "Устройство неизвестно";
}
function ActivityRows({ scope, result }) {
    const [filter, setFilter] = useState("");
    const [live, setLive] = useState(false);
    const track = result.playing;
    useEffect(() => {
        if (!track)
            return;
        const ms = Date.parse(track.saved_at) + 18000 - Date.now();
        setLive(ms > 0);
        const timer = setTimeout(() => setLive(false), Math.max(ms, 0));
        return () => clearTimeout(timer);
    }, [track]);
    const visible = result.items.filter(row => [row.query, row.title, row.artist, row.ip, row.place, row.agent, events[row.type || ""], row.day]
        .some(value => value?.toLowerCase().includes(filter.toLowerCase().trim())) || !filter.trim());
    return h(Fragment, null,
        scope === "logins" && !result.geo_available && h("p", { class: "muted" }, "\u0413\u043E\u0440\u043E\u0434 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D. \u041B\u043E\u043A\u0430\u043B\u044C\u043D\u0430\u044F \u0431\u0430\u0437\u0430 GeoIP \u043D\u0435 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0430."),
        scope === "music" && h("p", { class: "activity-now" }, live && track
            ? h(Fragment, null,
                "\u0418\u0433\u0440\u0430\u043B\u043E \u043D\u0430 \u043C\u043E\u043C\u0435\u043D\u0442 \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0438 \u00B7 ",
                h("strong", { dir: "auto" },
                    track.artist,
                    " \u2014 ",
                    track.title),
                " \u00B7 ",
                stamp(track.saved_at))
            : "Свежих данных о текущем треке нет."),
        result.items.length > 0 && h("label", null,
            "\u0424\u0438\u043B\u044C\u0442\u0440 \u043F\u043E \u0437\u0430\u0433\u0440\u0443\u0436\u0435\u043D\u043D\u044B\u043C \u0437\u0430\u043F\u0438\u0441\u044F\u043C",
            h("input", { type: "search", autoComplete: "off", value: filter, onInput: e => setFilter(e.currentTarget.value) })),
        h("p", { class: "muted", role: "status" }, result.items.length ? "Показано " + visible.length + " из " + result.items.length : "Доступных записей нет."),
        h("ol", { class: "activity-records" }, visible.map((row, i) => h("li", { key: i },
            scope === "logins" ? h(Fragment, null,
                h("strong", null, events[row.type || ""] || "Вход"),
                h("span", null,
                    h("bdi", null, row.ip || "IP не записан"),
                    " \u00B7 ",
                    row.place || "Место неизвестно"),
                h("span", null, device(row.agent)),
                row.agent && h("details", null,
                    h("summary", null, "\u0421\u0432\u0435\u0434\u0435\u043D\u0438\u044F \u043A\u043B\u0438\u0435\u043D\u0442\u0430"),
                    h("bdi", null, row.agent))) : scope === "videos" ? h(Fragment, null,
                h("strong", { dir: "auto" }, row.title || "Видео"),
                h("span", null,
                    "\u041F\u043E\u0437\u0438\u0446\u0438\u044F ",
                    clock(row.position),
                    row.duration ? " из " + clock(row.duration) : "")) : scope === "music" ? h("strong", { dir: "auto" },
                row.artist,
                " \u2014 ",
                row.title) : h("strong", { dir: "auto" }, row.query),
            h("small", null, row.day ? row.day.split("-").reverse().join(".") + " UTC" : stamp(row.at || row.created_at || ""))))));
}
export function StaffActivity({ id }) {
    const actor = useMe();
    const allowed = Object.keys(sections).filter(k => actor?.permissions?.includes("private." + k + ".read"));
    if (actor?.role !== "admin" || !actor.permissions?.includes("users.read") || !allowed.length || actor.id === id)
        return null;
    return h(ActivityPanel, { key: actor.id + "-" + id + "-" + allowed.join(), id: id, allowed: allowed });
}
function ActivityPanel({ id, allowed }) {
    const [scope, setScope] = useState(null);
    const [reason, setReason] = useState("");
    const [review, setReview] = useState(null);
    const [result, setResult] = useState(null);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const active = useRef(null), version = useRef(0);
    function release() {
        version.current++;
        const r = active.current;
        active.current = null;
        if (r)
            void del(service + "/" + r.id).catch(() => { });
    }
    function clear(next = null) {
        release();
        setResult(null);
        setReview(null);
        setScope(next);
        setBusy(false);
        setError(null);
        setReason("");
    }
    useEffect(() => {
        const hide = () => { if (document.hidden)
            clear(); };
        const leave = () => clear();
        window.addEventListener("pagehide", leave);
        document.addEventListener("visibilitychange", hide);
        return () => { window.removeEventListener("pagehide", leave); document.removeEventListener("visibilitychange", hide); release(); };
    }, []);
    useEffect(() => {
        if (!review)
            return;
        const timeout = setTimeout(() => { clear(); setError(new Error("Срок просмотра истёк.")); }, Math.max(0, Date.parse(review.expires_at) - Date.now()));
        const controller = new AbortController();
        let checking = false;
        const timer = setInterval(async () => {
            if (checking || active.current !== review)
                return;
            checking = true;
            try {
                await get(service + "/" + review.id + "/access/" + review.scope, controller.signal);
            }
            catch {
                if (active.current === review) {
                    clear();
                    setError(new Error("Доступ не подтверждён. Просмотр закрыт."));
                }
            }
            finally {
                checking = false;
            }
        }, 15000);
        return () => { clearTimeout(timeout); clearInterval(timer); controller.abort(); };
    }, [review]);
    async function read() {
        if (!scope || busy)
            return;
        const seq = ++version.current;
        setBusy(true);
        setError(null);
        setResult(null);
        try {
            const r = active.current || await post(service, { subject_id: id, scope, reason: reason.trim() });
            if (seq !== version.current) {
                void del(service + "/" + r.id).catch(() => { });
                return;
            }
            active.current = r;
            if (r.subject_id !== id || r.scope !== scope || !(Date.parse(r.expires_at) > Date.now()))
                throw Error("Просмотр недоступен");
            setReview(r);
            setReason("");
            const data = await get(service + "/" + r.id + "/" + scope);
            if (seq === version.current && Date.parse(r.expires_at) > Date.now())
                setResult(data);
        }
        catch (e) {
            if (seq === version.current) {
                clear(scope);
                setError(e instanceof ApiError && e.code === "sharing_required"
                    ? new Error("Нужно разрешение пользователя в разделе «Настройки → Приватность → Помощь с видео и музыкой».") : e);
            }
        }
        finally {
            if (seq === version.current)
                setBusy(false);
        }
    }
    return h("section", { class: "sn-activity", "aria-label": "\u0410\u043A\u0442\u0438\u0432\u043D\u043E\u0441\u0442\u044C \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F" },
        h("h3", null, "\u0410\u043A\u0442\u0438\u0432\u043D\u043E\u0441\u0442\u044C \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F"),
        h("p", { class: "muted" }, "\u0414\u043E 100 \u0437\u0430\u043F\u0438\u0441\u0435\u0439 \u0437\u0430 30 \u0434\u043D\u0435\u0439. \u0414\u043B\u044F \u043A\u0430\u0436\u0434\u043E\u0433\u043E \u0440\u0430\u0437\u0434\u0435\u043B\u0430 \u0443\u043A\u0430\u0436\u0438\u0442\u0435 \u043E\u0441\u043D\u043E\u0432\u0430\u043D\u0438\u0435. \u041F\u0440\u043E\u0441\u043C\u043E\u0442\u0440 \u0444\u0438\u043A\u0441\u0438\u0440\u0443\u0435\u0442\u0441\u044F \u0432 \u0436\u0443\u0440\u043D\u0430\u043B\u0435."),
        h("div", { class: "activity-picker" }, allowed.map(k => h("button", { key: k, class: "ghost", type: "button", "aria-pressed": scope === k, onClick: () => clear(k === scope ? null : k) }, sections[k][0]))),
        scope && h("p", null, sections[scope][1]),
        h(ErrorLine, { error: error }),
        scope && !review && h("form", { onSubmit: e => { e.preventDefault(); void read(); } },
            h("label", null,
                "\u041E\u0441\u043D\u043E\u0432\u0430\u043D\u0438\u0435 \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u0430",
                h("textarea", { autoComplete: "off", value: reason, disabled: busy, required: true, minLength: 10, maxLength: 1000, placeholder: "\u041D\u043E\u043C\u0435\u0440 \u043E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u044F \u0438 \u043F\u0440\u0438\u0447\u0438\u043D\u0430 \u0431\u0435\u0437 \u043B\u0438\u0447\u043D\u044B\u0445 \u0434\u0430\u043D\u043D\u044B\u0445", onInput: e => setReason(e.currentTarget.value) })),
            h("button", { class: "primary", type: "submit", disabled: busy || reason.trim().length < 10 }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0437\u0430\u043F\u0438\u0441\u0438")),
        review && h(Fragment, null,
            h("div", { class: "activity-picker" },
                h("button", { class: "ghost", type: "button", disabled: busy, onClick: () => void read() }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C \u0437\u0430\u043F\u0438\u0441\u0438"),
                h("button", { class: "ghost", type: "button", onClick: () => clear() }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440")),
            h("small", null,
                "\u0414\u043E\u0441\u0442\u0443\u043F \u0434\u043E ",
                stamp(review.expires_at),
                ". \u041F\u0440\u0438 \u0441\u043C\u0435\u043D\u0435 \u0432\u043A\u043B\u0430\u0434\u043A\u0438 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0430 \u0434\u0430\u043D\u043D\u044B\u0435 \u0441\u043A\u0440\u043E\u044E\u0442\u0441\u044F.")),
        busy && h(Loading, null),
        result && scope && h(ActivityRows, { result: result, scope: scope }));
}
export function ActivitySharing() {
    const user = useMe();
    return user ? h(SharingForm, { key: user.id }) : null;
}
function SharingForm() {
    const [state, setState] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [now, setNow] = useState(Date.now());
    useEffect(() => {
        const controller = new AbortController();
        void get(sharing, controller.signal).then(setState, e => { if (!controller.signal.aborted)
            setError(e); });
        const timer = setInterval(() => setNow(Date.now()), 5000);
        return () => { clearInterval(timer); controller.abort(); };
    }, []);
    async function change(scope, enabled) {
        if (enabled && !confirm("Разрешить уполномоченным администраторам просмотр раздела «" + sections[scope][0] + "» на 30 минут?"))
            return;
        setBusy(true);
        setError(null);
        try {
            setState(await put(sharing, { scope, enabled }));
            setNow(Date.now());
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("section", { class: "sn-activity" },
        h("h2", null, "\u041F\u043E\u043C\u043E\u0449\u044C \u0441 \u0432\u0438\u0434\u0435\u043E \u0438 \u043C\u0443\u0437\u044B\u043A\u043E\u0439"),
        h("p", null, "\u041F\u0440\u0438 \u043E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u0438 \u0432 \u043F\u043E\u0434\u0434\u0435\u0440\u0436\u043A\u0443 \u043C\u043E\u0436\u043D\u043E \u043D\u0430 30 \u043C\u0438\u043D\u0443\u0442 \u043E\u0442\u043A\u0440\u044B\u0442\u044C \u0430\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0442\u043E\u0440\u0430\u043C \u0434\u043E 100 \u0437\u0430\u043F\u0438\u0441\u0435\u0439 \u0437\u0430 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 30 \u0434\u043D\u0435\u0439. \u0414\u043E\u0441\u0442\u0443\u043F \u043C\u043E\u0436\u043D\u043E \u043E\u0442\u043E\u0437\u0432\u0430\u0442\u044C \u0432 \u043B\u044E\u0431\u043E\u0439 \u043C\u043E\u043C\u0435\u043D\u0442. \u041A\u0430\u0436\u0434\u043E\u0435 \u043E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u0435 \u043A \u0434\u0430\u043D\u043D\u044B\u043C \u0437\u0430\u043F\u0438\u0441\u044B\u0432\u0430\u0435\u0442\u0441\u044F \u0432 \u0436\u0443\u0440\u043D\u0430\u043B."),
        h("p", { class: "muted" }, "\u0414\u043B\u044F \u0432\u0438\u0434\u0435\u043E \u0432\u0438\u0434\u043D\u044B \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u044F \u0438 \u043F\u043E\u0437\u0438\u0446\u0438\u0438 \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u0430. \u0414\u043B\u044F \u043C\u0443\u0437\u044B\u043A\u0438 \u2014 \u0442\u0440\u0435\u043A\u0438 \u043F\u043E \u0434\u043D\u044F\u043C \u0438 \u0442\u0435\u043A\u0443\u0449\u0430\u044F \u043A\u043E\u043C\u043F\u043E\u0437\u0438\u0446\u0438\u044F \u043F\u0440\u0438 \u0432\u043A\u043B\u044E\u0447\u0451\u043D\u043D\u043E\u0439 \u0442\u0440\u0430\u043D\u0441\u043B\u044F\u0446\u0438\u0438."),
        h(ErrorLine, { error: error }),
        state && media.map(k => {
            const until = state[k], active = until !== null && Date.parse(until) > now;
            return h("div", { key: k, class: "activity-grant" },
                h("div", null,
                    h("strong", null, sections[k][0]),
                    h("small", null, active ? "Разрешено до " + stamp(until) : "Доступ закрыт")),
                h("button", { type: "button", class: "ghost", disabled: busy, onClick: () => void change(k, !active) }, active ? "Отозвать доступ" : "Разрешить на 30 минут"));
        }));
}
