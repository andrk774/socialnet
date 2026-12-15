import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get } from "./api.js";
import { useLoad } from "./ui.js";
import { useLocale } from "./i18n.js";
// Resolve the operator-configured installation only. The forms inbox belongs
// to the operator and must never be used as a personal file picker.
export function useCloudBox() {
    return useLoad(async () => {
        const data = await get("/auth/providers");
        const service = data.services?.find(s => s.id === "cloudbox");
        if (!service)
            return null;
        const base = new URL(service.url);
        return base.protocol === "https:" && !base.username && !base.password && !base.search && !base.hash ? base : null;
    }, []).data;
}
export function cloudBoxShare(base, value) {
    const raw = value.trim();
    if (!/^https:\/\//i.test(raw) || /[\s\\<>"']/u.test(raw))
        return null;
    try {
        const url = new URL(raw);
        const root = base.pathname.replace(/\/+$/, "");
        if (url.origin !== base.origin || url.username || url.password || !url.pathname.startsWith(root + "/"))
            return null;
        const path = url.pathname.slice(root.length);
        // Accept paths and client-side routes. Never include sign-in callbacks,
        // session parameters, or the storage home as a shared file.
        if (path === "/" && (!url.hash.startsWith("#/") || url.hash.length <= 2))
            return null;
        // RichText accepts up to 500 characters after the scheme and removes
        // trailing punctuation. Never insert a URL that would open truncated.
        if (url.href.length > "https://".length + 500 || /[.,!?)]+$/.test(url.href))
            return null;
        const decoded = decodeURIComponent(path + url.search + url.hash);
        if (/(?:^|\/)(?:login|oauth|auth|logout|callback|reset-password)(?:[/?#]|$)|[?&#](?:code|token|access_token|refresh_token|id_token|password|session)=/i.test(decoded))
            return null;
        return url.href;
    }
    catch {
        return null;
    }
}
export function CloudBoxPicker({ base, draft, limit, apply, disabled }) {
    const en = useLocale() === "en";
    const [value, setValue] = useState("");
    const url = cloudBoxShare(base, value);
    const next = (draft ? draft + "\n" : "") + (url ?? "");
    const tooLong = next.length > limit;
    return h("section", { class: "cloudbox-picker" },
        h("a", { href: base.href, target: "_blank", rel: "noopener noreferrer", class: "link" },
            en ? "Open CloudBox" : "Открыть CloudBox",
            " \u2197"),
        h("p", null, en ? "Copy a sharing link for a file or folder. Check access and expiry in CloudBox before sharing. Anyone who sees the link may be able to forward it." : "Скопируйте ссылку для общего доступа к файлу или папке. Проверьте права и срок действия в CloudBox. Читатели смогут переслать ссылку другим."),
        h("label", null,
            en ? "CloudBox sharing link" : "Ссылка для доступа из CloudBox",
            h("input", { type: "url", value: value, placeholder: base.origin + "/…", autoComplete: "off", spellcheck: false, onKeyDown: e => { if (e.key === "Enter")
                    e.preventDefault(); }, onInput: e => setValue(e.currentTarget.value) })),
        value.trim() && !url && h("small", { role: "alert" }, en ? "Paste a link from the connected CloudBox service, up to 508 characters." : "Вставьте ссылку из подключённого CloudBox длиной до 508 символов."),
        url && tooLong && h("small", { role: "alert" }, en ? "Shorten your draft to fit the link." : "Сократите черновик, чтобы добавить ссылку."),
        h("p", { class: "muted" }, en ? "Only the link will be added to the draft. Access permissions stay unchanged." : "В черновик добавится только ссылка. Права доступа останутся прежними."),
        h("button", { type: "button", class: "primary", disabled: !url || tooLong || disabled, onClick: () => { if (url && !tooLong && !disabled)
                apply(next); } }, en ? "Add link to draft" : "Добавить ссылку в черновик"));
}
