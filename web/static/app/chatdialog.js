import { h } from "../vendor/preact/index.js";
import { useEffect, useRef } from "../vendor/preact/hooks.js";
import { Icon } from "./shellparts.js";
export function useChatDesign() {
    useEffect(() => {
        for (const id of ["chat-design", "chat-workspace"]) {
            if (document.getElementById(id))
                continue;
            const link = document.createElement("link");
            link.id = id;
            link.rel = "stylesheet";
            link.href = `/static/${id}.css`;
            document.head.append(link);
        }
    }, []);
}
export function ChatDialog({ title, close, back, children }) {
    const dialog = useRef(null);
    useChatDesign();
    useEffect(() => { const previous = document.activeElement; dialog.current?.showModal(); return () => { dialog.current?.close(); if (previous?.isConnected)
        previous.focus(); }; }, []);
    return h("dialog", { ref: dialog, class: "chat-dialog", "aria-label": title, onCancel: e => { e.preventDefault(); close(); } },
        h("header", { class: "chat-dialog-head" },
            back && h("button", { type: "button", class: "icon-btn", "aria-label": "\u041D\u0430\u0437\u0430\u0434 \u043A \u043C\u0435\u043D\u044E \u0431\u0435\u0441\u0435\u0434\u044B", onClick: back }, "\u2190"),
            h("h2", null, title),
            h("button", { type: "button", class: "icon-btn", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u043E\u043A\u043D\u043E", onClick: close },
                h(Icon, { name: "close" }))),
        h("div", { class: "chat-dialog-body" }, children));
}
