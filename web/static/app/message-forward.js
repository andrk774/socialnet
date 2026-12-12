import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { fullName, get, post } from "./api.js";
import { ChatDialog } from "./chatdialog.js";
import { ErrorLine, Loading } from "./ui.js";
export function MessageForward({ message, close, sent }) {
    const [targets, setTargets] = useState(null);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const sending = useRef(false);
    const alive = useRef(true);
    // Keep each destination's key after an ambiguous failure, even when the user
    // tries a different destination before retrying the original one.
    const deliveries = useRef(new Map());
    useEffect(() => {
        alive.current = true;
        void get("/conversations").then(result => { if (alive.current)
            setTargets(result.items); }, err => { if (alive.current)
            setError(err); });
        return () => { alive.current = false; };
    }, []);
    async function forwardTo(target) {
        if (sending.current)
            return;
        sending.current = true;
        setBusy(true);
        setError(null);
        try {
            let clientID = deliveries.current.get(target);
            if (!clientID) {
                clientID = crypto.randomUUID();
                deliveries.current.set(target, clientID);
            }
            const result = await post(`/conversations/${target}/messages`, {
                forward_message_id: message.id, client_id: clientID,
            });
            if (alive.current)
                sent(result);
        }
        catch (err) {
            if (alive.current)
                setError(err);
        }
        finally {
            sending.current = false;
            if (alive.current)
                setBusy(false);
        }
    }
    return h(ChatDialog, { title: "\u041F\u0435\u0440\u0435\u0441\u043B\u0430\u0442\u044C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435", close: () => { if (!sending.current)
            close(); } },
        h("p", { class: "muted" }, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0431\u0435\u0441\u0435\u0434\u0443. \u0422\u0435\u043A\u0441\u0442 \u0438 \u0432\u043B\u043E\u0436\u0435\u043D\u0438\u044F \u0431\u0443\u0434\u0443\u0442 \u043F\u0435\u0440\u0435\u0441\u043B\u0430\u043D\u044B \u0432\u043C\u0435\u0441\u0442\u0435."),
        message.body && h("p", { style: "overflow-wrap:anywhere" }, message.body.length > 200 ? message.body.slice(0, 200) + "…" : message.body),
        message.attachments.length > 0 && h("p", null,
            "\u0412\u043B\u043E\u0436\u0435\u043D\u0438\u0439: ",
            message.attachments.length),
        h(ErrorLine, { error: error }),
        busy && h("p", { role: "status" }, "\u041F\u0435\u0440\u0435\u0441\u044B\u043B\u0430\u0435\u043C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435\u2026"),
        targets === null ? (!error && h(Loading, null)) : targets.length === 0 ? h("p", null, "\u041D\u0435\u0442 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B\u0445 \u0431\u0435\u0441\u0435\u0434.") :
            h("div", { class: "chat-choice-list" }, targets.map(c => h("button", { key: c.id, disabled: busy, onClick: () => void forwardTo(c.id) },
                h("span", null, c.kind === "group" ? c.title || "Беседа" : c.peer ? fullName(c.peer) : "Диалог")))));
}
