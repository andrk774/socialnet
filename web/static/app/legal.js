import { tr } from "./i18n.js";
// Согласия: три отдельные отметки при регистрации и при новой редакции
// документов; удаление аккаунта (отзыв согласия на обработку ПДн).
import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { api, get, logout, post } from "./api.js";
import { loadMe } from "./session.js";
import { ErrorLine, useLoad } from "./ui.js";
export const noConsents = { age_confirmed: false, accept_terms: false, pd_consent: false };
const doc = (key, text) => h("a", { href: `/legal/${key}`, target: "_blank", rel: "noopener" }, text);
export function DemoNotice({ details }) {
    return h("aside", { class: "demo-operator" },
        h("strong", null, "\u0422\u0435\u0441\u0442\u043E\u0432\u044B\u0435 \u0440\u0435\u043A\u0432\u0438\u0437\u0438\u0442\u044B"),
        h("br", null),
        "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u043E\u043F\u0435\u0440\u0430\u0442\u043E\u0440\u0430, \u0418\u041D\u041D \u0438 \u0430\u0434\u0440\u0435\u0441 \u043F\u0440\u0438\u0432\u0435\u0434\u0435\u043D\u044B \u0434\u043B\u044F \u043F\u0440\u0438\u043C\u0435\u0440\u0430. \u041E\u043D\u0438 \u043D\u0435 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0430\u044E\u0442 \u043B\u0438\u0447\u043D\u043E\u0441\u0442\u044C \u043E\u043F\u0435\u0440\u0430\u0442\u043E\u0440\u0430.",
        details && h("p", null, details));
}
export function ConsentChecks({ value, onChange }) {
    const info = useLoad(() => get("/legal"), []);
    const box = (k) => ({
        type: "checkbox", required: true, disabled: !info.data, checked: value[k],
        onChange: (e) => onChange({ ...value, legal_revision: info.data?.revision, [k]: e.target.checked }),
    });
    return (h("fieldset", { class: "consents" },
        h("legend", { class: "sr-only" }, tr("Согласия")),
        info.error ? h("button", { type: "button", class: "link", onClick: info.reload }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0443 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u043E\u0432") : !info.data ? h("span", { role: "status" }, "\u0417\u0430\u0433\u0440\u0443\u0436\u0430\u0435\u043C \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u044B\u2026") : info.data.test_operator ? h(DemoNotice, { details: info.data.demo_details }) : info.data.operator_name ? h("p", null,
            "\u041E\u043F\u0435\u0440\u0430\u0442\u043E\u0440 \u2014 ",
            info.data.operator_name,
            ". \u0420\u0435\u0434\u0430\u043A\u0446\u0438\u044F \u2116",
            info.data.revision,
            ".") : null,
        h("label", { class: "check" },
            h("input", { ...box("age_confirmed") }),
            " ",
            h("span", null, tr("Мне исполнилось 18 лет"))),
        h("label", { class: "check" },
            h("input", { ...box("accept_terms") }),
            " ",
            h("span", null,
                tr("Принимаю"),
                " ",
                doc("terms", tr("пользовательское соглашение")),
                ", ",
                doc("privacy", tr("политику обработки персональных данных")),
                ", ",
                doc("community", tr("правила сообщества")),
                " ",
                " ",
                tr("и"),
                " ",
                doc("moderation", tr("порядок модерации и обжалования")))),
        h("label", { class: "check" },
            h("input", { ...box("pd_consent") }),
            " ",
            h("span", null,
                tr("Даю"),
                " ",
                doc("consent", tr("согласие на обработку персональных данных"))))));
}
// ConsentGate: документы обновились — до принятия сайт только для чтения.
export function ConsentGate() {
    const [c, setC] = useState(noConsents);
    const [error, setError] = useState(null);
    async function submit(e) {
        e.preventDefault();
        setError(null);
        try {
            await post("/users/me/consents", c);
            await loadMe();
        }
        catch (err) {
            setError(err);
        }
    }
    return (h("main", { class: "auth consent-gate" },
        h("h1", null, tr("Мы обновили документы")),
        h("p", null, tr("Чтобы продолжить, прочитайте новую редакцию и подтвердите согласие. Если не согласны, можно выйти или удалить аккаунт в разделе «Безопасность».")),
        h("p", null,
            "\u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0440\u0435\u043A\u0432\u0438\u0437\u0438\u0442\u044B \u043E\u043F\u0435\u0440\u0430\u0442\u043E\u0440\u0430 \u0438 \u043F\u0440\u0430\u0432\u0438\u043B\u0430 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u043D\u0438\u044F \u0441\u0435\u0440\u0432\u0438\u0441\u0430, \u0432\u043A\u043B\u044E\u0447\u0430\u044F \u043F\u043E\u043A\u0443\u043F\u043A\u0438 \u0438 \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u044B. ",
            h("a", { href: "/coins" }, "\u041E \u043C\u043E\u043D\u0435\u0442\u0430\u0445")),
        h("form", { class: "auth-form", onSubmit: submit },
            h(ConsentChecks, { value: c, onChange: setC }),
            h(ErrorLine, { error: error }),
            h("button", { class: "primary wide", disabled: !c.accept_terms || !c.age_confirmed || !c.pd_consent }, tr("Продолжить"))),
        h("p", { class: "auth-switch" },
            h("button", { class: "link", onClick: () => void logout().catch(() => { }) }, tr("Выйти")),
            " \u00B7 ",
            h("a", { href: "/settings" }, tr("Удалить аккаунт")))));
}
export function DeleteAccount() {
    const [open, setOpen] = useState(false);
    const [password, setPassword] = useState("");
    const [reason, setReason] = useState("");
    const [sure, setSure] = useState("");
    const [error, setError] = useState(null);
    async function submit(e) {
        e.preventDefault();
        setError(null);
        try {
            await api("DELETE", "/users/me", { password, reason });
            await logout().catch(() => { });
            location.assign("/");
        }
        catch (err) {
            setError(err);
        }
    }
    return (h("section", { class: "danger-zone" },
        h("h2", null, "\u0423\u0434\u0430\u043B\u0435\u043D\u0438\u0435 \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430"),
        h("p", { class: "muted" }, "\u0423\u0434\u0430\u043B\u044F\u044E\u0442\u0441\u044F \u0437\u0430\u043F\u0438\u0441\u0438, \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0438, \u0444\u043E\u0442\u043E, \u0432\u0438\u0434\u0435\u043E, \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u044B, \u043C\u0430\u0440\u0448\u0440\u0443\u0442\u044B, \u043F\u043E\u0445\u043E\u0434\u044B \u0438 \u043E\u0431\u044A\u044F\u0432\u043B\u0435\u043D\u0438\u044F, \u0438\u043C\u044F \u0438 \u043F\u043E\u0447\u0442\u0430 \u0441\u0442\u0438\u0440\u0430\u044E\u0442\u0441\u044F \u2014 \u044D\u0442\u043E \u043E\u0442\u0437\u044B\u0432 \u0441\u043E\u0433\u043B\u0430\u0441\u0438\u044F \u043D\u0430 \u043E\u0431\u0440\u0430\u0431\u043E\u0442\u043A\u0443 \u043F\u0435\u0440\u0441\u043E\u043D\u0430\u043B\u044C\u043D\u044B\u0445 \u0434\u0430\u043D\u043D\u044B\u0445. \u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F, \u0443\u0436\u0435 \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u043D\u044B\u0435 \u0434\u0440\u0443\u0433\u0438\u043C, \u043E\u0441\u0442\u0430\u043D\u0443\u0442\u0441\u044F \u0443 \u043D\u0438\u0445 \u043E\u0442 \u00AB\u0443\u0434\u0430\u043B\u0451\u043D\u043D\u043E\u0433\u043E \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430\u00BB. \u041C\u043E\u043D\u0435\u0442\u044B \u043D\u0430 \u0441\u0447\u0451\u0442\u0435 \u0441\u0433\u043E\u0440\u044F\u0442. \u0421\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430 \u043F\u0435\u0440\u0435\u0439\u0434\u0443\u0442 \u043A \u0441\u0442\u0430\u0440\u0448\u0438\u043C \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0430\u043C. \u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C \u0443\u0434\u0430\u043B\u0435\u043D\u0438\u0435 \u043D\u0435\u043B\u044C\u0437\u044F."),
        !open ? h("button", { class: "ghost danger", onClick: () => setOpen(true) }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u2026") : (h("form", { class: "stack", onSubmit: submit },
            h("label", null,
                "\u041F\u0430\u0440\u043E\u043B\u044C",
                h("input", { type: "password", autoComplete: "current-password", required: true, value: password, onInput: (e) => setPassword(e.target.value) })),
            h("label", null,
                "\u041F\u043E\u0447\u0435\u043C\u0443 \u0432\u044B \u0443\u0445\u043E\u0434\u0438\u0442\u0435? \u041E\u0442\u0432\u0435\u0442 \u043F\u043E \u0436\u0435\u043B\u0430\u043D\u0438\u044E",
                h("select", { value: reason, onChange: e => setReason(e.currentTarget.value) },
                    h("option", { value: "" }, "\u041D\u0435 \u0445\u043E\u0447\u0443 \u043E\u0442\u0432\u0435\u0447\u0430\u0442\u044C"),
                    h("option", { value: "unused" }, "\u0411\u043E\u043B\u044C\u0448\u0435 \u043D\u0435 \u043F\u043E\u043B\u044C\u0437\u0443\u044E\u0441\u044C"),
                    h("option", { value: "privacy" }, "\u0411\u0435\u0441\u043F\u043E\u043A\u043E\u0438\u0442 \u043F\u0440\u0438\u0432\u0430\u0442\u043D\u043E\u0441\u0442\u044C"),
                    h("option", { value: "quality" }, "\u041F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u0440\u0430\u0431\u043E\u0442\u0430\u0435\u0442 \u043D\u0435\u0441\u0442\u0430\u0431\u0438\u043B\u044C\u043D\u043E"),
                    h("option", { value: "time" }, "\u041E\u0442\u043D\u0438\u043C\u0430\u0435\u0442 \u043C\u043D\u043E\u0433\u043E \u0432\u0440\u0435\u043C\u0435\u043D\u0438"),
                    h("option", { value: "content" }, "\u041D\u0435 \u043F\u043E\u0434\u0445\u043E\u0434\u0438\u0442 \u043A\u043E\u043D\u0442\u0435\u043D\u0442"),
                    h("option", { value: "other" }, "\u0414\u0440\u0443\u0433\u0430\u044F \u043F\u0440\u0438\u0447\u0438\u043D\u0430"))),
            h("small", null, "\u041F\u043E\u0441\u043B\u0435 \u0443\u0434\u0430\u043B\u0435\u043D\u0438\u044F \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u043C \u0442\u043E\u043B\u044C\u043A\u043E \u043E\u0431\u0449\u0438\u0439 \u0441\u0447\u0451\u0442\u0447\u0438\u043A \u043E\u0442\u0432\u0435\u0442\u043E\u0432 \u0437\u0430 \u0434\u0435\u043D\u044C."),
            h("label", null,
                "\u041D\u0430\u043F\u0438\u0448\u0438\u0442\u0435 \u00AB\u0443\u0434\u0430\u043B\u0438\u0442\u044C\u00BB",
                h("input", { value: sure, required: true, onInput: (e) => setSure(e.target.value) })),
            h(ErrorLine, { error: error }),
            h("div", { class: "row" },
                h("button", { class: "ghost danger", disabled: sure.trim().toLowerCase() !== "удалить" }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u043D\u0430\u0432\u0441\u0435\u0433\u0434\u0430"),
                h("button", { type: "button", class: "ghost", onClick: () => setOpen(false) }, "\u041E\u0442\u043C\u0435\u043D\u0430"))))));
}
