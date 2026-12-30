import { ActionMenu } from "./creator-surfaces.js";
import { tr } from "./i18n.js";
import { h } from "../vendor/preact/index.js";
import { useState, useRef } from "../vendor/preact/hooks.js";
import { del, post } from "./api.js";
import { ErrorLine } from "./ui.js";
import { Icon } from "./shellparts.js";
export function NotificationActions({ id, onChanged }) {
    const [busy, setBusy] = useState(false), [error, setError] = useState(null), [note, setNote] = useState("");
    const menu = useRef(null);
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
        h(ActionMenu, { menuRef: menu },
            h("summary", { "aria-label": tr("Действия с уведомлением") }, "\u2022\u2022\u2022"),
            h("div", { class: "notification-action-list" },
                h("a", { href: "/settings?tab=notifications" },
                    h(Icon, { name: "settings" }),
                    tr("Настроить уведомления")),
                h("button", { disabled: busy, onClick: () => void act(false) },
                    h(Icon, { name: "bell" }),
                    tr("Не уведомлять об этом типе")),
                h("button", { disabled: busy, onClick: () => void act(true) },
                    h(Icon, { name: "trash" }),
                    tr("Убрать из списка")))),
        h(ErrorLine, { error: error }),
        note && h("small", { role: "status" }, tr(note)));
}
