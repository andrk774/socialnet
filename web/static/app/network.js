import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { services } from "./servicecatalog.js";
export const defaults = { name: "socialnet", mark: "S", palette: "blue", tagline: "", home: [], disabled: [] };
export const modules = ["dating", "market", "games", "spoken", "loyalty", "booking", "forms", "clips"];
export const choices = [...modules, "music", "videos", "photos", "studio", "communities", "hikes", "calls", "collections", "documents", "assistant", "live", "services"];
export function label(id) { return services.find(s => s.url === "/" + id)?.name ?? "Сервисы"; }
export function blocked(design, path) {
    const [first, second] = path.split("?")[0].slice(1).split("/");
    return design.disabled.includes(first === "services" ? second : first);
}
let current = defaults, revision = -1;
const watchers = new Set();
export function publishNetwork(data) {
    if (!data?.design || !Number.isInteger(data.revision) || data.revision < revision)
        return;
    current = data.design;
    revision = data.revision;
    document.documentElement.dataset.network = current.palette;
    document.title = current.name;
    watchers.forEach(fn => fn(current));
}
export function useNetwork() {
    const [value, setValue] = useState(current);
    useEffect(() => { watchers.add(setValue); setValue(current); return () => { watchers.delete(setValue); }; }, []);
    return value;
}
export function loadNetwork() {
    // A configuration error must not prevent login or offline access.
    void fetch("/api/v1/client-config", { cache: "no-store", credentials: "same-origin" })
        .then(async (r) => { if (r.ok)
        publishNetwork((await r.json()).network); }).catch(() => { });
}
export function NetworkHome({ design }) {
    if (!design.home.length && !design.tagline)
        return null;
    return h("section", { class: "network-home", "aria-label": "\u0411\u044B\u0441\u0442\u0440\u044B\u0439 \u0434\u043E\u0441\u0442\u0443\u043F" },
        design.tagline && h("strong", null, design.tagline),
        h("div", null, design.home.map(k => h("a", { href: "/" + k, key: k }, label(k)))));
}
