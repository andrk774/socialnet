import { tr, translate, useLocale } from "./i18n.js";
// Вход по QR-коду: на новом устройстве — код и ожидание, на телефоне, где
// вы уже вошли, — подтверждение с описанием устройства.
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { ApiError, get, post, qrLoginPoll, qrLoginStart } from "./api.js";
import { navigate, query } from "./router.js";
import { ErrorLine, Loading } from "./ui.js";
// QRLoginBox — на странице входа: код обновляется сам, пока его не подтвердят.
export function QRLoginBox({ onCancel }) {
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
                setLeft(Math.max(0, Math.round((until - Date.now()) / 1000)));
                try {
                    if (await qrLoginPoll(s.id, s.poll_token))
                        return; // вошли: App переключится сам
                }
                catch (e) {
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
        }, setError);
        return () => { stop = true; clearTimeout(timer); };
    }, [round]);
    const src = start ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(start.qr_svg) : "";
    return (h("section", { class: "qr-login", "aria-live": "polite" },
        state === "wait" && !error && (start ? h("img", { class: "sn-code", src: src, width: 220, height: 220, alt: tr("QR-код для входа") }) : h(Loading, null)),
        h("h1", null, tr("Вход по QR-коду")),
        state === "wait" && !error && h(Fragment, null,
            h("p", { class: "muted" }, tr("Наведите камеру телефона на QR-код")),
            start && h("small", null, translate("auth.qrExpiry", { seconds: left })),
            h("details", null,
                h("summary", null, tr("Как войти по QR-коду")),
                h("ol", null,
                    h("li", null, tr("Откройте камеру телефона, где вы уже вошли в SocialNet.")),
                    h("li", null, tr("Наведите на код и откройте ссылку.")),
                    h("li", null, tr("Проверьте устройство и нажмите «Подтвердить вход»."))))),
        state === "expired" && h("p", null, tr("Код устарел.")),
        state === "rejected" && h("p", null, tr("Вход отклонён на телефоне.")),
        h(ErrorLine, { error: error }),
        h("div", { class: "row" },
            (state !== "wait" || !!error) && h("button", { class: "primary", onClick: () => setRound(round + 1) }, tr("Новый код")),
            h("button", { class: "ghost", onClick: onCancel }, tr("Войти другим способом")))));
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
