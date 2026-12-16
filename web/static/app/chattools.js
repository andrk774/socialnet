import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { ChatDialog } from "./chatdialog.js";
import { ChatExtensions } from "./chatextensions.js";
import { CallRoomsCard } from "./conference.js";
import { Icon } from "./shellparts.js";
import { MessageTrash } from "./message-trash.js";
import { translate as t } from "./i18n.js";
import { BusinessSettings, ChannelPanel } from "./chatworkspace.js";
export function ChatTools({ id, group, sync, insertTemplate, restore, role, encrypted, event, changed, translation }) {
    const [panel, setPanel] = useState(null);
    const topics = group ? "Темы и отложенные сообщения" : "Отложенные сообщения";
    return h("div", { class: "chat-tools" },
        h("button", { type: "button", class: "icon-btn", "aria-label": "\u041C\u0435\u043D\u044E \u0431\u0435\u0441\u0435\u0434\u044B", "aria-haspopup": "dialog", "aria-expanded": panel !== null, onClick: () => setPanel("menu") },
            h("svg", { width: "24", height: "24", viewBox: "0 0 24 24", fill: "currentColor", "aria-hidden": "true" },
                h("circle", { cx: "5", cy: "12", r: "2" }),
                h("circle", { cx: "12", cy: "12", r: "2" }),
                h("circle", { cx: "19", cy: "12", r: "2" }))),
        panel && h(ChatDialog, { title: panel === "templates" ? "Шаблоны и автоответ" : panel === "channel" ? "Канал" : panel === "translate" ? "Перевод сообщений" : panel === "trash" ? t("trash.title") : panel === "menu" ? "Возможности беседы" : panel === "room" ? "Комната звонка" : topics, close: () => setPanel(null), back: panel !== "menu" ? () => setPanel("menu") : undefined }, panel === "menu" ? h("div", { class: "chat-tool-options" },
            h("button", { type: "button", onClick: () => setPanel("room") },
                h("span", { class: "chat-tool-symbol" },
                    h(Icon, { name: "phone" })),
                h("span", null,
                    h("strong", null, "\u041A\u043E\u043C\u043D\u0430\u0442\u0430 \u0437\u0432\u043E\u043D\u043A\u0430"),
                    h("small", null, "\u0421\u043E\u0437\u0432\u043E\u043D, \u044D\u043A\u0440\u0430\u043D \u0438 \u0441\u043E\u0432\u043C\u0435\u0441\u0442\u043D\u043E\u0435 \u0432\u0438\u0434\u0435\u043E")),
                h("span", { "aria-hidden": "true" }, "\u203A")),
            !encrypted && sync && h("button", { type: "button", "aria-pressed": sync.enabled, disabled: sync.busy, onClick: sync.toggle },
                h("span", { class: "chat-tool-symbol" },
                    h(Icon, { name: "settings" })),
                h("span", null,
                    h("strong", null, "\u0421\u0438\u043D\u0445\u0440\u043E\u043D\u0438\u0437\u0430\u0446\u0438\u044F"),
                    h("small", null,
                        "\u0427\u0435\u0440\u043D\u043E\u0432\u0438\u043A \u00B7 ",
                        sync.status)),
                h("span", { "aria-hidden": "true" }, sync.enabled ? "✓" : "○")),
            !encrypted && insertTemplate && h("button", { type: "button", onClick: () => setPanel("templates") },
                h("span", { class: "chat-tool-symbol" },
                    h(Icon, { name: "file" })),
                h("span", null,
                    h("strong", null, "\u0428\u0430\u0431\u043B\u043E\u043D\u044B"),
                    h("small", null, "\u0411\u044B\u0441\u0442\u0440\u044B\u0435 \u043E\u0442\u0432\u0435\u0442\u044B \u0438 \u0430\u0432\u0442\u043E\u043E\u0442\u0432\u0435\u0442")),
                h("span", { "aria-hidden": "true" }, "\u203A")),
            !encrypted && h("button", { type: "button", onClick: () => setPanel("topics") },
                h("span", { class: "chat-tool-symbol" },
                    h(Icon, { name: "clock" })),
                h("span", null,
                    h("strong", null, topics),
                    h("small", null, group ? "Обсуждения и отправка в нужное время" : "Подготовьте сообщение заранее")),
                h("span", { "aria-hidden": "true" }, "\u203A")),
            group && !event && (role === "owner" || role === "admin") && h("button", { type: "button", onClick: () => setPanel("channel") },
                h("span", { class: "chat-tool-symbol" },
                    h(Icon, { name: "grid" })),
                h("span", null,
                    h("strong", null, "\u041A\u0430\u043D\u0430\u043B"),
                    h("small", null, "\u041F\u0440\u0430\u0432\u0430 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438 \u0438 \u0441\u0442\u0430\u0442\u0438\u0441\u0442\u0438\u043A\u0430")),
                h("span", { "aria-hidden": "true" }, "\u203A")),
            !encrypted && h("button", { type: "button", onClick: () => setPanel("translate") },
                h("span", { class: "chat-tool-symbol" },
                    h(Icon, { name: "message" })),
                h("span", null,
                    h("strong", null, "\u041F\u0435\u0440\u0435\u0432\u043E\u0434 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0439"),
                    h("small", null, "\u042F\u0437\u044B\u043A \u0438 \u0430\u0432\u0442\u043E\u043F\u0435\u0440\u0435\u0432\u043E\u0434")),
                h("span", { "aria-hidden": "true" }, "\u203A")),
            h("button", { type: "button", onClick: () => setPanel("trash") },
                h("span", { class: "chat-tool-symbol" },
                    h(Icon, { name: "trash" })),
                h("strong", null, t("trash.title")),
                h("span", { "aria-hidden": "true" }, "\u203A"))) : panel === "templates" ? (!encrypted && insertTemplate ? h(BusinessSettings, { insert: value => { insertTemplate(value); setPanel(null); } }) : h("p", null, "\u0428\u0430\u0431\u043B\u043E\u043D\u044B \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B \u0432 \u044D\u0442\u043E\u043C \u0434\u0438\u0430\u043B\u043E\u0433\u0435.")) : panel === "translate" ? translation : panel === "channel" ? h(ChannelPanel, { id: id, owner: role === "owner", changed: changed }) : panel === "trash" ? h(MessageTrash, { id: id, restore: restore }) : panel === "room" ? h(CallRoomsCard, { conversationID: id }) : h(ChatExtensions, { id: id, group: group })));
}
