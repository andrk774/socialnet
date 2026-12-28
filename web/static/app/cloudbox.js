import { h } from "../vendor/preact/index.js";
import { useState, useEffect, useLayoutEffect, useRef } from "../vendor/preact/hooks.js";
import { cloudBoxLink, cloudBoxURL, startCloudBoxChat } from "./cloudbox-chat.js";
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
export function CloudBoxPicker({ base, draft, limit, apply, disabled, onPhoto, chat }) {
    const direct = chat && base.href === cloudBoxURL;
    const cancel = useRef();
    useLayoutEffect(() => () => cancel.current?.(), [base.href, chat]);
    const latest = useRef({ draft, limit, apply, disabled });
    latest.current = { draft, limit, apply, disabled };
    function pickShare() {
        cancel.current?.();
        setNotice("");
        cancel.current = startCloudBoxChat(link => {
            const current = latest.current;
            if (current.disabled)
                return false;
            const text = current.draft ? current.draft + "\n" + link : link;
            if (text.length > current.limit) {
                setValue(link);
                return false;
            }
            current.apply(text);
            return true;
        }, reason => setNotice(reason === "expired"
            ? en ? "Selection expired. Open CloudBox again." : "Время выбора истекло. Откройте CloudBox ещё раз."
            : en ? "Allow pop-ups or paste a sharing link below." : "Разрешите всплывающие окна или вставьте ссылку ниже."));
    }
    const en = useLocale() === "en";
    const [value, setValue] = useState("");
    const popup = useRef(null);
    const [notice, setNotice] = useState("");
    function pick() {
        setNotice("");
        popup.current = window.open(new URL("/#/gallery?picker=socialnet", base.href).href, "_blank");
        if (!popup.current)
            setNotice(en ? "Allow pop-ups for CloudBox." : "Разрешите всплывающие окна для CloudBox.");
    }
    useEffect(() => {
        if (!onPhoto)
            return;
        function receive(e) {
            if (!popup.current || e.source !== popup.current || e.origin !== base.origin || e.data?.type !== "mango:cloudbox-photo")
                return;
            const image = e.data.file;
            if (!(image instanceof File) || image.type !== "image/jpeg" || !image.size || image.size > 8 * 1024 * 1024) {
                setNotice(en ? "Select a JPEG up to 8 MiB." : "Выберите JPEG до 8 МиБ.");
                return;
            }
            const source = popup.current;
            if (disabled || !onPhoto?.(image)) {
                setNotice(en ? "Check the attachment limit and retry." : "Проверьте лимит вложений и повторите попытку.");
                return;
            }
            popup.current = null;
            source.postMessage({ type: "mango:cloudbox-accepted" }, e.origin);
        }
        window.addEventListener("message", receive);
        return () => window.removeEventListener("message", receive);
    }, [onPhoto, base.origin, disabled, en]);
    const url = direct ? cloudBoxLink(value.trim()) : cloudBoxShare(base, value);
    const next = (draft ? draft + "\n" : "") + (url ?? "");
    const tooLong = next.length > limit;
    return h("section", { class: "cloudbox-picker" },
        direct && h("div", null,
            h("button", { type: "button", class: "primary", disabled: disabled, onClick: pickShare }, en ? "Choose a file or folder" : "Выбрать файл или папку"),
            h("p", null, en ? "Select or upload a file in CloudBox, then choose Share. Set a password or expiration date before adding the link." : "Выберите или загрузите файл в CloudBox и нажмите «Поделиться». При желании задайте пароль и срок действия ссылки."),
            h("p", { class: "muted" }, en ? "Manage access, QR codes and downloads in CloudBox. Send passwords separately." : "В CloudBox можно получить QR-код, проверить скачивания и отозвать доступ. Пароль передайте отдельно.")),
        onPhoto && h("button", { type: "button", disabled: disabled, onClick: pick }, en ? "Select a photo from CloudBox" : "Выбрать фото из CloudBox"),
        onPhoto && h("small", { class: "muted" }, en ? "If the windows are isolated, download a JPEG copy and drop it into your post." : "Если браузер разделяет окна, скачайте копию JPEG и перетащите её в запись."),
        notice && h("small", { role: "alert" }, notice),
        (!direct || notice) && h("a", { href: base.href, target: "_blank", rel: "noopener noreferrer", class: "link" },
            en ? "Open CloudBox" : "Открыть CloudBox",
            " \u2197"),
        !direct && h("p", null, en ? "Copy a sharing link for a file or folder. Check access and expiry in CloudBox before sharing. Anyone who sees the link may be able to forward it." : "Скопируйте ссылку для общего доступа к файлу или папке. Проверьте права и срок действия в CloudBox. Читатели смогут переслать ссылку другим."),
        h("label", null,
            en ? "CloudBox sharing link" : "Ссылка для доступа из CloudBox",
            h("input", { type: "url", value: value, placeholder: base.origin + (direct ? "/s/…" : "/…"), autoComplete: "off", spellcheck: false, onKeyDown: e => { if (e.key === "Enter")
                    e.preventDefault(); }, onInput: e => setValue(e.currentTarget.value) })),
        value.trim() && !url && h("small", { role: "alert" }, direct ? (en ? "Paste a CloudBox /s/ sharing link." : "Вставьте ссылку для доступа из CloudBox с путём /s/.") : en ? "Paste a link from the connected CloudBox service, up to 508 characters." : "Вставьте ссылку из подключённого CloudBox длиной до 508 символов."),
        url && tooLong && h("small", { role: "alert" }, en ? "Shorten your draft to fit the link." : "Сократите черновик, чтобы добавить ссылку."),
        direct ? h("p", { class: "muted" }, en ? "Only a link goes into your draft. Anyone with the link can forward it." : "В черновик добавится только ссылка. Получатели смогут её переслать.") : h("p", { class: "muted" }, en ? "Only the link will be added to the draft. Access permissions stay unchanged." : "В черновик добавится только ссылка. Права доступа останутся прежними."),
        h("button", { type: "button", class: direct ? "ghost" : "primary", disabled: !url || tooLong || disabled, onClick: () => { if (url && !tooLong && !disabled)
                apply(next); } }, en ? "Add link to draft" : "Добавить ссылку в черновик"));
}
