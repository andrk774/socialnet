import { tr, translate, useLocale } from "./i18n.js";
// Вход по QR-коду: на новом устройстве — код и ожидание, на телефоне, где
// вы уже вошли, — подтверждение с описанием устройства.
import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { ApiError, get, post, qrLoginPoll, qrLoginStart } from "./api.js";
import { navigate, query } from "./router.js";
import { ErrorLine, Loading } from "./ui.js";
// Refresh only on request, so a discarded code cannot start a new sign-in.
export function QRLoginBox({ onCancel, onRegister, brand, mark }) {
    useLocale();
    const [start, setStart] = useState(null);
    const [left, setLeft] = useState(0);
    const [state, setState] = useState("wait");
    const [error, setError] = useState(null);
    const [round, setRound] = useState(0);
    useEffect(() => {
        let stop = false;
        let timer;
        setStart(null);
        setState("wait");
        setError(null);
        qrLoginStart().then((s) => {
            if (stop)
                return;
            setStart(s);
            const until = new Date(s.expires_at).getTime();
            const tick = async () => {
                if (stop)
                    return;
                setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
                if (Date.now() >= until) {
                    setState("expired");
                    return;
                }
                try {
                    if (await qrLoginPoll(s.id, s.poll_token))
                        return; // вошли: App переключится сам
                }
                catch (e) {
                    if (stop)
                        return;
                    if (e instanceof ApiError && e.code === "qr_rejected") {
                        setState("rejected");
                        return;
                    }
                    if (e instanceof ApiError && e.code === "qr_expired") {
                        setState("expired");
                        return;
                    }
                    if (!(e instanceof ApiError && e.status === 429)) {
                        setError(e);
                        return;
                    }
                }
                if (!stop)
                    timer = window.setTimeout(tick, 2000);
            };
            tick();
        }, e => { if (!stop)
            setError(e); });
        return () => { stop = true; clearTimeout(timer); };
    }, [round]);
    const src = start ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(start.qr_svg) : "";
    const inactive = state !== "wait" || !!error;
    return (h("section", { class: "qr-login" },
        h("div", { class: "sn-qr-preview" },
            start && h("img", { class: "sn-code", src: src, width: 246, height: 246, "aria-hidden": inactive, alt: tr("QR-код для входа") }),
            inactive ? (h("button", { type: "button", class: "sn-qr-refresh", "aria-label": tr("Новый код"), title: tr("Новый код"), onClick: () => setRound(round + 1) },
                h("svg", { viewBox: "0 0 24 24", width: "28", height: "28", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" },
                    h("path", { d: "M12 4a9 9 0 1 1-8.7 6M15 1l-3 3 3 3" })))) : start ? h("span", { class: "sn-qr-mark", "aria-hidden": "true" }, mark) : h(Loading, null)),
        h("h1", null, translate("auth.screen.signInTo", { name: brand })),
        h("p", { class: "muted" }, tr("Наведите камеру телефона на QR-код")),
        h("details", null,
            h("summary", null, tr("Как войти по QR-коду")),
            h("ol", null,
                h("li", null, tr("Откройте камеру телефона, где вы уже вошли в SocialNet.")),
                h("li", null, tr("Наведите на код и откройте ссылку.")),
                h("li", null, tr("Проверьте устройство и нажмите «Подтвердить вход».")))),
        start && !inactive && h("small", { role: "timer" }, translate("auth.qrExpiry", { seconds: left })),
        h("div", { role: "status", class: "sn-qr-status" },
            state === "expired" && tr("Код устарел."),
            state === "rejected" && tr("Вход отклонён на телефоне."),
            h(ErrorLine, { error: error })),
        h("div", { class: "sn-qr-actions" },
            h("button", { type: "button", onClick: onCancel }, tr("Войти другим способом")),
            h("button", { type: "button", onClick: onRegister }, tr("Создать аккаунт")))));
}
// describeUA — коротко: браузер и система, без разбора всех вариантов.
export function describeUA(ua) {
    const browser = /YaBrowser/.test(ua) ? "Яндекс Браузер" : /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" :
        /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Браузер";
    const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" :
        /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "неизвестная система";
    return `${tr(browser)}, ${tr(os)}`;
}
// QRApprovePage — /qr-login?c=… на телефоне.
export function QRApprovePage() {
    useLocale();
    const id = query("c") ?? "";
    const [info, setInfo] = useState(null);
    const [done, setDone] = useState(null);
    const [error, setError] = useState(null);
    useEffect(() => { get(`/qr-login/${encodeURIComponent(id)}`).then(setInfo, setError); }, [id]);
    const decide = (approve) => post(`/qr-login/${encodeURIComponent(id)}/${approve ? "approve" : "reject"}`).then(() => setDone(approve ? "approved" : "rejected"), setError);
    if (done)
        return (h("section", { class: "qr-approve" },
            h("h1", null, done === "approved" ? tr("Вход подтверждён") : tr("Вход отклонён")),
            h("p", null, done === "approved" ? tr("На том устройстве откроется ваш аккаунт. Завершить сеанс можно в разделе «Безопасность».") : tr("Устройство не получило доступ.")),
            h("button", { class: "ghost", onClick: () => navigate("/") }, tr("В ленту"))));
    if (error)
        return (h("section", { class: "qr-approve" },
            h("h1", null, tr("Код не действует")),
            h("p", null, error instanceof ApiError && error.code === "qr_expired" ? tr("Код устарел или уже использован. Обновите его на том устройстве и отсканируйте снова.") : ""),
            h(ErrorLine, { error: error instanceof ApiError && error.code === "qr_expired" ? null : error })));
    if (!info)
        return h(Loading, null);
    return (h("section", { class: "qr-approve" },
        h("h1", null, tr("Войти на другом устройстве?")),
        h("dl", { class: "facts" },
            h("div", null,
                h("dt", null, tr("Устройство")),
                h("dd", null, describeUA(info.user_agent))),
            info.ip && h("div", null,
                h("dt", null, tr("IP-адрес")),
                h("dd", null, info.ip))),
        h("p", { class: "warn", role: "note" }, tr("Подтверждайте, только если этот код сейчас перед вами — на вашем компьютере или планшете. Если код прислали в сообщении или показали на чужом сайте — это попытка украсть аккаунт: нажмите «Отклонить».")),
        h("div", { class: "row" },
            h("button", { class: "primary", onClick: () => decide(true) }, tr("Подтвердить вход")),
            h("button", { class: "ghost danger", onClick: () => decide(false) }, tr("Отклонить")))));
}
