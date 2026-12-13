import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { ChatDialog } from "./chatdialog.js";
import { ChatExtensions } from "./chatextensions.js";
import { CallRoomsCard } from "./conference.js";
import { Icon } from "./shellparts.js";
import { MessageTrash } from "./message-trash.js";
import { translate as t } from "./i18n.js";
export function ChatTools({ id, group, restore }) {
    const [panel, setPanel] = useState(null);
    const topics = group ? "Темы и отложенные сообщения" : "Отложенные сообщения";
    return h("div", { class: "chat-tools" },
        h("button", { type: "button", class: "icon-btn", "aria-label": "\u041C\u0435\u043D\u044E \u0431\u0435\u0441\u0435\u0434\u044B", "aria-haspopup": "dialog", "aria-expanded": panel !== null, onClick: () => setPanel("menu") },
            h("svg", { width: "24", height: "24", viewBox: "0 0 24 24", fill: "currentColor", "aria-hidden": "true" },
                h("circle", { cx: "5", cy: "12", r: "2" }),
                h("circle", { cx: "12", cy: "12", r: "2" }),
                h("circle", { cx: "19", cy: "12", r: "2" }))),
        panel && h(ChatDialog, { title: panel === "trash" ? t("trash.title") : panel === "menu" ? "Возможности беседы" : panel === "room" ? "Комната звонка" : topics, close: () => setPanel(null), back: panel !== "menu" ? () => setPanel("menu") : undefined }, panel === "menu" ? h("div", { class: "chat-tool-options" },
            h("button", { type: "button", onClick: () => setPanel("room") },
                h("span", { class: "chat-tool-symbol" },
                    h(Icon, { name: "phone" })),
                h("span", null,
                    h("strong", null, "\u041A\u043E\u043C\u043D\u0430\u0442\u0430 \u0437\u0432\u043E\u043D\u043A\u0430"),
                    h("small", null, "\u0421\u043E\u0437\u0432\u043E\u043D, \u044D\u043A\u0440\u0430\u043D \u0438 \u0441\u043E\u0432\u043C\u0435\u0441\u0442\u043D\u043E\u0435 \u0432\u0438\u0434\u0435\u043E")),
                h("span", { "aria-hidden": "true" }, "\u203A")),
            h("button", { type: "button", onClick: () => setPanel("topics") },
                h("span", { class: "chat-tool-symbol" },
                    h(Icon, { name: "clock" })),
                h("span", null,
                    h("strong", null, topics),
                    h("small", null, group ? "Обсуждения и отправка в нужное время" : "Подготовьте сообщение заранее")),
                h("span", { "aria-hidden": "true" }, "\u203A")),
            h("button", { type: "button", onClick: () => setPanel("trash") },
                h("span", { class: "chat-tool-symbol" },
                    h(Icon, { name: "trash" })),
                h("strong", null, t("trash.title")),
                h("span", { "aria-hidden": "true" }, "\u203A"))) : panel === "trash" ? h(MessageTrash, { id: id, restore: restore }) : panel === "room" ? h(CallRoomsCard, { conversationID: id }) : h(ChatExtensions, { id: id, group: group })));
}
