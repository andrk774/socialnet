import { post } from "./api.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
export function MiniRuntime({ url, name, hosted = false }) {
    const [source, setSource] = useState(url), [opening, setOpening] = useState(false), [launchError, setLaunchError] = useState(""), [running, setRunning] = useState(false), [ready, setReady] = useState(false);
    const frame = useRef(null);
    useEffect(() => { if (!running)
        return; const receive = (e) => { if (!frame.current || e.source !== frame.current.contentWindow || e.origin !== "null")
        return; const d = e.data; if (!d || d.channel !== "socialnet-mini-v1" || typeof d.id !== "string" || d.id.length > 100)
        return; let result; let error; if (d.method === "ready") {
        setReady(true);
        result = { ok: true };
    }
    else if (d.method === "environment") {
        result = { platform: "web", locale: navigator.language, theme: document.documentElement.dataset.theme || "system", version: 1 };
    }
    else {
        error = "unsupported_method";
    } frame.current.contentWindow?.postMessage({ channel: "socialnet-mini-v1", id: d.id, result, error }, "*"); }; window.addEventListener("message", receive); return () => window.removeEventListener("message", receive); }, [running]);
    return h("div", null,
        launchError && h("p", { class: "sn-mini-notice", role: "alert" }, launchError),
        !running ? h(Fragment, null,
            h("p", null, hosted ? "Код запускается в изолированном окне без доступа к аккаунту. Приложение может загружать библиотеки и обращаться к внешним API по HTTPS." : "Приложение стороннего разработчика запускается в изолированном окне. Доступ к вашему аккаунту автоматически не предоставляется."),
            h("button", { type: "button", class: "primary", disabled: opening, onClick: async () => { if (opening)
                    return; setOpening(true); setLaunchError(""); try {
                    if (hosted) {
                        const r = await post(url, {});
                        setSource(r.url);
                    }
                    setReady(false);
                    setRunning(true);
                }
                catch {
                    setLaunchError("Не удалось открыть приложение. Повторите попытку.");
                }
                finally {
                    setOpening(false);
                } } }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0432\u043D\u0443\u0442\u0440\u0438 socialnet")) : h(Fragment, null,
            h("div", { class: "row sn-mini-notice" },
                h("span", { class: "muted", role: "status", "aria-atomic": "true" }, ready ? "Приложение подключено" : "Окно приложения открыто"),
                h("button", { type: "button", onClick: () => setRunning(false) }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435")),
            h("iframe", { ref: frame, class: "mini-runtime", src: source, title: name, sandbox: "allow-scripts allow-forms", referrerPolicy: "no-referrer" })),
        !hosted && h(Fragment, null,
            h("p", null,
                h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043D\u0430 \u0441\u0430\u0439\u0442\u0435 \u0440\u0430\u0437\u0440\u0430\u0431\u043E\u0442\u0447\u0438\u043A\u0430 \u2197")),
            h("p", { class: "muted" }, "\u0415\u0441\u043B\u0438 \u0440\u0430\u0437\u0440\u0430\u0431\u043E\u0442\u0447\u0438\u043A \u0437\u0430\u043F\u0440\u0435\u0449\u0430\u0435\u0442 \u0432\u0441\u0442\u0440\u0430\u0438\u0432\u0430\u043D\u0438\u0435, \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0439\u0442\u0435 \u0432\u043D\u0435\u0448\u043D\u044E\u044E \u0441\u0441\u044B\u043B\u043A\u0443.")));
}
