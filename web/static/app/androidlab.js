import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get } from "./api.js";
import { StoreIcon } from "./storeparts.js";
export const androidLabService = { url: "/android-lab", name: "Android-лаборатория", category: "Инструменты", icon: "phone", color: "#247b61", text: "Экран телефона, управление, установка APK и проверка приложений" };
export function useAndroidLab() {
    const [url, setURL] = useState("");
    const [status, setStatus] = useState({ ready: false, loginRequired: false });
    const probe = useRef(null);
    useEffect(() => {
        const controller = new AbortController();
        void get("/auth/providers", controller.signal).then(data => {
            if (controller.signal.aborted || !data.android_lab_url)
                return;
            try {
                const u = new URL(data.android_lab_url);
                if (u.protocol === "https:" && !u.username && !u.password && !u.search && !u.hash && u.pathname === "/lab")
                    setURL(u.href);
            }
            catch { }
        }).catch(() => { });
        return () => controller.abort();
    }, []);
    useEffect(() => {
        if (!url)
            return;
        let last = 0;
        const receive = (event) => {
            if (event.origin !== new URL(url).origin || event.source !== probe.current?.contentWindow || event.data?.type !== "mango-android-lab")
                return;
            last = Date.now();
            setStatus({ ready: event.data.ready === true, loginRequired: event.data.loginRequired === true });
        };
        const timer = setInterval(() => { if (Date.now() - last > 15000)
            setStatus({ ready: false, loginRequired: false }); }, 5000);
        window.addEventListener("message", receive);
        return () => { clearInterval(timer); window.removeEventListener("message", receive); };
    }, [url]);
    const monitor = url ? h("iframe", { ref: probe, class: "android-lab-probe", hidden: true, title: "\u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u044F Android-\u043B\u0430\u0431\u043E\u0440\u0430\u0442\u043E\u0440\u0438\u0438", src: `${url}/integration?parent=${encodeURIComponent(location.origin)}`, sandbox: "allow-scripts allow-same-origin", referrerPolicy: "no-referrer" }) : null;
    return { ...status, url, monitor };
}
export function AndroidLabPanel({ lab }) {
    return h("section", { class: "android-lab" },
        h("header", { class: "android-lab-heading" },
            h(StoreIcon, { name: "phone", color: "#247b61" }),
            h("div", null,
                h("h1", null, "Android-\u043B\u0430\u0431\u043E\u0440\u0430\u0442\u043E\u0440\u0438\u044F"),
                h("p", null, "\u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0439 \u043D\u0430 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0451\u043D\u043D\u043E\u043C \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435")),
            h("span", { class: lab.ready ? "android-lab-online" : "", role: "status" }, lab.ready ? "Подключено" : "Недоступна")),
        lab.ready && lab.url ? h("iframe", { class: "android-lab-frame", title: "Android-\u043B\u0430\u0431\u043E\u0440\u0430\u0442\u043E\u0440\u0438\u044F Mango", src: `${lab.url}?embed=${encodeURIComponent(location.origin)}`, sandbox: "allow-scripts allow-same-origin allow-forms allow-modals allow-downloads", referrerPolicy: "no-referrer" }) :
            h("div", { class: "store-empty" },
                h("h2", null, "\u041B\u0430\u0431\u043E\u0440\u0430\u0442\u043E\u0440\u0438\u044F \u043F\u043E\u043A\u0430 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430"),
                h("p", null, lab.loginRequired ? "Войдите в Mango с учётной записью, у которой есть доступ к лаборатории." : "Проверьте подключение экосистемы, настройку лаборатории и доступность агента с Android-устройством."),
                lab.loginRequired && lab.url && h("a", { class: "store-primary", href: new URL("/login?next=/lab", lab.url).href, target: "_blank", rel: "noopener noreferrer" }, "\u0412\u043E\u0439\u0442\u0438 \u0432 Mango")));
}
