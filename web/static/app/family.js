import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, post } from "./api.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
const path = "/users/me/family";
function FamilyForm({ link, busy, submit }) {
    const guardian = link.role === "guardian";
    const [pin, setPIN] = useState("");
    const [consent, allow] = useState(false);
    const next = link.mode === "friends" ? "private" : "friends";
    async function update(e) {
        e.preventDefault();
        if (busy)
            return;
        setPIN("");
        await submit(link.active ? { action: "mode", id: link.id, pin, mode: next } : { action: "accept", id: link.id, pin, consent }, link.active ? "Ограничения обновлены." : "Приглашение принято.");
    }
    function leave() {
        if (link.active && !window.confirm("Завершить семейную защиту? Настройки приватности сохранятся, PIN будет удалён."))
            return;
        void submit({ action: "leave", id: link.id }, "Семейная связь удалена.");
    }
    return h("article", null,
        h("strong", null,
            guardian ? "Под вашей защитой" : "Доверенный участник",
            " \u00B7 @",
            link.username),
        h("span", null, link.active ? (link.mode === "friends" ? "Только друзья" : "Закрытый режим") : guardian ? "Приглашает вас настроить защиту" : "Ожидается подтверждение"),
        guardian && h("form", { class: "stack", onSubmit: update },
            h("label", null,
                link.active ? "Родительский PIN" : "Придумайте родительский PIN из 6 цифр",
                h("input", { type: "password", inputMode: "numeric", autoComplete: "off", required: true, pattern: "[0-9]{6}", maxLength: 6, value: pin, onInput: e => setPIN(e.currentTarget.value) })),
            !link.active && h("label", null,
                h("input", { type: "checkbox", checked: consent, required: true, onChange: e => allow(e.currentTarget.checked) }),
                " \u0421\u043E\u0433\u043B\u0430\u0441\u0435\u043D \u0443\u043F\u0440\u0430\u0432\u043B\u044F\u0442\u044C \u043E\u0433\u0440\u0430\u043D\u0438\u0447\u0435\u043D\u0438\u044F\u043C\u0438 \u044D\u0442\u043E\u0433\u043E \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430."),
            h("button", { type: "submit", class: "primary", disabled: busy }, !link.active ? "Принять приглашение" : next === "private" ? "Включить закрытый режим" : "Разрешить режим «Только друзья»")),
        h("button", { class: "ghost", disabled: busy, onClick: leave }, link.active ? "Завершить защиту" : guardian ? "Отклонить" : "Отозвать приглашение"));
}
export function FamilyControls() {
    const list = useLoad(() => get(path), []);
    const [name, setName] = useState("");
    const [consent, allow] = useState(false);
    const [busy, wait] = useState(false);
    const [error, fail] = useState(null);
    const [note, say] = useState("");
    async function submit(body, note) {
        if (busy)
            return;
        wait(true);
        fail(null);
        say("");
        try {
            await post(path, body);
            say(note);
            setName("");
            allow(false);
            list.reload();
        }
        catch (e) {
            fail(e);
        }
        finally {
            wait(false);
        }
    }
    return h("div", { class: "family-controls" },
        h("p", null, "\u0422\u043E\u043B\u044C\u043A\u043E \u0434\u043B\u044F \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432 \u043E\u0442 18 \u043B\u0435\u0442. \u041F\u0440\u0438\u0433\u043B\u0430\u0441\u0438\u0442\u0435 \u0434\u0440\u0443\u0433\u0430 \u0443\u043F\u0440\u0430\u0432\u043B\u044F\u0442\u044C \u043E\u0433\u0440\u0430\u043D\u0438\u0447\u0435\u043D\u0438\u044F\u043C\u0438 \u0432\u0430\u0448\u0435\u0433\u043E \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430. \u041E\u043D \u043F\u043E\u043B\u0443\u0447\u0438\u0442 \u043F\u0440\u0438\u0433\u043B\u0430\u0448\u0435\u043D\u0438\u0435 \u0432 \u044D\u0442\u043E\u043C \u0440\u0430\u0437\u0434\u0435\u043B\u0435 \u0438 \u0441\u043C\u043E\u0436\u0435\u0442 \u0432\u044B\u0431\u0440\u0430\u0442\u044C \u0440\u0435\u0436\u0438\u043C \u043F\u043E PIN. \u041F\u0435\u0440\u0435\u043F\u0438\u0441\u043A\u0430, \u043F\u0430\u0440\u043E\u043B\u0438 \u0438 \u0434\u043E\u0441\u0442\u0443\u043F \u043A \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0443 \u043E\u0441\u0442\u0430\u044E\u0442\u0441\u044F \u0443 \u0432\u0430\u0441."),
        h("ul", null,
            h("li", null,
                h("b", null, "\u0422\u043E\u043B\u044C\u043A\u043E \u0434\u0440\u0443\u0437\u044C\u044F."),
                " \u0410\u043A\u043A\u0430\u0443\u043D\u0442 \u0441\u043A\u0440\u044B\u0442 \u0438\u0437 \u043F\u043E\u0438\u0441\u043A\u0430. \u041F\u0440\u043E\u0444\u0438\u043B\u044C, \u0441\u043F\u0438\u0441\u043E\u043A \u0434\u0440\u0443\u0437\u0435\u0439, \u0441\u0442\u0430\u0442\u0443\u0441 \u0432 \u0441\u0435\u0442\u0438 \u0438 \u043D\u043E\u0432\u044B\u0435 \u043B\u0438\u0447\u043D\u044B\u0435 \u043E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u044F \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B \u043C\u0430\u043A\u0441\u0438\u043C\u0443\u043C \u0434\u0440\u0443\u0437\u044C\u044F\u043C."),
            h("li", null,
                h("b", null, "\u0417\u0430\u043A\u0440\u044B\u0442\u044B\u0439 \u0440\u0435\u0436\u0438\u043C."),
                " \u042D\u0442\u0438 \u0441\u0432\u0435\u0434\u0435\u043D\u0438\u044F \u0432\u0438\u0434\u043D\u044B \u0442\u043E\u043B\u044C\u043A\u043E \u0432\u043B\u0430\u0434\u0435\u043B\u044C\u0446\u0443, \u043D\u043E\u0432\u044B\u0435 \u043B\u0438\u0447\u043D\u044B\u0435 \u043E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u044F \u0437\u0430\u043A\u0440\u044B\u0442\u044B. \u041D\u0430 \u043E\u0442\u0432\u0435\u0442\u044B \u0432 \u0443\u0436\u0435 \u043D\u0430\u0447\u0430\u0442\u044B\u0445 \u0432\u0430\u043C\u0438 \u0434\u0438\u0430\u043B\u043E\u0433\u0430\u0445 \u0434\u0435\u0439\u0441\u0442\u0432\u0443\u044E\u0442 \u043E\u0431\u044B\u0447\u043D\u044B\u0435 \u043F\u0440\u0430\u0432\u0438\u043B\u0430.")),
        h("p", null,
            "\u041A\u0430\u0436\u0434\u044B\u0439 \u043C\u043E\u0436\u0435\u0442 \u0437\u0430\u0432\u0435\u0440\u0448\u0438\u0442\u044C \u0437\u0430\u0449\u0438\u0442\u0443 \u0431\u0435\u0437 PIN. \u041F\u0440\u0438 \u0443\u0434\u0430\u043B\u0435\u043D\u0438\u0438 \u0438\u0437 \u0434\u0440\u0443\u0437\u0435\u0439 \u0441\u0432\u044F\u0437\u044C \u043F\u0440\u0435\u043A\u0440\u0430\u0449\u0430\u0435\u0442\u0441\u044F. \u0411\u043E\u043B\u0435\u0435 \u0441\u0442\u0440\u043E\u0433\u0438\u0435 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u0442\u0441\u044F, \u0438\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u0438\u0445 \u043C\u043E\u0436\u043D\u043E \u0432 \u0440\u0430\u0437\u0434\u0435\u043B\u0435 ",
            h("a", { href: "/settings?tab=privacy" }, "\u00AB\u041F\u0440\u0438\u0432\u0430\u0442\u043D\u043E\u0441\u0442\u044C\u00BB"),
            "."),
        !list.data && !list.error && h(Loading, null),
        list.data?.items.map(link => h(FamilyForm, { key: link.id + "-" + link.active, link: link, busy: busy, submit: submit })),
        list.data && !list.data.items.some(x => x.role === "owner") && h("form", { class: "stack", onSubmit: e => {
                e.preventDefault();
                void submit({ action: "invite", username: name.trim(), consent }, "Приглашение отправлено. Оно действует 7 дней.");
            } },
            h("label", null,
                "\u0418\u043C\u044F \u0434\u0440\u0443\u0433\u0430",
                h("input", { required: true, placeholder: "@username", value: name, maxLength: 33, onInput: e => setName(e.currentTarget.value) })),
            h("label", null,
                h("input", { type: "checkbox", required: true, checked: consent, onChange: e => allow(e.currentTarget.checked) }),
                " \u0420\u0430\u0437\u0440\u0435\u0448\u0430\u044E \u0434\u0440\u0443\u0433\u0443 \u0443\u043F\u0440\u0430\u0432\u043B\u044F\u0442\u044C \u043E\u0431\u043E\u0438\u043C\u0438 \u0440\u0435\u0436\u0438\u043C\u0430\u043C\u0438. \u041F\u043E\u0441\u043B\u0435 \u043F\u0440\u0438\u043D\u044F\u0442\u0438\u044F \u0432\u043A\u043B\u044E\u0447\u0438\u0442\u0441\u044F \u00AB\u0422\u043E\u043B\u044C\u043A\u043E \u0434\u0440\u0443\u0437\u044C\u044F\u00BB."),
            h("button", { class: "primary", disabled: busy || !consent }, "\u041F\u0440\u0438\u0433\u043B\u0430\u0441\u0438\u0442\u044C \u0432 \u0441\u0435\u043C\u044C\u044E")),
        h("button", { class: "ghost", disabled: busy, onClick: list.reload }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C \u0441\u043F\u0438\u0441\u043E\u043A"),
        h("p", { role: "status" }, note),
        h(ErrorLine, { error: error || list.error }));
}
