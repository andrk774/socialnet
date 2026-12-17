import { activeAnimations } from "./api.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { useLocale } from "./i18n.js";
import { useMe } from "./session.js";
export function Loader({ style = "ring", percent = null }) {
    if (style === "off")
        return null;
    const known = percent !== null;
    return h("span", { "aria-hidden": "true", class: `sn-load${known ? " is-measured" : ""}`, "data-style": style, style: known ? { "--loaded": percent + "%" } : undefined },
        h("i", null),
        h("i", null),
        h("i", null),
        h("i", null),
        h("i", null));
}
export function TransferMeter({ percent, style }) {
    const en = useLocale() === "en";
    return h("span", { class: "sn-transfer-meter", role: "progressbar", "aria-label": en ? "Download" : "Скачивание", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": percent ?? undefined },
        h(Loader, { style: style, percent: percent }),
        h("span", null, percent === null ? (en ? "Downloading…" : "Скачивание…") : percent + "%"));
}
export function MediaTransfer({ percent }) {
    const style = activeAnimations(useMe()).download;
    return h("div", { class: "mango-transfer" },
        h(TransferMeter, { percent: percent, style: style }));
}
// A download can outlive the originating page. Keep it in the signed-in shell
// and ignore updates from downloads started by a previous account.
export function DownloadTray({ style }) {
    const [rows, setRows] = useState([]);
    const en = useLocale() === "en";
    useEffect(() => {
        const timers = new Set();
        function receive(e) {
            const item = e.detail;
            setRows(rows => item.state === "start" ? [...rows, item] : rows.map(row => row.id === item.id ? item : row));
            if (item.state === "sent" || item.state === "error") {
                const timer = window.setTimeout(() => {
                    setRows(rows => rows.filter(row => row.id !== item.id));
                    timers.delete(timer);
                }, item.state === "error" ? 4200 : 2300);
                timers.add(timer);
            }
        }
        window.addEventListener("sn-file-transfer", receive);
        return () => {
            window.removeEventListener("sn-file-transfer", receive);
            timers.forEach(t => clearTimeout(t));
        };
    }, []);
    if (!rows.length)
        return null;
    return h("aside", { class: "sn-transfer-tray", "data-style": style, "aria-label": en ? "Downloads" : "Скачивания" }, rows.slice(-3).map(item => h("div", { key: item.id, class: "sn-transfer-item", "data-state": item.state },
        h("span", { class: "sn-transfer-name", title: item.name }, item.name),
        item.state === "sent" || item.state === "error"
            ? h("span", { role: "status" }, item.state === "sent" ? (en ? "✓ Sent to browser" : "✓ Передано браузеру") : (en ? "Download failed" : "Не удалось скачать"))
            : h(TransferMeter, { style: style, percent: item.percent }))));
}
