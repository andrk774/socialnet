import { h } from "../vendor/preact/index.js";
import { useState, useRef, useEffect } from "../vendor/preact/hooks.js";
import { del, post } from "./api.js";
import { ErrorLine } from "./ui.js";
import { Icon } from "./shellparts.js";
export function NotificationActions({ id, onChanged }) {
    const [busy, setBusy] = useState(false), [error, setError] = useState(null), [note, setNote] = useState("");
    const menu = useRef(null), panel = useRef(null);
    useEffect(() => {
        const details = menu.current, box = panel.current;
        if (!details || !box || !box.showPopover)
            return;
        box.setAttribute("popover", "manual");
        function place() {
            if (!details?.open || !box)
                return;
            const anchor = details.querySelector("summary").getBoundingClientRect(), height = box.getBoundingClientRect().height, width = box.getBoundingClientRect().width;
            box.style.left = Math.max(8, Math.min(innerWidth - width - 8, anchor.right - width)) + "px";
            box.style.top = Math.max(8, Math.min(innerHeight - height - 8, anchor.bottom + height + 8 > innerHeight ? anchor.top - height - 6 : anchor.bottom + 6)) + "px";
        }
        function toggle() { if (!box)
            return; if (details?.open) {
            box.showPopover();
            place();
        }
        else if (box.matches(":popover-open"))
            box.hidePopover(); }
        details.addEventListener("toggle", toggle);
        window.addEventListener("resize", place);
        window.addEventListener("scroll", place, true);
        return () => { details.removeEventListener("toggle", toggle); window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); if (box.matches(":popover-open"))
            box.hidePopover(); };
    }, []);
    useEffect(() => { const close = (e) => { if (!menu.current?.open)
        return; if (e instanceof KeyboardEvent) {
        if (e.key !== "Escape")
            return;
        menu.current.open = false;
        menu.current.querySelector("summary")?.focus();
    }
    else if (e.target instanceof Node && !menu.current.contains(e.target))
        menu.current.open = false; }; document.addEventListener("pointerdown", close); document.addEventListener("keydown", close); return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); }; }, []);
    async function act(remove) { if (busy)
        return; setBusy(true); setError(null); try {
        if (remove)
            await del(`/notifications/${id}`);
        else
            await post(`/notifications/${id}/mute`);
        setNote(remove ? "Уведомление убрано" : "Уведомления этого типа отключены");
        if (menu.current)
            menu.current.open = false;
        onChanged();
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    return h("div", { class: "notification-actions" },
        h("details", { ref: menu },
            h("summary", { "aria-label": "\u0414\u0435\u0439\u0441\u0442\u0432\u0438\u044F \u0441 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u0435\u043C" }, "\u2022\u2022\u2022"),
            h("div", { ref: panel, class: "notification-action-list" },
                h("a", { href: "/settings?tab=notifications" },
                    h(Icon, { name: "settings" }),
                    "\u041D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F"),
                h("button", { disabled: busy, onClick: () => void act(false) },
                    h(Icon, { name: "bell" }),
                    "\u041D\u0435 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u044F\u0442\u044C \u043E\u0431 \u044D\u0442\u043E\u043C \u0442\u0438\u043F\u0435"),
                h("button", { disabled: busy, onClick: () => void act(true) },
                    h(Icon, { name: "trash" }),
                    "\u0423\u0431\u0440\u0430\u0442\u044C \u0438\u0437 \u0441\u043F\u0438\u0441\u043A\u0430"))),
        h(ErrorLine, { error: error }),
        note && h("small", { role: "status" }, note));
}
