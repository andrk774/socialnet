import { h } from "../vendor/preact/index.js";
import { useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, get, post } from "./api.js";
import { coins } from "./coins.js";
import { useMe } from "./session.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
function Members({ id, after, move, choose }) {
    const members = useLoad(() => get(`/communities/${id}/members?limit=50&after=${after}`), [id, after]);
    const me = useMe();
    if (members.error)
        return h("div", null,
            h(ErrorLine, { error: members.error }),
            h("button", { class: "link", onClick: members.reload }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C"));
    if (!members.data)
        return h(Loading, null);
    const { items, next_cursor } = members.data;
    const people = items.filter(u => u.id !== me?.id);
    return h("div", null,
        people.length ? h("label", null,
            "\u041F\u043E\u043B\u0443\u0447\u0430\u0442\u0435\u043B\u044C",
            h("select", { style: { maxWidth: "100%" }, value: "", onChange: e => {
                    const user = people.find(u => String(u.id) === e.currentTarget.value);
                    if (user)
                        choose(user);
                } },
                h("option", { value: "" }, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0430"),
                people.map(u => h("option", { key: u.id, value: u.id },
                    u.first_name,
                    " ",
                    u.last_name,
                    " \u00B7 @",
                    u.username)))) : h("p", null, "\u041D\u0430 \u044D\u0442\u043E\u0439 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0435 \u043D\u0435\u0442 \u0434\u0440\u0443\u0433\u0438\u0445 \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432."),
        h("div", { class: "row" },
            !!after && h("button", { class: "link", onClick: () => move(0) }, "\u0412 \u043D\u0430\u0447\u0430\u043B\u043E \u0441\u043F\u0438\u0441\u043A\u0430"),
            !!next_cursor && h("button", { class: "link", onClick: () => move(next_cursor) }, "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0435 \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0438")));
}
export function CommunityPayment({ id, balance, update }) {
    const me = useMe();
    const [after, move] = useState(0);
    const [open, setOpen] = useState(false);
    const [person, choose] = useState(null);
    const [error, setError] = useState(null);
    const [receipt, setReceipt] = useState(null);
    const [retry, setRetry] = useState(null);
    const [busy, setBusy] = useState(false);
    const pending = useRef(false);
    if (!me?.email_verified)
        return h("p", null,
            "\u0414\u043B\u044F \u0432\u044B\u043F\u043B\u0430\u0442 \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0430\u043C ",
            h("a", { href: "/settings" }, "\u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u0435 \u043F\u043E\u0447\u0442\u0443"),
            ".");
    async function submit(form) {
        if (pending.current || !person || !me || person.id === me.id)
            return;
        const amount = retry?.amount ?? Number(new FormData(form).get("amount"));
        if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1000000 || (!retry && amount > balance))
            return;
        const prompt = retry ? "Повторно проверить тот же перевод" : "Перевести из кошелька сообщества";
        if (!confirm(prompt + " · " + coins(amount) + " для @" + person.username + "?"))
            return;
        const request = retry ?? { amount, to_user_id: person.id, idempotency_key: crypto.randomUUID() };
        pending.current = true;
        setError(null);
        setBusy(true);
        try {
            const result = await post(`/communities/${id}/wallet/payout`, request);
            if (!result || result.amount !== amount || !Number.isSafeInteger(result.balance) || !result.transaction_id)
                throw new Error("Нет квитанции");
            setReceipt(result);
            setRetry(null);
            update(result.balance);
        }
        catch (e) {
            // A dropped response can follow a committed transfer. Retry the same operation.
            if (!(e instanceof ApiError && [400, 401, 402, 403, 404, 422].includes(e.status)))
                setRetry(request);
            setError(e);
        }
        finally {
            pending.current = false;
            setBusy(false);
        }
    }
    return h("div", null,
        h("button", { type: "button", class: "ghost", "aria-expanded": open, onClick: () => setOpen(!open) }, "\u0412\u044B\u043F\u043B\u0430\u0442\u0430 \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0443"),
        open && h("section", null,
            h("p", null, "\u0412\u043D\u0443\u0442\u0440\u0435\u043D\u043D\u0438\u0435 \u043C\u043E\u043D\u0435\u0442\u044B SocialNet. \u0412\u044B\u0432\u043E\u0434 \u0434\u0435\u043D\u0435\u0433 \u043D\u0430 \u043A\u0430\u0440\u0442\u0443 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D."),
            receipt ? h("div", null,
                h("p", { role: "status" },
                    receipt.replayed ? "Перевод уже учтён" : "Перевод выполнен",
                    " \u00B7 @",
                    person?.username,
                    " \u00B7 ",
                    coins(receipt.amount),
                    " \u00B7 \u2116 ",
                    receipt.transaction_id),
                h("button", { class: "link", onClick: () => { setReceipt(null); choose(null); } }, "\u041D\u043E\u0432\u044B\u0439 \u043F\u0435\u0440\u0435\u0432\u043E\u0434")) : !person ? h(Members, { key: after, id: id, after: after, move: move, choose: choose }) :
                h("form", { onSubmit: e => { e.preventDefault(); void submit(e.currentTarget); } },
                    h("p", null,
                        "\u041F\u043E\u043B\u0443\u0447\u0430\u0442\u0435\u043B\u044C \u00B7 ",
                        h("strong", null,
                            "@",
                            person.username)),
                    !retry && h("button", { type: "button", disabled: busy, class: "link", onClick: () => { choose(null); setError(null); } }, "\u0421\u043C\u0435\u043D\u0438\u0442\u044C \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0430"),
                    h("label", null,
                        "\u041A\u043E\u043B\u0438\u0447\u0435\u0441\u0442\u0432\u043E \u043C\u043E\u043D\u0435\u0442 ",
                        h("input", { name: "amount", type: "number", inputMode: "numeric", required: true, min: 1, step: 1, max: retry?.amount ?? Math.min(balance, 1000000), disabled: busy || !!retry })),
                    h(ErrorLine, { error: error }),
                    retry && h("p", { role: "alert" }, "\u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442 \u043D\u0435 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0451\u043D. \u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435 \u044D\u0442\u043E\u0442 \u0437\u0430\u043F\u0440\u043E\u0441 \u0441 \u0442\u0435\u043C \u0436\u0435 \u043D\u043E\u043C\u0435\u0440\u043E\u043C \u043E\u043F\u0435\u0440\u0430\u0446\u0438\u0438."),
                    h("button", { class: "primary", disabled: busy || (!retry && balance < 1) }, busy ? "Проверяем…" : retry ? "Повторить запрос" : "Выплатить монеты"))));
}
