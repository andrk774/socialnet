import { AnimatedGift } from "./live-chat.js";
import { confirmTransfer } from "./wallet-guard.js";
import { CommunityPayment } from "./communitypayment.js";
import { celebrate } from "./socialmotion.js";
import { h } from "../vendor/preact/index.js";
import { useRef, useState } from "../vendor/preact/hooks.js";
import { get, post } from "./api.js";
import { ChatGifts } from "./chatmedia.js";
import { coins } from "./coins.js";
import { me as currentUser, useMe } from "./session.js";
import { ErrorLine, Loading, Time, UserLink, useLoad } from "./ui.js";
function Donate({ to, done }) {
    const me = useMe();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [sent, setSent] = useState("");
    const [key] = useState(() => crypto.randomUUID());
    const pending = useRef(false);
    const wallet = useLoad(() => get("/wallet?limit=1"), []);
    if (!me?.email_verified)
        return h("p", null,
            "\u0414\u043B\u044F \u043F\u0435\u0440\u0435\u0432\u043E\u0434\u043E\u0432 ",
            h("a", { href: "/settings" }, "\u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u0435 \u043F\u043E\u0447\u0442\u0443"),
            ".");
    if (sent)
        return h("p", { class: "note", role: "status" }, sent);
    async function send(form) {
        const amount = Number(new FormData(form).get("amount"));
        if (pending.current || sent)
            return;
        const payer = me?.id;
        pending.current = true;
        setBusy(true);
        setError(null);
        try {
            if (!await confirmTransfer({ amount, recipient: to.name, kind: to.community ? "community" : "person" }))
                return;
            if (!form.isConnected || currentUser()?.id !== payer)
                return;
            const result = await post(to.community ? `/communities/${to.id}/donate` : "/wallet/transfer", {
                amount, idempotency_key: key,
                ...(to.community ? { memo: "Поддержка сообщества" } : { memo: "Поддержка автора", to_user_id: to.id }),
            });
            celebrate("coins");
            setSent(`Спасибо! Перевод выполнен. Остаток — ${coins(result.balance)}.`);
            done?.();
        }
        catch (e) {
            setError(e);
        }
        finally {
            pending.current = false;
            setBusy(false);
        }
    }
    return h("div", null,
        h("p", null,
            "\u0420\u0430\u0437\u043E\u0432\u044B\u0439 \u043F\u0435\u0440\u0435\u0432\u043E\u0434 \u0434\u043B\u044F \u00AB",
            to.name,
            "\u00BB. ",
            wallet.data && h("a", { href: "/wallet" },
                "\u0412 \u043A\u043E\u0448\u0435\u043B\u044C\u043A\u0435 \u00B7 ",
                coins(wallet.data.balance))),
        h("p", { class: "muted" }, to.community
            ? "Перевод не публикуется. Владелец и администраторы сообщества увидят ваше имя в кошельке."
            : "Перевод не публикуется. Автор увидит ваше имя в кошельке и уведомлении."),
        h("form", { onSubmit: e => { e.preventDefault(); void send(e.currentTarget); } },
            h("input", { name: "amount", type: "number", required: true, min: 1, max: 1000000, disabled: busy, "aria-label": "\u0421\u0443\u043C\u043C\u0430 \u043F\u0435\u0440\u0435\u0432\u043E\u0434\u0430 \u0432 \u043C\u043E\u043D\u0435\u0442\u0430\u0445", placeholder: "\u0421\u0443\u043C\u043C\u0430 \u0432 \u043C\u043E\u043D\u0435\u0442\u0430\u0445" }),
            h("button", { class: "primary", disabled: busy }, busy ? "Переводим…" : "Перевести монеты")),
        h(ErrorLine, { error: error || wallet.error }));
}
export function Gifts({ recipient, before = 0 }) {
    const [more, setMore] = useState(false);
    const list = useLoad(() => get(`/users/${recipient}/gifts?before=${before}&limit=8`), []);
    if (list.error)
        return h(ErrorLine, { error: list.error });
    if (!list.data)
        return h(Loading, null);
    if (!list.data.items.length)
        return before ? null : h("p", { class: "muted" }, "\u0417\u0434\u0435\u0441\u044C \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F \u043F\u043E\u043B\u0443\u0447\u0435\u043D\u043D\u044B\u0435 \u043F\u043E\u0434\u0430\u0440\u043A\u0438.");
    return h("div", null,
        list.data.items.map(g => h("article", { key: g.id },
            h(AnimatedGift, { name: g.gift.name }),
            " ",
            h("strong", null, g.gift.name),
            " \u00B7 ",
            g.sender ? h(UserLink, { user: g.sender }) : "Аноним",
            " \u00B7 ",
            h(Time, { iso: g.created_at }),
            g.message && h("p", null, g.message))),
        !!list.data.next_cursor && (more ? h(Gifts, { recipient: recipient, before: list.data.next_cursor }) : h("button", { class: "link", onClick: () => setMore(true) }, "\u0411\u043E\u043B\u044C\u0448\u0435 \u043F\u043E\u0434\u0430\u0440\u043A\u043E\u0432")));
}
export function ProfileSupport({ person, self }) {
    const [open, setOpen] = useState(false);
    const [showGift, setShowGift] = useState(false);
    const [revision, setRevision] = useState(0);
    return h("div", { class: "sn-studio creator-support" },
        h("div", { class: "row" },
            h("a", { href: "/digital?author=" + person.id }, self ? "Мои товары и платные подписки" : "Подписки и товары автора"),
            h("button", { class: "ghost", "aria-expanded": open, onClick: () => setOpen(!open) }, self ? "Мои подарки" : "Подарки и донаты")),
        open && h("section", null,
            !self && h("div", null,
                h(Donate, { key: person.id, to: { id: person.id, name: "@" + person.username } }),
                showGift ? h(ChatGifts, { recipient: person.id, username: person.username, close: () => setShowGift(false), onSent: () => setRevision(n => n + 1) })
                    : h("button", { class: "ghost", onClick: () => setShowGift(true) }, "\u041E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u043F\u043E\u0434\u0430\u0440\u043E\u043A")),
            h("h2", null, "\u041F\u043E\u0434\u0430\u0440\u043A\u0438 \u0432 \u043F\u0440\u043E\u0444\u0438\u043B\u0435"),
            h(Gifts, { key: revision, recipient: person.id })));
}
function CommunityBalance({ id, owner, revision }) {
    const wallet = useLoad(() => get(`/communities/${id}/wallet?limit=1`), [id, revision]);
    return h("div", null,
        h(ErrorLine, { error: wallet.error }),
        wallet.data && h("p", null,
            "\u041A\u043E\u0448\u0435\u043B\u0451\u043A \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430 \u00B7 ",
            h("strong", null, coins(wallet.data.balance))),
        h("button", { class: "link", onClick: wallet.reload }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C \u0431\u0430\u043B\u0430\u043D\u0441"),
        owner && wallet.data && h(CommunityPayment, { id: id, balance: wallet.data.balance, update: balance => wallet.set({ balance }) }));
}
export function CommunitySupport({ id, name, admin, owner = false }) {
    const [open, setOpen] = useState(false);
    const [revision, setRevision] = useState(0);
    const [visited, setVisited] = useState(false);
    return h("div", { class: "sn-studio creator-support" },
        h("button", { class: "ghost", "aria-expanded": open, onClick: () => { setVisited(true); setOpen(!open); } }, admin ? "Кошелёк и донаты сообщества" : "Поддержать сообщество"),
        visited && h("section", { hidden: !open },
            admin && h(CommunityBalance, { revision: revision, id: id, owner: owner }),
            h(Donate, { key: id, to: { id, name, community: true }, done: () => setRevision(n => n + 1) })));
}
