import { tr } from "./i18n.js";
// Кнопка «Пожаловаться»: причина из готовых вариантов или своя, отправка в
// очередь модераторов (POST /reports). Жалоба анонимна для автора.
import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { post } from "./api.js";
import { ErrorLine } from "./ui.js";
const reasons = ["Спам или реклама", "Оскорбления", "Ложные или опасные сведения", "Чужие личные данные", "Незаконный контент"];
export function ReportButton({ target, cls = "link" }) {
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState(reasons[0]);
    const [other, setOther] = useState("");
    const [sent, setSent] = useState(0);
    const [error, setError] = useState(null);
    if (sent)
        return h("span", { class: "muted", role: "status" },
            tr("Жалоба отправлена модераторам."),
            " ",
            h("a", { href: "/reports/mine" },
                "\u2116",
                sent,
                " \u00B7 \u0421\u0442\u0430\u0442\u0443\u0441"));
    async function submit(e) {
        e.preventDefault();
        setError(null);
        const text = reason === "" ? other.trim() : reason;
        try {
            const receipt = await post("/reports", "uuid" in target
                ? { target_type: target.type, target_uuid: target.uuid, reason: text }
                : { target_type: target.type, target_id: target.id, reason: text });
            setSent(receipt.id);
        }
        catch (err) {
            setError(err);
        }
    }
    if (!open)
        return h("button", { type: "button", class: cls, onClick: () => setOpen(true) }, tr("Пожаловаться"));
    return (h("form", { class: "report-form", onSubmit: submit },
        h("label", null,
            tr("Причина"),
            h("select", { value: reason, onChange: (e) => setReason(e.target.value) },
                reasons.map((r) => h("option", { key: r, value: r }, tr(r))),
                h("option", { value: "" }, tr("Другое…")))),
        reason === "" && h("label", null,
            tr("Опишите"),
            h("input", { required: true, maxLength: 1000, value: other, onInput: (e) => setOther(e.target.value) })),
        h("span", { class: "row tight" },
            h("button", { class: "primary" }, tr("Отправить жалобу")),
            h("button", { type: "button", class: "ghost", onClick: () => setOpen(false) }, tr("Отмена"))),
        h(ErrorLine, { error: error })));
}
