import { GalleryImage } from "./gallerymotion.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { fullName } from "./api.js";
import { Avatar, Time } from "./ui.js";
export function ChatPhoto({ photo, ...context }) {
    const [open, setOpen] = useState(false);
    return h(Fragment, null,
        h("button", { type: "button", class: "chat-photo", "aria-label": "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0444\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u044E", "aria-haspopup": "dialog", onClick: () => setOpen(true) },
            h("img", { src: photo.thumb_url || photo.url, alt: "\u0424\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u044F \u0432 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0438", loading: "lazy" })),
        open && h(ChatPhotoViewer, { ...context, initialIndex: Math.max(0, context.photos.indexOf(photo)), close: () => setOpen(false) }));
}
function ChatPhotoViewer({ photos, message, sender, onReply, initialIndex, close }) {
    const dialog = useRef(null);
    const [index, setIndex] = useState(initialIndex);
    const [zoom, setZoom] = useState(false);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const move = (step) => { setIndex(i => (i + step + photos.length) % photos.length); setZoom(false); setFailed(false); };
    useEffect(() => {
        const el = dialog.current;
        const previous = document.activeElement;
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        el.showModal();
        return () => { el.close(); document.body.style.overflow = overflow; if (previous?.isConnected)
            previous.focus({ preventScroll: true }); };
    }, []);
    return h("dialog", { ref: dialog, class: "library-viewer detailed-viewer chat-photo-viewer", "aria-label": "\u041F\u0440\u043E\u0441\u043C\u043E\u0442\u0440 \u0444\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u0438", onCancel: e => { e.preventDefault(); close(); }, onClick: e => { if (e.target === e.currentTarget)
            close(); }, onKeyDown: e => {
            if (e.key === "ArrowLeft") {
                e.preventDefault();
                move(-1);
            }
            if (e.key === "ArrowRight") {
                e.preventDefault();
                move(1);
            }
        } },
        h("button", { type: "button", class: "photo-view-close", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440", onClick: close, autoFocus: true }, "\u00D7"),
        h("div", { class: "photo-view-media" },
            h("div", { class: `photo-view-image${zoom ? " is-zoomed" : ""}` },
                failed ? h("div", { class: "chat-photo-error", role: "alert" },
                    h("p", null, "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0444\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u044E."),
                    h("button", { type: "button", onClick: () => { setAttempt(n => n + 1); setFailed(false); } }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0443")) : h(GalleryImage, { step: move, key: attempt, photos: photos, index: index, zoom: zoom, label: `Фотография ${index + 1} из ${photos.length}`, failed: () => setFailed(true) }),
                photos.length > 1 && h(Fragment, null,
                    h("button", { type: "button", class: "photo-view-prev", "aria-label": "\u041F\u0440\u0435\u0434\u044B\u0434\u0443\u0449\u0430\u044F \u0444\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u044F", onClick: () => move(-1) }, "\u2039"),
                    h("button", { type: "button", class: "photo-view-next", "aria-label": "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0430\u044F \u0444\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u044F", onClick: () => move(1) }, "\u203A"))),
            h("footer", { class: "photo-view-footer" },
                h("span", { "aria-live": "polite" },
                    "\u0424\u043E\u0442\u043E \u0438\u0437 \u043F\u0435\u0440\u0435\u043F\u0438\u0441\u043A\u0438 \u00B7 ",
                    index + 1,
                    " \u0438\u0437 ",
                    photos.length),
                h("button", { type: "button", "aria-pressed": zoom, onClick: () => setZoom(!zoom), disabled: failed }, zoom ? "Вписать в экран" : "Увеличить"),
                h("a", { href: photos[index].url, target: "_blank", rel: "noopener noreferrer", "data-external": true }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043E\u0440\u0438\u0433\u0438\u043D\u0430\u043B \u2197"))),
        h("aside", { class: "photo-view-details" },
            h("header", null,
                sender && h(Avatar, { user: sender, size: 48 }),
                h("div", null,
                    sender ? h("a", { href: `/u/${sender.username}` }, fullName(sender)) : h("strong", null,
                        "\u0423\u0447\u0430\u0441\u0442\u043D\u0438\u043A #",
                        message.sender_id),
                    h("br", null),
                    h(Time, { iso: message.created_at }))),
            message.body && h("p", { class: "chat-photo-caption" }, message.body),
            h("div", { class: "chat-photo-context" },
                h("strong", null, "\u0424\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u044F \u0438\u0437 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F"),
                h("p", null, "\u041E\u0442\u0432\u0435\u0442 \u043F\u043E\u044F\u0432\u0438\u0442\u0441\u044F \u0432 \u044D\u0442\u043E\u0439 \u043F\u0435\u0440\u0435\u043F\u0438\u0441\u043A\u0435.")),
            h("div", { class: "chat-photo-reply" },
                h("button", { type: "button", onClick: () => { close(); onReply(); } }, "\u041E\u0442\u0432\u0435\u0442\u0438\u0442\u044C \u043D\u0430 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435"))));
}
