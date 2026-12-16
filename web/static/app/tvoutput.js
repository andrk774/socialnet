import { showTV } from "./tvremote.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
// The browser owns device discovery, permission prompts and the active media element.
export function TvOutput({ element, queue, position }) {
    const [connected, setConnected] = useState(false);
    const [waiting, setWaiting] = useState(false);
    const [notice, setNotice] = useState("");
    const media = element();
    const [available, setAvailable] = useState(false);
    useEffect(() => {
        const remote = media?.remote;
        const refresh = () => setConnected(remote?.state === "connected" || !!media?.webkitCurrentPlaybackTargetIsWireless);
        let ended = false, watch;
        const apple = (e) => setAvailable(e.availability === "available");
        media?.addEventListener("webkitplaybacktargetavailabilitychanged", apple);
        media?.addEventListener("webkitcurrentplaybacktargetiswirelesschanged", refresh);
        remote?.watchAvailability?.(v => { if (!ended)
            setAvailable(v); }).then(id => {
            if (ended)
                void remote.cancelWatchAvailability(id).catch(() => { });
            else
                watch = id;
        }).catch(() => { });
        refresh();
        remote?.addEventListener("connect", refresh);
        remote?.addEventListener("disconnect", refresh);
        return () => {
            ended = true;
            media?.removeEventListener("webkitplaybacktargetavailabilitychanged", apple);
            media?.removeEventListener("webkitcurrentplaybacktargetiswirelesschanged", refresh);
            if (watch !== undefined)
                void remote?.cancelWatchAvailability(watch).catch(() => { });
            remote?.removeEventListener("connect", refresh);
            remote?.removeEventListener("disconnect", refresh);
        };
    }, [media]);
    async function choose() {
        const target = element();
        if (!target) {
            setNotice("Сначала запустите воспроизведение.");
            return;
        }
        if (media?.webkitShowPlaybackTargetPicker && !target.disableRemotePlayback) {
            try {
                setNotice("");
                media.webkitShowPlaybackTargetPicker();
            }
            catch {
                setNotice("Откройте AirPlay в Пункте управления.");
            }
            return;
        }
        if (!target.remote?.prompt || target.disableRemotePlayback) {
            setNotice("В этом браузере используйте трансляцию вкладки или показ экрана телефона (Miracast, Smart View). При показе экрана видны и уведомления.");
            return;
        }
        setWaiting(true);
        setNotice("");
        try {
            // Invoke synchronously from the click while user activation is still available.
            await target.remote.prompt();
            setConnected(target.remote.state === "connected");
        }
        catch (e) {
            const name = e instanceof DOMException ? e.name : "";
            if (name !== "NotAllowedError" && name !== "AbortError")
                setNotice(name === "NotFoundError"
                    ? "Устройств нет. Проверьте, что телевизор и телефон или компьютер в одной сети Wi-Fi."
                    : "Для этого файла трансляция недоступна. Можно включить показ экрана устройства.");
        }
        finally {
            setWaiting(false);
        }
    }
    return h(Fragment, null,
        h("button", { type: "button", class: "tv-output", disabled: waiting, "aria-pressed": connected, onClick: () => void choose() },
            h("svg", { viewBox: "0 0 24 24", width: "22", height: "22", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "aria-hidden": "true" },
                h("path", { d: "M3 8V5q0-1 1-1h16q1 0 1 1v13q0 1-1 1h-6M3 12a8 8 0 0 1 8 8M3 16a4 4 0 0 1 4 4M3 20h.1" }),
                connected && h("path", { d: "m10 10 2 2 4-4" })),
            h("span", null, connected ? "Управлять трансляцией" : media?.webkitShowPlaybackTargetPicker ? "На телевизор · AirPlay" : "На телевизор")),
        h("button", { type: "button", class: "ghost tv-code", onClick: () => showTV({ element, queue, position }) }, "\u041D\u0430 \u0422\u0412 \u043F\u043E \u043A\u043E\u0434\u0443"),
        available && !connected && h("small", null, "\u041D\u0430\u0439\u0434\u0435\u043D\u043E \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u043E \u0434\u043B\u044F \u0442\u0440\u0430\u043D\u0441\u043B\u044F\u0446\u0438\u0438"),
        notice && h("p", { class: "tv-output-note", role: "status" }, notice));
}
