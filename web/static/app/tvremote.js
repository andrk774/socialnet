import { h, Fragment, render } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, post } from "./api.js";
let controller = "", active;
let pending;
let pin = "";
const fromQR = location.hash.match(/^#tv=(\d{6})$/);
if (fromQR) {
    pin = fromQR[1];
    history.replaceState(history.state, "", location.pathname + location.search);
    try {
        sessionStorage.setItem("tv-request", pin + "-" + Date.now());
    }
    catch { }
}
export function useTVLink(user) {
    useEffect(() => {
        if (!user)
            return;
        try {
            const [code, when] = (sessionStorage.getItem("tv-request") || "").split("-");
            sessionStorage.removeItem("tv-request");
            if (/^\d{6}$/.test(code) && Date.now() - Number(when) < 300000)
                pin = code;
        }
        catch { }
        if (pin) {
            showTV({ element: () => null }, pin);
            pin = "";
        }
        return () => { controller = ""; pending = undefined; dispose(); };
    }, [user]);
}
function dispose() {
    if (active) {
        const box = active;
        active = undefined;
        render(null, box);
        box.remove();
    }
}
export function showTV(target, code = "") {
    dispose();
    active = document.createElement("div");
    document.body.appendChild(active);
    render(h(TVRemote, { target: target, code: code }), active);
}
const clock = (ms) => Math.floor(ms / 60000) + ":" + String(Math.floor(ms / 1000) % 60).padStart(2, "0");
function pathFor(value) {
    const url = new URL(value, location.href);
    if (url.origin !== location.origin || url.search || url.hash || !/^\/(audio|video)\//.test(url.pathname))
        throw Error("Для передачи подходят только открытые файлы SocialNet.");
    return url.pathname;
}
function TVRemote({ target, code }) {
    const ref = useRef(null);
    const [digits, setDigits] = useState(code), [message, setMessage] = useState(""), [key, setKey] = useState(controller);
    const [busy, setBusy] = useState(false), [status, setStatus] = useState(null);
    const [drag, setDrag] = useState(null);
    const media = target.element(), list = target.queue;
    const waiting = !!status && status.applied !== status.revision;
    useEffect(() => { ref.current?.showModal(); }, []);
    function forget() { pending = undefined; controller = ""; setKey(""); setStatus(null); setDigits(""); }
    function failure(e) {
        if (e instanceof ApiError && e.status === 404)
            forget();
        setMessage(e instanceof Error ? e.message : "Проверьте соединение");
    }
    useEffect(() => {
        if (!key || busy)
            return;
        let gone = false, timer = 0;
        async function refresh() {
            try {
                const s = await post("/tv/control", { controller: key, action: "status" });
                if (gone)
                    return;
                setStatus(s);
                setMessage("");
                if (pending && s.applied >= pending.revision && s.state === "playing") {
                    if (pending.src === pending.media.currentSrc)
                        pending.media.pause();
                    pending = undefined;
                }
            }
            catch (e) {
                if (!gone)
                    failure(e);
            }
            if (!gone)
                timer = window.setTimeout(refresh, 1300);
        }
        void refresh();
        return () => { gone = true; clearTimeout(timer); };
    }, [key, busy]);
    async function send(action, value = 0) {
        if (busy)
            return;
        setBusy(true);
        setMessage("");
        try {
            if (action === "link") {
                const linked = await post("/tv/link", { code: digits });
                controller = linked.controller;
                setKey(controller);
                return;
            }
            const body = { action, controller: key };
            if (action === "seek")
                body.position = value;
            if (action === "load" && media) {
                const single = list?.[target.position ?? 0]?.url || media.querySelector('source[type="video/mp4"]')?.src || media.currentSrc || media.src;
                body.paths = value && list ? list.map(item => pathFor(item.url)) : [pathFor(single)];
                body.index = value ? target.position || 0 : 0;
                body.position = Math.floor((media.currentTime || 0) * 1000);
            }
            const result = await post("/tv/control", body);
            if (action === "close") {
                forget();
                dispose();
                return;
            }
            if (action === "load" && media)
                pending = { media, revision: result.revision, src: media.currentSrc };
            setStatus(result);
        }
        catch (e) {
            failure(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("dialog", { class: "tv-remote", "aria-label": "SocialNet TV", ref: ref, onClose: dispose },
        h("div", null,
            h("header", null,
                h("strong", null, "SocialNet TV"),
                h("button", { type: "button", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C", class: "ghost", onClick: dispose }, "\u00D7")),
            !key ? h("form", { onSubmit: e => { e.preventDefault(); void send("link"); } },
                h("p", null,
                    "\u041E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 ",
                    h("b", null,
                        location.host,
                        "/tv"),
                    " \u043D\u0430 \u0442\u0435\u043B\u0435\u0432\u0438\u0437\u043E\u0440\u0435. \u0412\u0432\u0435\u0434\u0438\u0442\u0435 \u043A\u043E\u0434 \u0441 \u044D\u043A\u0440\u0430\u043D\u0430."),
                h("input", { "aria-label": "\u041A\u043E\u0434 \u0441 \u0442\u0435\u043B\u0435\u0432\u0438\u0437\u043E\u0440\u0430", inputMode: "numeric", autoComplete: "off", placeholder: "000000", maxLength: 6, value: digits, onInput: e => setDigits(e.currentTarget.value.replace(/\D/g, "").slice(0, 6)) }),
                h("button", { disabled: busy || digits.length !== 6 }, "\u041F\u043E\u0434\u043A\u043B\u044E\u0447\u0438\u0442\u044C"))
                : !status ? h("p", null, "\u041F\u0440\u043E\u0432\u0435\u0440\u044F\u0435\u043C \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435\u2026") : !status.confirmed ? h(Fragment, null,
                    h("p", null, "\u0421\u0432\u0435\u0440\u044C\u0442\u0435 \u0446\u0438\u0444\u0440\u044B \u0438 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u0435 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435 \u043F\u0443\u043B\u044C\u0442\u043E\u043C \u0442\u0435\u043B\u0435\u0432\u0438\u0437\u043E\u0440\u0430."),
                    h("strong", { class: "tv-challenge" }, status.challenge)) : h(Fragment, null,
                    h("p", null, status.title || "Телевизор подключён"),
                    status.count > 0 && h(Fragment, null,
                        h("small", null,
                            status.index + 1,
                            " \u0438\u0437 ",
                            status.count,
                            " \u00B7 ",
                            clock(drag ?? status.position),
                            " / ",
                            clock(status.duration)),
                        h("input", { type: "range", "aria-label": "\u041F\u0435\u0440\u0435\u043C\u043E\u0442\u043A\u0430 \u043D\u0430 \u0422\u0412", min: 0, max: status.duration, disabled: busy || waiting || !status.duration, value: drag ?? status.position, onInput: e => setDrag(+e.currentTarget.value), onChange: e => { void send("seek", +e.currentTarget.value); setDrag(null); } }),
                        h("div", { class: "tv-buttons" },
                            h("button", { class: "ghost", "aria-label": "\u041F\u0440\u0435\u0434\u044B\u0434\u0443\u0449\u0438\u0439", disabled: busy || waiting || !status.index, onClick: () => void send("previous") }, "\u276E"),
                            h("button", { disabled: busy || waiting, onClick: () => void send(status.state === "playing" ? "pause" : "play") }, status.state === "playing" ? "Пауза" : "Воспроизвести"),
                            h("button", { class: "ghost", "aria-label": "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0439", disabled: busy || waiting || status.index + 1 >= status.count, onClick: () => void send("next") }, "\u276F")),
                        status.state === "blocked" && h("p", null, "\u041D\u0430\u0436\u043C\u0438\u0442\u0435 \u041E\u041A \u043D\u0430 \u043F\u0443\u043B\u044C\u0442\u0435 \u0434\u043B\u044F \u0437\u0430\u043F\u0443\u0441\u043A\u0430."),
                        status.state === "error" && h("p", null, "\u0422\u0435\u043B\u0435\u0432\u0438\u0437\u043E\u0440 \u043D\u0435 \u0441\u043C\u043E\u0433 \u043E\u0442\u043A\u0440\u044B\u0442\u044C \u0444\u0430\u0439\u043B.")),
                    media ? h(Fragment, null,
                        h("button", { disabled: busy || waiting, onClick: () => void send("load") }, "\u041F\u0435\u0440\u0435\u0434\u0430\u0442\u044C \u043D\u0430 \u0422\u0412"),
                        list && list.length > 1 && h("button", { class: "ghost", disabled: busy || waiting, onClick: () => void send("load", 1) },
                            "\u0412\u0441\u044F \u043E\u0447\u0435\u0440\u0435\u0434\u044C \u00B7 ",
                            list.length))
                        : h("p", null, "\u0417\u0430\u043A\u0440\u043E\u0439\u0442\u0435 \u044D\u0442\u043E \u043E\u043A\u043D\u043E \u0438 \u0432\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u00AB\u041D\u0430 \u0422\u0412 \u043F\u043E \u043A\u043E\u0434\u0443\u00BB \u0432 \u043F\u043B\u0435\u0435\u0440\u0435.")),
            message && h("p", { role: "alert" }, message),
            key && h("button", { class: "ghost", disabled: busy, onClick: () => void send("close") }, "\u041E\u0442\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u0442\u0435\u043B\u0435\u0432\u0438\u0437\u043E\u0440")));
}
