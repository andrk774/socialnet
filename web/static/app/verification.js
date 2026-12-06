import { guardedHref } from "./link-safety.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";
import { ErrorLine, Loading, Empty, useLoad, Time } from "./ui.js";
const labels = { none: "Заявка ещё не подана", pending: "На рассмотрении", approved: "Страница подтверждена", rejected: "Заявка отклонена", revoked: "Отметка снята" };
export function VerificationSettings() {
    const data = useLoad(() => get("/users/me/verification"), []);
    const [category, setCategory] = useState("person"), [url, setURL] = useState(""), [statement, setStatement] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const value = data.data;
    return h("section", { class: "verification-page" },
        h("h1", null, "\u0412\u0435\u0440\u0438\u0444\u0438\u043A\u0430\u0446\u0438\u044F \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u044B"),
        h("p", null, "\u0413\u0430\u043B\u043E\u0447\u043A\u0430 \u043E\u0437\u043D\u0430\u0447\u0430\u0435\u0442, \u0447\u0442\u043E \u0430\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0446\u0438\u044F \u043F\u0440\u043E\u0432\u0435\u0440\u0438\u043B\u0430 \u043F\u0440\u0438\u043D\u0430\u0434\u043B\u0435\u0436\u043D\u043E\u0441\u0442\u044C \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u044B \u0447\u0435\u043B\u043E\u0432\u0435\u043A\u0443 \u0438\u043B\u0438 \u043E\u0440\u0433\u0430\u043D\u0438\u0437\u0430\u0446\u0438\u0438. \u041E\u043D\u0430 \u043D\u0435 \u0434\u0430\u0451\u0442 \u0434\u043E\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u044C\u043D\u044B\u0445 \u043F\u0440\u0430\u0432 \u0438 \u043D\u0435 \u044F\u0432\u043B\u044F\u0435\u0442\u0441\u044F \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0435\u0439 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0439."),
        h("p", null, "\u0423\u043A\u0430\u0436\u0438\u0442\u0435 \u043F\u0443\u0431\u043B\u0438\u0447\u043D\u044B\u0439 \u0441\u0430\u0439\u0442 \u0438\u043B\u0438 \u043F\u0440\u043E\u0444\u0438\u043B\u044C, \u0433\u0434\u0435 \u0435\u0441\u0442\u044C \u043E\u0431\u0440\u0430\u0442\u043D\u0430\u044F \u0441\u0441\u044B\u043B\u043A\u0430 \u043D\u0430 \u0432\u0430\u0448\u0443 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0443 SocialNet. \u041D\u0435 \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u044F\u0439\u0442\u0435 \u043F\u0430\u0441\u043F\u043E\u0440\u0442\u0430, \u043F\u0430\u0440\u043E\u043B\u0438 \u0438 \u0434\u0440\u0443\u0433\u0438\u0435 \u0437\u0430\u043A\u0440\u044B\u0442\u044B\u0435 \u0441\u0432\u0435\u0434\u0435\u043D\u0438\u044F."),
        h(ErrorLine, { error: error || data.error }),
        !value && !data.error && h(Loading, null),
        value && h(Fragment, null,
            h("p", { class: "verification-status", role: "status" }, labels[value.status] ?? value.status),
            value.reason && h("p", null,
                "\u041E\u0441\u043D\u043E\u0432\u0430\u043D\u0438\u0435 \u0440\u0435\u0448\u0435\u043D\u0438\u044F: ",
                value.reason),
            value.status !== "pending" && value.status !== "approved" && h("form", { onSubmit: async (e) => { e.preventDefault(); if (busy)
                    return; setBusy(true); setError(null); try {
                    await put("/users/me/verification", { category, evidence_url: url, statement });
                    data.reload();
                }
                catch (e) {
                    setError(e);
                }
                finally {
                    setBusy(false);
                } } },
                h("label", null,
                    "\u041A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044F",
                    h("select", { value: category, onChange: e => setCategory(e.currentTarget.value) },
                        h("option", { value: "person" }, "\u041F\u0443\u0431\u043B\u0438\u0447\u043D\u0430\u044F \u043B\u0438\u0447\u043D\u043E\u0441\u0442\u044C"),
                        h("option", { value: "creator" }, "\u0410\u0432\u0442\u043E\u0440 \u0438\u043B\u0438 \u0438\u0441\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u044C"),
                        h("option", { value: "organization" }, "\u041E\u0440\u0433\u0430\u043D\u0438\u0437\u0430\u0446\u0438\u044F"))),
                h("label", null,
                    "\u0421\u0441\u044B\u043B\u043A\u0430, \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0430\u044E\u0449\u0430\u044F \u043F\u0440\u0438\u043D\u0430\u0434\u043B\u0435\u0436\u043D\u043E\u0441\u0442\u044C \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u044B",
                    h("input", { required: true, type: "url", placeholder: "https://\u2026", maxLength: 2048, value: url, onInput: e => setURL(e.currentTarget.value) })),
                h("label", null,
                    "\u041A\u0430\u043A \u043F\u0440\u043E\u0432\u0435\u0440\u0438\u0442\u044C, \u0447\u0442\u043E \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0430 \u043F\u0440\u0438\u043D\u0430\u0434\u043B\u0435\u0436\u0438\u0442 \u0432\u0430\u043C",
                    h("textarea", { required: true, minLength: 20, maxLength: 2000, rows: 4, value: statement, onInput: e => setStatement(e.currentTarget.value) })),
                h("p", { class: "muted" }, "\u041F\u043E\u0441\u043B\u0435 \u043E\u0442\u043A\u0430\u0437\u0430 \u0438\u043B\u0438 \u0441\u043D\u044F\u0442\u0438\u044F \u043E\u0442\u043C\u0435\u0442\u043A\u0438 \u043F\u043E\u0432\u0442\u043E\u0440\u043D\u0430\u044F \u0437\u0430\u044F\u0432\u043A\u0430 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430 \u0447\u0435\u0440\u0435\u0437 7 \u0434\u043D\u0435\u0439. \u0421\u0442\u0430\u0442\u0443\u0441 \u0438 \u0440\u0435\u0448\u0435\u043D\u0438\u0435 \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F \u0437\u0434\u0435\u0441\u044C."),
                h("button", { class: "primary", disabled: busy }, busy ? "Отправка…" : "Подать заявку"))));
}
export function VerificationAdmin() {
    const [status, setStatus] = useState("pending");
    return h("section", { class: "verification-page" },
        h("h2", null, "\u0412\u0435\u0440\u0438\u0444\u0438\u043A\u0430\u0446\u0438\u044F"),
        h("p", { class: "muted" }, "\u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u043F\u0440\u0438\u043D\u0430\u0434\u043B\u0435\u0436\u043D\u043E\u0441\u0442\u044C \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u044B \u043F\u043E \u043D\u0435\u0437\u0430\u0432\u0438\u0441\u0438\u043C\u043E\u043C\u0443 \u0438\u0441\u0442\u043E\u0447\u043D\u0438\u043A\u0443 \u0438 \u043E\u0431\u0440\u0430\u0442\u043D\u043E\u0439 \u0441\u0441\u044B\u043B\u043A\u0435. \u041E\u0442\u043C\u0435\u0442\u043A\u0438 \u043A\u043E\u043C\u0430\u043D\u0434\u044B \u0438 \u0441\u0435\u0440\u0432\u0438\u0441\u0430 \u0443\u043F\u0440\u0430\u0432\u043B\u044F\u044E\u0442\u0441\u044F \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u043E \u0432 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0435 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F."),
        h("nav", { class: "hub-tabs", "aria-label": "\u0421\u0442\u0430\u0442\u0443\u0441\u044B \u0432\u0435\u0440\u0438\u0444\u0438\u043A\u0430\u0446\u0438\u0438" }, ["pending", "approved", "rejected", "revoked"].map(s => h("button", { "aria-pressed": s === status, onClick: () => setStatus(s) }, labels[s]))),
        h(VerificationQueue, { key: status, status: status }));
}
function VerificationQueue({ status }) {
    const [before, setBefore] = useState(null);
    const data = useLoad(() => get(`/admin/verifications?status=${status}&limit=20${before ? `&before=${before}` : ""}`), [before]);
    return h(Fragment, null,
        h(ErrorLine, { error: data.error }),
        !data.data && !data.error && h(Loading, null),
        data.data?.items.map(v => h(VerificationReview, { key: `${v.user_id}:${v.status}`, value: v, refresh: data.reload })),
        data.data && !data.data.items.length && h(Empty, null, "\u0412 \u044D\u0442\u043E\u043C \u0441\u043F\u0438\u0441\u043A\u0435 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0437\u0430\u044F\u0432\u043E\u043A."),
        h("div", { class: "library-actions" },
            before && h("button", { class: "ghost", onClick: () => setBefore(null) }, "\u0412 \u043D\u0430\u0447\u0430\u043B\u043E \u0441\u043F\u0438\u0441\u043A\u0430"),
            data.data?.next_cursor && h("button", { class: "ghost", onClick: () => setBefore(data.data.next_cursor) }, "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0430\u044F \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0430")));
}
function VerificationReview({ value: v, refresh }) {
    const [reason, setReason] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    async function decide(status) { if (busy)
        return; setBusy(true); setError(null); try {
        await put(`/admin/verifications/${v.user_id}`, { status, reason });
        window.dispatchEvent(new Event("socialnet-account-labels-changed"));
        refresh();
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    return h("article", { class: "verification-review" },
        h("h3", null,
            h("a", { href: `/u/${v.username}` },
                v.name,
                " \u00B7 @",
                v.username)),
        h("small", null,
            h(Time, { iso: v.submitted_at })),
        h("p", null, v.statement),
        h("a", { href: guardedHref(v.evidence_url), target: "_blank", rel: "noopener noreferrer" }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0430\u044E\u0449\u0443\u044E \u0441\u0441\u044B\u043B\u043A\u0443 \u2197"),
        v.reason && h("p", null, v.reason),
        h(ErrorLine, { error: error }),
        ["pending", "approved"].includes(v.status) && h(Fragment, null,
            h("label", null,
                "\u041E\u0441\u043D\u043E\u0432\u0430\u043D\u0438\u0435 \u0440\u0435\u0448\u0435\u043D\u0438\u044F (\u0432\u0438\u0434\u043D\u043E \u0437\u0430\u044F\u0432\u0438\u0442\u0435\u043B\u044E)",
                h("textarea", { minLength: 10, maxLength: 1000, value: reason, onInput: e => setReason(e.currentTarget.value), rows: 2 })),
            h("div", { class: "library-actions" }, v.status === "pending" ? h(Fragment, null,
                h("button", { class: "primary", disabled: busy || reason.trim().length < 10, onClick: () => void decide("approved") }, "\u041F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044C"),
                h("button", { class: "ghost", disabled: busy || reason.trim().length < 10, onClick: () => void decide("rejected") }, "\u041E\u0442\u043A\u043B\u043E\u043D\u0438\u0442\u044C")) : h("button", { class: "ghost", disabled: busy || reason.trim().length < 10, onClick: () => void decide("revoked") }, "\u0421\u043D\u044F\u0442\u044C \u043E\u0442\u043C\u0435\u0442\u043A\u0443"))));
}
