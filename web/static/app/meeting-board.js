import { h, Fragment } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { list } from "./conference-types.js";
const headings = { idea: "Идеи", decision: "Решения", task: "Задачи" };
export function meetingNotes(room, zone) {
    const lines = [room.title, list(room.zones).find(z => z.id === zone)?.name || "Общий зал"];
    const messages = list(room.chat).filter(m => m.zone === zone);
    const cards = list(room.board).filter(c => c.zone === zone);
    const marked = { decision: /^(решено|решили|договорились|итог|решение)(?=\s|[:.,!—–-]|$)/i, task: /^(сделать|задача|нужно|поручение|срок)(?=\s|[:.,!—–-]|$)/i, idea: /^(идея|предлагаю)(?=\s|[:.,!—–-]|$)/i };
    const picked = new Set();
    for (const kind of ["decision", "task", "idea"]) {
        const entries = cards.filter(c => c.kind === kind).map(c => (kind === "task" ? (c.done ? "[✓] " : "[ ] ") : "") + c.text + " — " + c.name);
        for (const m of messages)
            if (marked[kind].test(m.text.trim())) {
                entries.push(m.text + " — " + m.name);
                picked.add(m.id);
            }
        if (entries.length)
            lines.push("", headings[kind], ...entries.map(s => "• " + s));
    }
    const recent = messages.filter(m => !picked.has(m.id)).slice(-5);
    if (recent.length)
        lines.push("", "Последние сообщения", ...recent.map(m => m.name + " · " + m.text));
    return lines.length > 2 ? lines.join("\n") : "";
}
export function MeetingBoard({ room, zone, user, act }) {
    const [kind, setKind] = useState("idea"), [text, setText] = useState(""), [busy, setBusy] = useState(false);
    const [key, setKey] = useState(crypto.randomUUID());
    async function add() {
        if (busy || !text.trim())
            return;
        setBusy(true);
        try {
            await act({ action: "board_add", type: kind, text: text.trim(), key, zone });
            setText("");
            setKey(crypto.randomUUID());
        }
        catch { /* error is shown by the conference */ }
        finally {
            setBusy(false);
        }
    }
    return h(Fragment, null,
        h("p", null, "\u041A\u0430\u0440\u0442\u043E\u0447\u043A\u0438 \u0432\u0438\u0434\u043D\u044B \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0430\u043C \u044D\u0442\u043E\u0433\u043E \u0437\u0430\u043B\u0430. \u041E\u043D\u0438 \u0432\u043E\u0439\u0434\u0443\u0442 \u0432 \u0438\u0442\u043E\u0433\u0438 \u0432\u0441\u0442\u0440\u0435\u0447\u0438."),
        h("form", { onSubmit: e => { e.preventDefault(); void add(); } },
            h("select", { "aria-label": "\u0422\u0438\u043F \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0438", value: kind, disabled: busy, onChange: e => { setKind(e.currentTarget.value); setKey(crypto.randomUUID()); } },
                h("option", { value: "idea" }, "\u0418\u0434\u0435\u044F"),
                h("option", { value: "decision" }, "\u0420\u0435\u0448\u0435\u043D\u0438\u0435"),
                h("option", { value: "task" }, "\u0417\u0430\u0434\u0430\u0447\u0430")),
            h("textarea", { "aria-label": "\u0422\u0435\u043A\u0441\u0442 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0438", placeholder: "\u0417\u0430\u043F\u0438\u0448\u0438\u0442\u0435 \u043C\u044B\u0441\u043B\u044C\u2026", maxLength: 320, rows: 3, required: true, disabled: busy, value: text, onInput: e => { setText(e.currentTarget.value); setKey(crypto.randomUUID()); } }),
            h("button", { class: "conf-primary", disabled: busy || !text.trim() }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0443")),
        list(room.board).slice().reverse().map(c => h("article", { class: 'meeting-card ' + c.kind, key: c.id },
            h("small", null,
                headings[c.kind],
                " \u00B7 ",
                c.name),
            h("div", null, c.done ? h("s", null, c.text) : c.text),
            (user === room.owner || user === c.author) && h("div", { class: "meeting-buttons" },
                c.kind === "task" && h("button", { onClick: () => void act({ action: "board_done", target: c.id, value: !c.done, zone }).catch(() => { }) }, c.done ? "Вернуть в работу" : "Готово"),
                h("button", { onClick: () => void act({ action: "board_delete", target: c.id, zone }).catch(() => { }) }, "\u0423\u0431\u0440\u0430\u0442\u044C")))));
}
export function MeetingNotes({ text }) {
    const [copied, setCopied] = useState("");
    return h(Fragment, null,
        h("p", null, "\u0427\u0435\u0440\u043D\u043E\u0432\u0438\u043A \u0444\u043E\u0440\u043C\u0438\u0440\u0443\u0435\u0442\u0441\u044F \u043D\u0430 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435 \u0438\u0437 \u043A\u0430\u0440\u0442\u043E\u0447\u0435\u043A \u0438 \u0447\u0430\u0442\u0430 \u044D\u0442\u043E\u0433\u043E \u0437\u0430\u043B\u0430. \u0414\u043B\u044F \u0432\u044B\u0434\u0435\u043B\u0435\u043D\u0438\u044F \u0434\u043E\u0433\u043E\u0432\u043E\u0440\u0451\u043D\u043D\u043E\u0441\u0442\u0435\u0439 \u043D\u0430\u0447\u0438\u043D\u0430\u0439\u0442\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u0441\u043E \u0441\u043B\u043E\u0432 \u00AB\u0420\u0435\u0448\u0438\u043B\u0438\u00BB, \u00AB\u0417\u0430\u0434\u0430\u0447\u0430\u00BB \u0438\u043B\u0438 \u00AB\u0418\u0434\u0435\u044F\u00BB. \u0410\u0443\u0434\u0438\u043E \u0438 \u0441\u0443\u0431\u0442\u0438\u0442\u0440\u044B \u043D\u0435 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u044E\u0442\u0441\u044F."),
        text ? h(Fragment, null,
            h("pre", { class: "meeting-notes" }, text),
            h("button", { onClick: async () => { try {
                    await navigator.clipboard.writeText(text);
                    setCopied(text);
                }
                catch {
                    setCopied("error");
                } } }, copied === text ? "Скопировано" : "Скопировать итоги"),
            copied === "error" && h("p", { role: "alert" }, "\u0411\u0443\u0444\u0435\u0440 \u043E\u0431\u043C\u0435\u043D\u0430 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D. \u0412\u044B\u0434\u0435\u043B\u0438\u0442\u0435 \u0438 \u0441\u043A\u043E\u043F\u0438\u0440\u0443\u0439\u0442\u0435 \u0442\u0435\u043A\u0441\u0442."),
            h("button", { onClick: () => { const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" })); const a = document.createElement("a"); a.href = url; a.download = "Итоги встречи.txt"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000); } }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C TXT")) : h("p", null, "\u0414\u043E\u0431\u0430\u0432\u044C\u0442\u0435 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0443 \u0438\u043B\u0438 \u043D\u0430\u043F\u0438\u0448\u0438\u0442\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435 \u0432 \u0447\u0430\u0442\u0435."));
}
