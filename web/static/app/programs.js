import { h, Fragment } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, post, patch } from "./api.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
import { useMe } from "./session.js";
const labels = { pending: "На проверке", accepted: "Принято", rejected: "Отклонено", fixed: "Исправлено", verified: "Проверено повторно", duplicate: "Дубликат" };
const fields = { title: "Краткое описание ошибки", steps: "Шаги воспроизведения", expected: "Ожидаемый результат", actual: "Фактический результат", environment: "Устройство и браузер", version: "Версия сборки", answer: "Ваш ответ" };
export function Programs({ kind }) {
    const [selected, select] = useState(0), [creating, create] = useState(false), [mine, setMine] = useState(false), [before, setBefore] = useState(0);
    const base = `/programs/${kind}`;
    const list = useLoad(() => get(`${base}?mine=${mine}&before=${before}`), [kind, mine, before]);
    const [title, setTitle] = useState(""), [instructions, setInstructions] = useState(""), [version, setVersion] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    if (selected)
        return h(ProgramDetail, { key: selected, kind: kind, id: selected, back: () => { select(0); list.reload(); } });
    return h("section", { class: "library-panel programs" },
        h("div", { class: "row" },
            h("h1", null, kind === "testers" ? "Testers · Бета-тестирование" : "Crowd · Задания"),
            h("button", { class: "primary", onClick: () => create(!creating) }, creating ? "Закрыть форму" : kind === "testers" ? "Создать тестирование" : "Создать задание")),
        h("p", { class: "muted" }, kind === "testers" ? "Проверяйте новые версии, сообщайте об ошибках и следите за исправлениями." : "Выполняйте задания по сбору и разметке данных. Владелец проверит ответ и оставит комментарий. Денежных выплат нет."),
        h(ErrorLine, { error: error ?? list.error }),
        creating && h("form", { class: "stack", onSubmit: async (e) => { e.preventDefault(); if (busy)
                return; setBusy(true); setError(null); try {
                const p = await post(base, { title, instructions, version });
                select(p.id);
                create(false);
            }
            catch (e) {
                setError(e);
            }
            finally {
                setBusy(false);
            } } },
            h("label", null,
                "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435",
                h("input", { required: true, minLength: 3, maxLength: 120, value: title, onInput: e => setTitle(e.currentTarget.value) })),
            h("label", null,
                kind === "testers" ? "Что и как тестировать" : "Инструкция и критерии приёмки",
                h("textarea", { required: true, rows: 6, maxLength: 10000, value: instructions, onInput: e => setInstructions(e.currentTarget.value) })),
            kind === "testers" && h("label", null,
                "\u0412\u0435\u0440\u0441\u0438\u044F \u0441\u0431\u043E\u0440\u043A\u0438",
                h("input", { maxLength: 100, value: version, onInput: e => setVersion(e.currentTarget.value) })),
            h("p", { class: "muted" }, "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0438 \u0438\u043D\u0441\u0442\u0440\u0443\u043A\u0446\u0438\u044F \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B \u0432\u0441\u0435\u043C \u0432\u043E\u0448\u0435\u0434\u0448\u0438\u043C \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F\u043C. \u041D\u0435 \u0440\u0430\u0437\u043C\u0435\u0449\u0430\u0439\u0442\u0435 \u043F\u0430\u0440\u043E\u043B\u0438 \u0438 \u043B\u0438\u0447\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435."),
            h("button", { class: "primary", disabled: busy }, "\u041E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u0442\u044C")),
        h("label", { class: "row" },
            h("input", { type: "checkbox", checked: mine, onChange: e => { setMine(e.currentTarget.checked); setBefore(0); } }),
            "\u0422\u043E\u043B\u044C\u043A\u043E \u043C\u043E\u0438 \u043F\u0440\u043E\u0435\u043A\u0442\u044B"),
        !list.data && !list.error ? h(Loading, null) : list.data?.items.length === 0 ? h("p", { class: "empty" }, "\u0417\u0434\u0435\u0441\u044C \u043F\u043E\u043A\u0430 \u043D\u0435\u0442 \u043F\u0440\u043E\u0435\u043A\u0442\u043E\u0432.") : list.data?.items.map(p => h("article", { class: "program-card", key: p.id },
            h("span", { class: "muted" },
                p.status === "open" ? "Приём открыт" : "Приём закрыт",
                p.version && ` · ${p.version}`),
            h("h2", null, p.title),
            h("p", { class: "post-text" }, p.instructions.slice(0, 220)),
            h("button", { class: "ghost", onClick: () => select(p.id) }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C"))),
        h("div", { class: "row" },
            before > 0 && h("button", { onClick: () => setBefore(0) }, "\u0412 \u043D\u0430\u0447\u0430\u043B\u043E"),
            list.data?.items.length === 50 && h("button", { onClick: () => setBefore(list.data.items[49].id) }, "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0435 \u043F\u0440\u043E\u0435\u043A\u0442\u044B")));
}
function ProgramDetail({ kind, id, back }) {
    const me = useMe();
    const base = `/programs/${kind}/${id}`;
    const project = useLoad(() => get(base), [base]);
    const [before, setBefore] = useState(0);
    const submissions = useLoad(() => get(`${base}/submissions?before=${before}`), [base, before]);
    const [data, setData] = useState({}), [busy, setBusy] = useState(false), [error, setError] = useState(null), [sent, setSent] = useState(false);
    const p = project.data, owner = p?.owner_id === me?.id;
    const keys = kind === "testers" ? ["title", "steps", "expected", "actual", "environment", "version"] : ["answer"];
    return h("section", { class: "library-panel programs" },
        h("button", { class: "link", onClick: back }, "\u2190 \u0412\u0441\u0435 \u043F\u0440\u043E\u0435\u043A\u0442\u044B"),
        h(ErrorLine, { error: error ?? project.error ?? submissions.error }),
        !p ? h(Loading, null) : h(Fragment, null,
            h("h1", null, p.title),
            h("p", { class: "muted" },
                p.version,
                " \u00B7 ",
                p.status === "open" ? "Приём открыт" : "Приём закрыт"),
            h("p", { class: "post-text" }, p.instructions),
            owner && h("button", { disabled: busy, onClick: async () => { setBusy(true); try {
                    await patch(base, { status: p.status === "open" ? "closed" : "open" });
                    project.reload();
                }
                catch (e) {
                    setError(e);
                }
                finally {
                    setBusy(false);
                } } }, p.status === "open" ? "Закрыть приём" : "Открыть приём"),
            !owner && p.status === "open" && !(kind === "crowd" && (sent || submissions.data?.items.length)) && h("form", { class: "stack program-card", onSubmit: async (e) => { e.preventDefault(); if (busy)
                    return; setBusy(true); setError(null); try {
                    await post(`${base}/submissions`, data);
                    setData({});
                    setSent(true);
                    submissions.reload();
                }
                catch (e) {
                    setError(e);
                }
                finally {
                    setBusy(false);
                } } },
                h("h2", null, kind === "testers" ? "Сообщить об ошибке" : "Выполнить задание"),
                keys.map(key => h("label", null,
                    fields[key],
                    h("textarea", { required: true, rows: key === "version" ? 1 : 3, maxLength: 5000, value: data[key] || "", onInput: e => setData({ ...data, [key]: e.currentTarget.value }) }))),
                h("button", { class: "primary", disabled: busy }, "\u041E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u043D\u0430 \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0443")),
            sent && h("p", { role: "status" }, "\u041E\u0442\u0432\u0435\u0442 \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D. \u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442 \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0438 \u043F\u043E\u044F\u0432\u0438\u0442\u0441\u044F \u043D\u0438\u0436\u0435."),
            h("h2", null, owner ? "Ответы участников" : "Мои ответы"),
            submissions.data?.items.length === 0 && h("p", { class: "empty" }, "\u041E\u0442\u0432\u0435\u0442\u043E\u0432 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442."),
            submissions.data?.items.map(s => h(SubmissionCard, { key: s.id, s: s, kind: kind, base: base, owner: !!owner, reload: submissions.reload })),
            h("div", { class: "row" },
                before > 0 && h("button", { onClick: () => setBefore(0) }, "\u041F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 \u043E\u0442\u0432\u0435\u0442\u044B"),
                submissions.data?.items.length === 50 && h("button", { onClick: () => setBefore(submissions.data.items[49].id) }, "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0435 \u043E\u0442\u0432\u0435\u0442\u044B"),
                owner && submissions.data && h("button", { onClick: () => { const blob = new Blob([JSON.stringify({ project: p, submissions: submissions.data.items }, null, 2)], { type: "application/json" }); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `${kind}-${id}-page.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); } }, "\u042D\u043A\u0441\u043F\u043E\u0440\u0442 \u0442\u0435\u043A\u0443\u0449\u0435\u0439 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u044B JSON"))));
}
function SubmissionCard({ s, kind, base, owner, reload }) {
    const [status, setStatus] = useState(s.status), [review, setReview] = useState(s.review), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    return h("article", { class: "program-card" },
        h("strong", null,
            "#",
            s.id,
            " \u00B7 ",
            labels[s.status]),
        h("span", { class: "muted" },
            " \u00B7 \u0423\u0447\u0430\u0441\u0442\u043D\u0438\u043A #",
            s.author_id),
        Object.entries(s.data).map(([k, v]) => h("p", { class: "post-text" },
            h("b", null, fields[k] || k),
            h("br", null),
            v)),
        s.review && h("p", { class: "post-text" },
            "\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439: ",
            s.review),
        owner && h("form", { class: "stack", onSubmit: async (e) => { e.preventDefault(); if (busy)
                return; setBusy(true); try {
                await patch(`${base}/submissions/${s.id}`, { status, review });
                reload();
            }
            catch (e) {
                setError(e);
            }
            finally {
                setBusy(false);
            } } },
            h("label", null,
                "\u0421\u0442\u0430\u0442\u0443\u0441",
                h("select", { "aria-label": "\u0421\u0442\u0430\u0442\u0443\u0441", value: status, onChange: e => setStatus(e.currentTarget.value) }, Object.entries(labels).filter(([k]) => kind === "testers" || ["pending", "accepted", "rejected"].includes(k)).map(([k, v]) => h("option", { value: k }, v)))),
            h("label", null,
                "\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439 \u043F\u0440\u043E\u0432\u0435\u0440\u044F\u044E\u0449\u0435\u0433\u043E",
                h("textarea", { maxLength: 2000, value: review, onInput: e => setReview(e.currentTarget.value) })),
            h(ErrorLine, { error: error }),
            h("button", { disabled: busy }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0443")));
}
