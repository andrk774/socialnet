import { confirmTransfer } from "./wallet-guard.js";
import { celebrate } from "./socialmotion.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useState, useRef } from "../vendor/preact/hooks.js";
import { get, post } from "./api.js";
import { me as currentUser, useMe } from "./session.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
function useAction(done) {
    const [busy, pending] = useState(false), [error, fail] = useState(null), [note, say] = useState("");
    const lock = useRef(false);
    async function send(body, success = "Готово", route = "/studio", authorize) {
        if (lock.current)
            return;
        lock.current = true;
        pending(true);
        fail(null);
        say("");
        try {
            if (route === "/wallet/transfer" && (!authorize || !await authorize()))
                return;
            await post(route, body);
            if (route === "/wallet/transfer")
                celebrate("coins");
            done();
            say(success);
        }
        catch (e) {
            fail(e);
        }
        finally {
            lock.current = false;
            pending(false);
        }
    }
    return { send, busy, result: h("div", { role: "status" },
            h(ErrorLine, { error: error }),
            note) };
}
const pct = (n, total) => total ? Math.round(n * 100 / total) : 0;
export function retentionAdvice(v) {
    if (v.plays < 10)
        return "Для подсказки нужно хотя бы 10 зрителей.";
    // Compare adjacent windows, to reduce noise from isolated skipped seconds.
    if (v.measured >= 10 && v.seconds.length >= 6) {
        const width = Math.min(5, Math.floor(v.seconds.length / 3));
        const mean = (at) => v.seconds.slice(at, at + width).reduce((a, b) => a + b, 0) / width;
        let drop = 0, at = 0;
        for (let i = width; i <= v.seconds.length - width; i++) {
            const change = mean(i - width) - mean(i);
            if (change > drop) {
                drop = change;
                at = i;
            }
        }
        if (drop / v.measured >= .15)
            return "На " + (at + 1) + "-й секунде доля зрителей в среднем на " + pct(drop, v.measured) + " п. п. ниже, чем за предыдущие " + width + " с. Проверьте этот переход и попробуйте сократить паузу перед ним.";
    }
    if (v.quarter / v.plays < .6)
        return "Первую четверть посмотрели " + pct(v.quarter, v.plays) + "% зрителей. Попробуйте показать результат в начале и сократить вступление.";
    if (v.finish / v.plays < .4)
        return "До конца дошли " + pct(v.finish, v.plays) + "% зрителей. Попробуйте более короткий монтаж и сравните долю досмотров.";
    if (v.converted === 0)
        return "После просмотра пока нет новых подписок. Расскажите в финале, когда выйдет продолжение.";
    return "Досмотрели " + pct(v.finish, v.plays) + "% зрителей. Сравните с другим клипом той же длины, меняя только первые кадры.";
}
function Retention({ video: v }) {
    const [second, pick] = useState(1);
    const series = [["Начали", v.plays], ["25%", v.quarter], ["50%", v.half], ["75%", v.three], ["Досмотрели", v.finish]];
    return h("section", { class: "sn-retention" },
        h("strong", null, v.title),
        series.map(([label, n]) => h("div", null,
            h("span", null, label),
            h("progress", { "aria-label": label, value: n, max: v.plays || 1 }),
            h("b", null,
                n,
                " \u00B7 ",
                pct(n, v.plays),
                "%"))),
        !!v.measured && !!v.seconds?.length && h("details", { class: "second-retention" },
            h("summary", null, "\u0423\u0434\u0435\u0440\u0436\u0430\u043D\u0438\u0435 \u043F\u043E \u0441\u0435\u043A\u0443\u043D\u0434\u0430\u043C"),
            h("p", null,
                "\u0417\u0440\u0438\u0442\u0435\u043B\u0435\u0439 \u0441 \u043F\u043E\u0441\u0435\u043A\u0443\u043D\u0434\u043D\u044B\u043C\u0438 \u0434\u0430\u043D\u043D\u044B\u043C\u0438 \u00B7 ",
                v.measured,
                ". \u041F\u043E\u0432\u0442\u043E\u0440\u043D\u044B\u0435 \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u044B \u0437\u0430 \u043E\u0434\u043D\u0443 \u0441\u0435\u043A\u0443\u043D\u0434\u0443 \u0443\u0447\u0438\u0442\u044B\u0432\u0430\u044E\u0442\u0441\u044F \u043E\u0434\u0438\u043D \u0440\u0430\u0437."),
            h("div", { class: "second-chart", "aria-hidden": "true" }, v.seconds.map((n, i) => h("span", { key: i, title: `${i + 1} с · ${n}`, class: i === second - 1 ? "picked" : "", style: { height: `${Math.max(2, pct(n, v.measured))}%` }, onPointerMove: () => pick(i + 1), onClick: () => pick(i + 1) }))),
            h("input", { "aria-label": "\u0421\u0435\u043A\u0443\u043D\u0434\u0430 \u043A\u043B\u0438\u043F\u0430", type: "range", min: "1", max: v.seconds.length, value: second, onInput: e => pick(+e.currentTarget.value) }),
            h("output", null,
                second,
                " \u0441 \u00B7 ",
                v.seconds[second - 1],
                " \u0437\u0440. \u00B7 ",
                pct(v.seconds[second - 1], v.measured),
                "%")),
        h("p", null,
            h("strong", null, "\u041F\u043E\u0434\u0441\u043A\u0430\u0437\u043A\u0430 \u0430\u0432\u0442\u043E\u0440\u0443"),
            " \u00B7 ",
            retentionAdvice(v)),
        h("small", null,
            "\u041F\u043E\u0434\u043F\u0438\u0441\u0430\u043B\u0438\u0441\u044C \u0437\u0430 \u0441\u0443\u0442\u043A\u0438 \u043F\u043E\u0441\u043B\u0435 \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u0430 \u00B7 ",
            v.converted));
}
function TrialComparison({ rows }) {
    const trials = rows.filter(x => x.trial), published = rows.filter(x => !x.trial && x.clips?.length);
    if (!trials.length)
        return null;
    const rate = (items) => {
        const views = items.reduce((s, r) => s + r.reach, 0);
        const events = items.reduce((s, r) => s + r.likes + r.comments + r.shares, 0);
        return views ? (100 * events / views).toLocaleString("ru", { maximumFractionDigits: 1 }) : "—";
    };
    return h("section", { class: "sn-trial-comparison" },
        h("h2", null, "\u041A\u0430\u043A \u0438\u0434\u0443\u0442 \u043F\u0440\u043E\u0431\u043D\u044B\u0435 \u043F\u043E\u043A\u0430\u0437\u044B"),
        h("p", null, "\u0420\u0435\u0430\u043A\u0446\u0438\u0438, \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0438 \u0438 \u043F\u0435\u0440\u0435\u0441\u044B\u043B\u043A\u0438 \u043D\u0430 100 \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u043E\u0432. \u0421\u0440\u0430\u0432\u043D\u0435\u043D\u0438\u0435 \u043F\u043E \u0437\u0430\u0433\u0440\u0443\u0436\u0435\u043D\u043D\u044B\u043C \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u044F\u043C \u0431\u0435\u0437 \u043F\u043E\u043F\u0440\u0430\u0432\u043A\u0438 \u043D\u0430 \u0432\u043E\u0437\u0440\u0430\u0441\u0442 \u043A\u043B\u0438\u043F\u0430."),
        h("p", null,
            "\u0423 \u043E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u043D\u043D\u044B\u0445 \u043A\u043B\u0438\u043F\u043E\u0432 \u00B7 ",
            rate(published),
            " (\u0437\u0430\u043F\u0438\u0441\u0435\u0439 ",
            published.length,
            ")"),
        trials.map(t => h("article", { key: t.id },
            h("a", { href: "/p/" + t.id }, t.title || "Клип №" + t.id),
            h("strong", null, rate([t])),
            h("span", null,
                t.reach,
                " \u043F\u0440\u043E\u0441\u043C."))),
        h("small", null, "\u041F\u0440\u043E\u0431\u0430 \u0434\u043B\u0438\u0442\u0441\u044F \u0434\u043E 24 \u0447\u0430\u0441\u043E\u0432. \u0417\u0430\u0442\u0435\u043C \u043A\u043B\u0438\u043F \u043F\u043E\u044F\u0432\u0438\u0442\u0441\u044F \u0432 \u043E\u0441\u043D\u043E\u0432\u043D\u043E\u0439 \u043B\u0435\u043D\u0442\u0435. \u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0435\u0433\u043E \u0440\u0430\u043D\u044C\u0448\u0435 \u043C\u043E\u0436\u043D\u043E \u0432 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0435 \u043D\u0438\u0436\u0435."));
}
export function Studio() {
    const creator = useMe();
    const [cid, group] = useState(0), [area, search] = useState("");
    const data = useLoad(() => get("/studio?area=" + encodeURIComponent(area) + (cid ? "&community=" + cid : "")), [cid, area]);
    const { busy, result, send } = useAction(data.reload);
    const d = data.data, rows = d?.posts ?? [];
    const sum = (field) => rows.reduce((total, row) => total + row[field], 0);
    return h("div", { class: "sn-studio" },
        h("section", null,
            h("header", null,
                h("h1", null, "\u0410\u0443\u0434\u0438\u0442\u043E\u0440\u0438\u044F \u0438 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438"),
                h("a", { href: "/studio" }, "\u041A\u0430\u0431\u0438\u043D\u0435\u0442 \u0430\u0432\u0442\u043E\u0440\u0430"),
                h("a", { href: "/statistics" }, "\u041F\u043E \u0434\u0430\u0442\u0430\u043C"),
                creator && h("a", { href: "/digital?author=" + creator.id }, "\u0422\u043E\u0432\u0430\u0440\u044B \u0438 \u043F\u043B\u0430\u0442\u043D\u044B\u0435 \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0438")),
            h("label", null,
                "\u041F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438",
                h("select", { value: cid, onChange: e => group(+e.currentTarget.value) },
                    h("option", { value: "0" }, "\u041B\u0438\u0447\u043D\u044B\u0435 \u0437\u0430\u043F\u0438\u0441\u0438"),
                    d?.groups?.map(g => h("option", { value: g.id }, g.name)))),
            h("div", { class: "sn-summary" }, ["reach", "likes", "comments", "shares"].map((k, i) => h("div", null,
                h("b", null, sum(k).toLocaleString("ru")),
                ["Просмотры", "Реакции", "Комментарии", "Пересылки"][i]))),
            h("small", null, "\u041F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 100 \u0437\u0430\u043F\u0438\u0441\u0435\u0439. \u041F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u044B \u0441\u0447\u0438\u0442\u0430\u044E\u0442\u0441\u044F \u043F\u043E \u0443\u043D\u0438\u043A\u0430\u043B\u044C\u043D\u044B\u043C \u0437\u0440\u0438\u0442\u0435\u043B\u044F\u043C \u043A\u0430\u0436\u0434\u043E\u0439 \u0437\u0430\u043F\u0438\u0441\u0438. \u0423\u0434\u0435\u0440\u0436\u0430\u043D\u0438\u0435 \u043A\u043B\u0438\u043F\u043E\u0432 \u0437\u0430 30 \u0434\u043D\u0435\u0439. \u0414\u043E\u0441\u043C\u043E\u0442\u0440\u043E\u043C \u0441\u0447\u0438\u0442\u0430\u0435\u0442\u0441\u044F \u0432\u043E\u0441\u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0434\u0435\u043D\u0438\u0435 \u043E\u0442 95% \u0440\u043E\u043B\u0438\u043A\u0430.")),
        h(TrialComparison, { rows: rows }),
        h(ErrorLine, { error: data.error }),
        result,
        !d && !data.error && h(Loading, null),
        !!d?.invites?.length && h("section", null,
            h("h2", null, "\u041F\u0440\u0438\u0433\u043B\u0430\u0448\u0435\u043D\u0438\u044F \u0432 \u0441\u043E\u0430\u0432\u0442\u043E\u0440\u044B"),
            d.invites.map(x => h("article", null,
                h("a", { href: "/p/" + x.id },
                    "@",
                    x.username,
                    " \u00B7 ",
                    x.title || "Публикация"),
                h("p", null, "\u041F\u043E\u0441\u043B\u0435 \u0441\u043E\u0433\u043B\u0430\u0441\u0438\u044F \u0437\u0430\u043F\u0438\u0441\u044C \u043F\u043E\u044F\u0432\u0438\u0442\u0441\u044F \u0432 \u0432\u0430\u0448\u0435\u043C \u043F\u0440\u043E\u0444\u0438\u043B\u0435 \u0438 \u043B\u0435\u043D\u0442\u0435 \u043F\u043E\u0434\u043F\u0438\u0441\u0447\u0438\u043A\u043E\u0432."),
                h("button", { disabled: busy, onClick: () => send({ action: "accept", post_id: x.id }) }, "\u041F\u0440\u0438\u043D\u044F\u0442\u044C"),
                h("button", { disabled: busy, onClick: () => send({ action: "leave", post_id: x.id }) }, "\u041E\u0442\u043A\u043B\u043E\u043D\u0438\u0442\u044C")))),
        h("section", null,
            h("h2", null, "\u0420\u044F\u0434\u043E\u043C \u0441 \u0432\u0430\u043C\u0438"),
            h("form", { onSubmit: e => { e.preventDefault(); search(String(new FormData(e.currentTarget).get("area")).trim()); } },
                h("input", { name: "area", maxLength: 80, placeholder: "\u0413\u043E\u0440\u043E\u0434 \u0438\u043B\u0438 \u043C\u0435\u0441\u0442\u043E", "aria-label": "\u0413\u043E\u0440\u043E\u0434 \u0438\u043B\u0438 \u043C\u0435\u0441\u0442\u043E" }),
                h("button", { class: "primary" }, "\u041D\u0430\u0439\u0442\u0438")),
            area && d && !d.nearby?.length && !d.local_groups?.length && h("p", null, "\u041F\u043E\u043A\u0430 \u043D\u0435\u0442 \u043F\u043E\u0434\u0445\u043E\u0434\u044F\u0449\u0438\u0445 \u0441\u043E\u0431\u044B\u0442\u0438\u0439 \u0438 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432."),
            d?.local_groups?.map(g => h("p", null,
                h("a", { href: "/c/" + g.slug }, g.name))),
            d?.nearby?.map(e => h("p", null,
                h("a", { href: "/events/" + e.id }, e.title),
                " \u00B7 ",
                new Date(e.starts_at).toLocaleDateString("ru"),
                " \u00B7 ",
                e.place))),
        d && !rows.length && h("section", null, "\u041A\u043E\u0433\u0434\u0430 \u0432\u044B \u043E\u043F\u0443\u0431\u043B\u0438\u043A\u0443\u0435\u0442\u0435 \u043F\u0435\u0440\u0432\u0443\u044E \u0437\u0430\u043F\u0438\u0441\u044C, \u0437\u0434\u0435\u0441\u044C \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F \u0435\u0451 \u043F\u043E\u043A\u0430\u0437\u0430\u0442\u0435\u043B\u0438."),
        rows.map(x => h("section", { key: x.id },
            h("header", null,
                h("a", { href: "/p/" + x.id },
                    h("strong", null, x.title || "Запись №" + x.id)),
                x.trial && h("button", { disabled: busy, onClick: () => send({ action: "publish", post_id: x.id }) }, "\u0417\u0430\u0432\u0435\u0440\u0448\u0438\u0442\u044C \u043F\u0440\u043E\u0431\u043D\u044B\u0439 \u043F\u043E\u043A\u0430\u0437")),
            h("p", null,
                x.reach,
                " \u043F\u0440\u043E\u0441\u043C. \u00B7 ",
                x.likes,
                " \u0440\u0435\u0430\u043A\u0446. \u00B7 ",
                x.comments,
                " \u043A\u043E\u043C\u043C\u0435\u043D\u0442. \u00B7 ",
                x.shares,
                " \u043F\u0435\u0440\u0435\u0441\u044B\u043B\u043E\u043A"),
            x.clips?.map(v => h(Retention, { video: v })),
            !cid && h("details", null,
                h("summary", null, "\u0421\u043E\u0430\u0432\u0442\u043E\u0440\u044B \u0438 \u0442\u043E\u0432\u0430\u0440"),
                h("p", null, "\u0414\u043E \u0442\u0440\u0451\u0445 \u0434\u0440\u0443\u0437\u0435\u0439 \u0441 \u043E\u0442\u043A\u0440\u044B\u0442\u044B\u043C \u043F\u0440\u043E\u0444\u0438\u043B\u0435\u043C. \u041F\u0440\u0430\u0432\u043A\u0430 \u0442\u0435\u043A\u0441\u0442\u0430 \u0438\u043B\u0438 \u0430\u0443\u0434\u0438\u0442\u043E\u0440\u0438\u0438 \u0441\u043D\u0438\u043C\u0430\u0435\u0442 \u0441\u043E\u0430\u0432\u0442\u043E\u0440\u0441\u0442\u0432\u043E."),
                x.partners?.map(q => h("p", null,
                    "@",
                    q.name,
                    " \u00B7 ",
                    q.accepted ? "Соавтор" : "Ожидает",
                    " ",
                    h("button", { disabled: busy, onClick: () => send({ action: "remove", post_id: x.id, username: q.name }) }, "\u0423\u0431\u0440\u0430\u0442\u044C"))),
                h("form", { onSubmit: e => { e.preventDefault(); const username = String(new FormData(e.currentTarget).get("user")).trim(); void send({ action: "invite", post_id: x.id, username }, "Приглашение появится в кабинете друга"); } },
                    h("input", { required: true, name: "user", maxLength: 35, placeholder: "@\u0438\u043C\u044F \u0434\u0440\u0443\u0433\u0430", "aria-label": "\u0418\u043C\u044F \u0434\u0440\u0443\u0433\u0430" }),
                    h("button", { disabled: busy }, "\u041F\u0440\u0438\u0433\u043B\u0430\u0441\u0438\u0442\u044C")),
                (d?.shops?.length || x.product_id) ? h("form", { onSubmit: e => { e.preventDefault(); void send({ action: "product", post_id: x.id, product_id: Number(new FormData(e.currentTarget).get("product")) }); } },
                    h("select", { "aria-label": "\u0422\u043E\u0432\u0430\u0440", name: "product", value: x.product_id || 0 },
                        h("option", { value: "0" }, "\u0411\u0435\u0437 \u0442\u043E\u0432\u0430\u0440\u0430"),
                        d?.shops?.map(i => h("option", { value: i.id }, i.title))),
                    h("button", { disabled: busy }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C")) : h("a", { href: "/market" }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0441\u0432\u043E\u0439 \u0442\u043E\u0432\u0430\u0440 \u0432 \u041C\u0430\u0440\u043A\u0435\u0442")))));
}
export function StudioGroup({ id }) {
    const data = useLoad(() => get("/studio?panel=1&community=" + id), [id]);
    const { busy, result, send } = useAction(data.reload);
    const [key] = useState(() => crypto.randomUUID());
    const d = data.data, r = d?.rules;
    if (!d || (!d.manage && !d.price && !d.until))
        return null;
    return h("details", { class: "sn-studio sn-panel" },
        h("summary", null, d.manage ? "Правила, заявки и подписка" : "Подписка на материалы"),
        result,
        h(ErrorLine, { error: data.error }),
        r && h(Fragment, null,
            h("p", null,
                "\u0423\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0438 \u00B7 ",
                r.members,
                "\u3000\u0417\u0430\u044F\u0432\u043A\u0438 \u00B7 ",
                r.pending,
                "\u3000\u041F\u043E\u0434\u043F\u0438\u0441\u043A\u0438 \u00B7 ",
                r.paid),
            h("p", null,
                "\u041F\u0440\u0438\u043D\u044F\u0442\u043E \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438 \u00B7 ",
                r.approved || 0,
                "\u3000\u041E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u043E \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0435\u0432 \u00B7 ",
                r.blocked || 0),
            h("form", { class: "sn-fields", onSubmit: e => { e.preventDefault(); const f = new FormData(e.currentTarget); void send({ action: "rules", community_id: id, words: f.get("words"), links: f.has("links"), auto_days: Number(f.get("days")), price: Number(f.get("price")), city: f.get("city") }); } },
                h("label", null,
                    "\u0413\u043E\u0440\u043E\u0434 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430",
                    h("input", { name: "city", maxLength: 80, defaultValue: r.city || "" })),
                h("label", null,
                    "\u0421\u0442\u043E\u043F-\u0444\u0440\u0430\u0437\u044B \u0434\u043B\u044F \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0435\u0432, \u043F\u043E \u043E\u0434\u043D\u043E\u0439 \u0432 \u0441\u0442\u0440\u043E\u043A\u0435",
                    h("textarea", { name: "words", rows: 3, defaultValue: r.words || "" })),
                h("small", null, "\u041F\u0440\u0438 \u0437\u0430\u0434\u0430\u043D\u043D\u044B\u0445 \u0444\u0440\u0430\u0437\u0430\u0445 \u0442\u0430\u043A\u0436\u0435 \u0431\u043B\u043E\u043A\u0438\u0440\u0443\u044E\u0442\u0441\u044F \u043E\u0434\u0438\u043D\u0430\u043A\u043E\u0432\u044B\u0435 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0438 \u0437\u0430 \u043C\u0438\u043D\u0443\u0442\u0443."),
                h("label", null,
                    h("input", { type: "checkbox", name: "links", checked: r.links || false }),
                    " \u0411\u043B\u043E\u043A\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u0441\u0441\u044B\u043B\u043A\u0438 \u0432 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u044F\u0445"),
                h("label", null,
                    "\u0410\u0432\u0442\u043E\u043F\u0440\u0438\u0451\u043C \u0432 \u0437\u0430\u043A\u0440\u044B\u0442\u0443\u044E \u0433\u0440\u0443\u043F\u043F\u0443 \u0441 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0451\u043D\u043D\u043E\u0439 \u043F\u043E\u0447\u0442\u043E\u0439. \u0412\u043E\u0437\u0440\u0430\u0441\u0442 \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430 \u0432 \u0434\u043D\u044F\u0445, 0 \u043E\u0442\u043A\u043B\u044E\u0447\u0430\u0435\u0442 \u043F\u0440\u0438\u0451\u043C",
                    h("input", { type: "number", name: "days", min: "0", max: "3650", defaultValue: r.auto_days || 0 })),
                h("label", null,
                    "\u0426\u0435\u043D\u0430 \u0437\u0430 30 \u0434\u043D\u0435\u0439 \u0432 \u043C\u043E\u043D\u0435\u0442\u0430\u0445, 0 \u043E\u0442\u043A\u043B\u044E\u0447\u0430\u0435\u0442 \u043F\u0440\u043E\u0434\u0430\u0436\u0438",
                    h("input", { type: "number", name: "price", min: "0", max: "100000", defaultValue: d.price })),
                h("button", { class: "primary", disabled: busy }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043F\u0440\u0430\u0432\u0438\u043B\u0430")),
            h("form", { onSubmit: e => { e.preventDefault(); const form = e.currentTarget, body = String(new FormData(form).get("body")); if (confirm("Опубликовать материал для платных подписчиков?"))
                    void send({ action: "note", community_id: id, body }); } },
                h("textarea", { required: true, name: "body", placeholder: "\u041C\u0430\u0442\u0435\u0440\u0438\u0430\u043B \u0434\u043B\u044F \u043F\u043E\u0434\u043F\u0438\u0441\u0447\u0438\u043A\u043E\u0432", maxLength: 3000 }),
                h("button", { disabled: busy }, "\u041E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u0442\u044C"))),
        !d.manage && (d.until ? h("p", null,
            "\u041E\u0442\u043A\u0440\u044B\u0442\u043E \u0434\u043E ",
            new Date(d.until).toLocaleString("ru")) : d.member ? h("button", { class: "primary", disabled: busy, onClick: () => { if (confirm("Списать " + d.price + " монет за 30 дней доступа без автопродления?"))
                void send({ action: "pass", community_id: id, price: d.price, key }); } },
            "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043D\u0430 30 \u0434\u043D\u0435\u0439 \u00B7 ",
            d.price,
            " \u043C\u043E\u043D\u0435\u0442") : h("p", null, "\u0414\u043B\u044F \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0438 \u0432\u0441\u0442\u0443\u043F\u0438\u0442\u0435 \u0432 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u043E.")),
        d.notes?.map(n => h("article", { key: n.id },
            h("small", null, new Date(n.created_at).toLocaleDateString("ru")),
            h("p", null, n.body))));
}
export function Credit({ item, compact = false }) {
    const me = useMe(), s = item.studio;
    const [key] = useState(() => crypto.randomUUID());
    const [sent, set] = useState(false);
    const { busy, result, send } = useAction(() => set(true));
    if (item.community)
        return null;
    return h("div", { class: "sn-credit" },
        s?.trial && h("a", { href: "/studio/insights" }, "\u041F\u0440\u043E\u0431\u043D\u044B\u0439 \u043F\u043E\u043A\u0430\u0437"),
        s?.partners?.map(name => h("a", { href: "/u/" + name },
            "+ @",
            name)),
        s?.product && h("a", { href: "/market?product=" + s.product.id },
            s.product.title,
            " \u00B7 ",
            s.product.price,
            " ",
            s.product.stock ? "монет" : "монет · нет в наличии"),
        !compact && me && me.id !== item.author.id && h("details", null,
            h("summary", null, "\u041F\u043E\u0434\u0434\u0435\u0440\u0436\u0430\u0442\u044C \u0430\u0432\u0442\u043E\u0440\u0430"),
            h("p", { class: "muted" }, "\u041F\u043E\u0434 \u0437\u0430\u043F\u0438\u0441\u044C\u044E \u043F\u0435\u0440\u0435\u0432\u043E\u0434 \u043D\u0435 \u043F\u043E\u044F\u0432\u0438\u0442\u0441\u044F. \u0410\u0432\u0442\u043E\u0440 \u0443\u0432\u0438\u0434\u0438\u0442 \u0432\u0430\u0448\u0435 \u0438\u043C\u044F \u0432 \u043A\u043E\u0448\u0435\u043B\u044C\u043A\u0435 \u0438 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u0438."),
            h("form", { onSubmit: e => {
                    e.preventDefault();
                    if (sent || busy)
                        return;
                    const form = e.currentTarget, amount = Number(new FormData(form).get("sum"));
                    void send({ to_user_id: item.author.id, amount, memo: "Поддержка автора", idempotency_key: key }, "Перевод выполнен", "/wallet/transfer", async () => {
                        if (!await confirmTransfer({ amount, recipient: "@" + item.author.username, kind: "person" }))
                            return false;
                        return form.isConnected && currentUser()?.id === me.id;
                    });
                } },
                h("input", { type: "number", min: "1", max: "1000000", required: true, disabled: sent || busy, name: "sum", "aria-label": "\u041C\u043E\u043D\u0435\u0442\u044B", defaultValue: 10 }),
                h("button", { disabled: sent || busy }, "\u041F\u0435\u0440\u0435\u0432\u0435\u0441\u0442\u0438 \u043C\u043E\u043D\u0435\u0442\u044B")),
            result),
        !compact && me && s?.partners?.includes(me.username) && h("button", { disabled: busy || sent, onClick: () => send({ action: "leave", post_id: item.id }, "Соавторство снято") }, "\u0412\u044B\u0439\u0442\u0438 \u0438\u0437 \u0441\u043E\u0430\u0432\u0442\u043E\u0440\u043E\u0432"));
}
