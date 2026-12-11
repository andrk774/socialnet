import { h, Fragment } from '../vendor/preact/index.js';
import { useEffect, useRef, useState } from '../vendor/preact/hooks.js';
import { get, post } from './api.js';
import { ErrorLine } from './ui.js';
const labels = { pending: 'Ожидает решения', approved: 'Согласовано', rejected: 'Отклонено', cancelled: 'Отменено', approve: 'Согласовать', reject: 'Отклонить', cancel: 'Отменить' };
export function WorkflowsPage({ myId }) {
    const [community, setCommunity] = useState(Number(new URLSearchParams(location.search).get('community')) || 0), [communities, setCommunities] = useState([]);
    const [data, setData] = useState(null), [error, setError] = useState(null), [busy, setBusy] = useState(false), [edit, setEdit] = useState(null), [notice, setNotice] = useState('');
    const [hook, setHook] = useState(null);
    const base = '/communities/' + community;
    const load = () => get(base + '/workflows').then(setData);
    useEffect(() => { let live = true; get('/communities').then(x => { if (live)
        setCommunities(x.items); }, e => { if (live)
        setError(e); }); return () => { live = false; }; }, []);
    useEffect(() => { setData(null); setError(null); setEdit(null); if (!community)
        return; let live = true; const update = () => get(base + '/workflows').then(x => { if (live)
        setData(x); }, e => { if (live)
        setError(e); }); void update(); const timer = setInterval(update, 15000); return () => { live = false; clearInterval(timer); }; }, [community]);
    const act = async (path, body) => { if (busy)
        return false; setBusy(true); setError(null); setNotice(''); try {
        const result = await post(base + path, body);
        if (result?.trigger_token)
            setHook({ id: result.id, token: result.trigger_token });
        await load();
        setNotice('Сохранено');
        return true;
    }
    catch (e) {
        setError(e);
        return false;
    }
    finally {
        setBusy(false);
    } };
    const person = (id) => data?.members.find(m => m.id === id)?.username ?? 'Участник №' + id;
    return h("section", { class: "discover" },
        h("header", { class: "discover-hero" },
            h("div", null,
                h("span", { class: "discover-eyebrow" }, "MANGO BOT PLATFORM"),
                h("h1", null, "\u0421\u0446\u0435\u043D\u0430\u0440\u0438\u0438 \u0438 \u0441\u043E\u0433\u043B\u0430\u0441\u043E\u0432\u0430\u043D\u0438\u044F"),
                h("p", null, "\u0421\u043E\u0431\u0435\u0440\u0438\u0442\u0435 \u043F\u043E\u0441\u043B\u0435\u0434\u043E\u0432\u0430\u0442\u0435\u043B\u044C\u043D\u043E\u0441\u0442\u044C \u0440\u0435\u0448\u0435\u043D\u0438\u0439. \u041D\u043E\u0432\u0430\u044F \u0437\u0430\u044F\u0432\u043A\u0430 \u043F\u0440\u043E\u0445\u043E\u0434\u0438\u0442 \u044D\u0442\u0430\u043F\u044B \u043F\u043E \u043F\u043E\u0440\u044F\u0434\u043A\u0443 \u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u0435\u0442 \u0438\u0441\u0442\u043E\u0440\u0438\u044E \u0441\u043E\u0433\u043B\u0430\u0441\u043E\u0432\u0430\u043D\u0438\u044F."))),
        h("label", null,
            "\u0421\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u043E",
            h("select", { disabled: busy, value: community, onChange: e => { const id = Number(e.currentTarget.value); setCommunity(id); setHook(null); history.replaceState(null, '', '?community=' + id); } },
                h("option", { value: 0 }, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u043E"),
                communities.map(c => h("option", { value: c.id }, c.name)))),
        h(ErrorLine, { error: error }),
        h("p", { role: "status" }, notice),
        hook && h("aside", { class: "workflow-secret", role: "region", "aria-label": "\u041F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u044F" },
            h("h2", null, "\u041F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u044F"),
            h("p", null, "\u0421\u043A\u043E\u043F\u0438\u0440\u0443\u0439\u0442\u0435 \u043A\u043B\u044E\u0447 \u0441\u0435\u0439\u0447\u0430\u0441: \u043F\u043E\u0432\u0442\u043E\u0440\u043D\u043E \u043E\u043D \u043D\u0435 \u043F\u043E\u043A\u0430\u0437\u044B\u0432\u0430\u0435\u0442\u0441\u044F. \u041E\u043D \u043F\u043E\u0437\u0432\u043E\u043B\u044F\u0435\u0442 \u0437\u0430\u043F\u0443\u0441\u043A\u0430\u0442\u044C \u0442\u043E\u043B\u044C\u043A\u043E \u044D\u0442\u043E\u0442 \u0441\u0446\u0435\u043D\u0430\u0440\u0438\u0439."),
            h("label", null,
                "\u0410\u0434\u0440\u0435\u0441 \u0434\u043B\u044F POST-\u0437\u0430\u043F\u0440\u043E\u0441\u0430",
                h("input", { readOnly: true, value: location.origin + '/api/v1/workflow-hooks/' + hook.id })),
            h("label", null,
                "\u041A\u043B\u044E\u0447 \u0437\u0430\u043F\u0443\u0441\u043A\u0430",
                h("input", { readOnly: true, type: "password", autoComplete: "off", value: hook.token })),
            h("button", { onClick: async () => { try {
                    await navigator.clipboard.writeText(hook.token);
                    setNotice('Ключ скопирован');
                }
                catch (e) {
                    setError(e);
                } } }, "\u0421\u043A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u043A\u043B\u044E\u0447"),
            h("p", null, "\u041F\u0435\u0440\u0435\u0434\u0430\u0432\u0430\u0439\u0442\u0435 \u043A\u043B\u044E\u0447 \u0432 Authorization: Bearer, \u0430 \u0443\u043D\u0438\u043A\u0430\u043B\u044C\u043D\u044B\u0439 event_id \u2014 \u0432 JSON. \u041F\u043E\u0432\u0442\u043E\u0440 \u0442\u043E\u0433\u043E \u0436\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u044F \u043D\u0435 \u0441\u043E\u0437\u0434\u0430\u0451\u0442 \u043D\u043E\u0432\u0443\u044E \u0437\u0430\u044F\u0432\u043A\u0443."),
            h("button", { onClick: () => setHook(null) }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C")),
        community > 0 && !data && h("p", null, "\u0417\u0430\u0433\u0440\u0443\u0437\u043A\u0430\u2026"),
        data && h(Fragment, null,
            data.can_edit && h(Fragment, null,
                h("button", { onClick: () => setEdit({ id: 0, name: '', enabled: true, steps: [{ label: 'Согласование', approver_id: myId }] }) }, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u0441\u0446\u0435\u043D\u0430\u0440\u0438\u0439"),
                edit && h(FlowEditor, { key: edit.id, flow: edit, members: data.members, busy: busy, save: async (flow) => { if (await act('/workflows', flow))
                        setEdit(null); }, cancel: () => setEdit(null) })),
            h("h2", null, "\u0421\u0446\u0435\u043D\u0430\u0440\u0438\u0438"),
            data.flows.length === 0 && h("p", null, "\u0410\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0442\u043E\u0440 \u043C\u043E\u0436\u0435\u0442 \u0441\u043E\u0437\u0434\u0430\u0442\u044C \u043F\u0435\u0440\u0432\u044B\u0439 \u0441\u0446\u0435\u043D\u0430\u0440\u0438\u0439."),
            h("div", { class: "discover-grid" }, data.flows.map(f => h("article", { class: "discover-card", key: f.id },
                h("div", { class: "discover-card-body" },
                    h("h3", null, f.name),
                    h("p", { class: "workflow-trigger-badge" }, f.trigger?.kind === 'interval' ? 'Автоматически · каждые ' + f.trigger.minutes + ' мин' : f.trigger?.kind === 'webhook' ? 'Автоматически · входящее событие' : 'Ручной запуск'),
                    f.enabled && f.trigger?.next_run_at && h("p", null,
                        "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0439 \u0437\u0430\u043F\u0443\u0441\u043A: ",
                        new Date(f.trigger.next_run_at).toLocaleString()),
                    f.trigger?.last_error && h("p", { role: "status" }, f.trigger.last_error),
                    h("ol", null, f.steps.map(s => h("li", null,
                        s.label,
                        " \u00B7 ",
                        person(s.approver_id)))),
                    data.can_edit && h("button", { onClick: () => setEdit(f) }, "\u0418\u0437\u043C\u0435\u043D\u0438\u0442\u044C"),
                    f.enabled ? h(RunForm, { key: f.id, busy: busy, send: (v) => act('/workflow-runs', { ...v, workflow_id: f.id }) }) : h("p", null, "\u0421\u0446\u0435\u043D\u0430\u0440\u0438\u0439 \u0432\u044B\u043A\u043B\u044E\u0447\u0435\u043D"))))),
            h("h2", null, "\u0417\u0430\u044F\u0432\u043A\u0438"),
            data.runs.length === 0 && h("p", null, "\u0417\u0434\u0435\u0441\u044C \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F \u0432\u0430\u0448\u0438 \u0437\u0430\u044F\u0432\u043A\u0438 \u0438 \u043D\u0430\u0437\u043D\u0430\u0447\u0435\u043D\u043D\u044B\u0435 \u0432\u0430\u043C \u0441\u043E\u0433\u043B\u0430\u0441\u043E\u0432\u0430\u043D\u0438\u044F."),
            h("div", { class: "discover-grid" }, data.runs.map(r => h("article", { class: "discover-card", key: r.id },
                h("div", { class: "discover-card-body" },
                    h("h3", null, r.title),
                    h("p", null, r.description),
                    h("strong", null, labels[r.status]),
                    r.status === 'pending' && h("p", null,
                        "\u042D\u0442\u0430\u043F ",
                        r.current_step + 1,
                        ": ",
                        r.steps[r.current_step].label,
                        " \u00B7 ",
                        person(r.steps[r.current_step].approver_id)),
                    h("ol", null, r.decisions.map(d => h("li", null,
                        person(d.actor_id),
                        " \u00B7 ",
                        d.decision === 'approve' ? 'Согласовано' : d.decision === 'reject' ? 'Отклонено' : 'Отменено',
                        " \u00B7 ",
                        new Date(d.at).toLocaleString(),
                        d.comment && h("p", null, d.comment)))),
                    r.status === 'pending' && h("form", { onSubmit: e => { e.preventDefault(); const f = new FormData(e.currentTarget); const button = e.submitter; if (button)
                            void act('/workflow-runs/' + r.id + '/decision', { step: r.current_step, decision: button.value, comment: String(f.get('comment') || '') }); } },
                        h("fieldset", { disabled: busy },
                            h("label", null,
                                "\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439",
                                h("textarea", { name: "comment", maxLength: 1000 })),
                            r.steps[r.current_step].approver_id === myId && h(Fragment, null,
                                h("button", { type: "submit", class: "primary", value: "approve" }, "\u0421\u043E\u0433\u043B\u0430\u0441\u043E\u0432\u0430\u0442\u044C"),
                                h("button", { type: "submit", value: "reject" }, "\u041E\u0442\u043A\u043B\u043E\u043D\u0438\u0442\u044C")),
                            (r.initiator_id === myId || data.can_edit) && h("button", { type: "submit", value: "cancel" }, "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C \u0437\u0430\u044F\u0432\u043A\u0443")))))))));
}
function RunForm({ busy, send }) {
    const id = useRef(crypto.randomUUID());
    return h("form", { onInput: () => { id.current = crypto.randomUUID(); }, onSubmit: async (e) => { e.preventDefault(); const form = e.currentTarget, f = new FormData(form); if (await send({ id: id.current, title: String(f.get('title')), description: String(f.get('description')) })) {
            id.current = crypto.randomUUID();
            form.reset();
        } } },
        h("fieldset", { disabled: busy },
            h("label", null,
                "\u0422\u0435\u043C\u0430 \u0437\u0430\u044F\u0432\u043A\u0438",
                h("input", { name: "title", maxLength: 160, required: true })),
            h("label", null,
                "\u041E\u043F\u0438\u0441\u0430\u043D\u0438\u0435",
                h("textarea", { name: "description", maxLength: 4000 })),
            h("button", { class: "primary" }, "\u0417\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u044C \u0441\u043E\u0433\u043B\u0430\u0441\u043E\u0432\u0430\u043D\u0438\u0435")));
}
function FlowEditor({ flow, members, busy, save, cancel }) {
    const [draft, setDraft] = useState({ ...flow, steps: flow.steps.map(x => ({ ...x })), trigger: flow.trigger ? { ...flow.trigger, rotate_token: false } : { kind: 'manual', minutes: 60, title: 'Новая заявка', description: '' } });
    const dragging = useRef(null);
    const trigger = draft.trigger;
    const setTrigger = (value) => setDraft({ ...draft, trigger: { ...trigger, ...value } });
    const change = (i, value) => setDraft({ ...draft, steps: draft.steps.map((s, n) => n === i ? { ...s, ...value } : s) });
    const move = (i, direction) => { const steps = [...draft.steps], j = i + direction; if (j < 0 || j >= steps.length)
        return; [steps[i], steps[j]] = [steps[j], steps[i]]; setDraft({ ...draft, steps }); };
    const drop = (at) => { const from = dragging.current; dragging.current = null; if (from === null || from === at || busy)
        return; const steps = [...draft.steps]; steps.splice(at, 0, steps.splice(from, 1)[0]); setDraft({ ...draft, steps }); };
    return h("form", { class: "discover-editor workflow-editor", onSubmit: e => { e.preventDefault(); void save(draft); } },
        h("h2", null, draft.id ? 'Редактирование' : 'Новый сценарий'),
        h("fieldset", { disabled: busy },
            h("label", null,
                "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435",
                h("input", { value: draft.name, maxLength: 160, required: true, onInput: e => setDraft({ ...draft, name: e.currentTarget.value }) })),
            h("div", { class: "workflow-canvas" },
                h("section", { class: "workflow-node workflow-trigger" },
                    h("strong", null, "\u041D\u0430\u0447\u0430\u043B\u043E"),
                    h("label", null,
                        "\u0417\u0430\u043F\u0443\u0441\u043A",
                        h("select", { "aria-label": "\u0417\u0430\u043F\u0443\u0441\u043A", value: trigger.kind, onChange: e => setTrigger({ kind: e.currentTarget.value }) },
                            h("option", { value: "manual" }, "\u0412\u0440\u0443\u0447\u043D\u0443\u044E"),
                            h("option", { value: "interval" }, "\u041F\u043E \u0440\u0430\u0441\u043F\u0438\u0441\u0430\u043D\u0438\u044E"),
                            h("option", { value: "webhook" }, "\u041F\u0440\u0438 \u0432\u0445\u043E\u0434\u044F\u0449\u0435\u043C \u0441\u043E\u0431\u044B\u0442\u0438\u0438"))),
                    trigger.kind === 'interval' && h(Fragment, null,
                        h("label", null,
                            "\u0418\u043D\u0442\u0435\u0440\u0432\u0430\u043B, \u043C\u0438\u043D\u0443\u0442\u044B",
                            h("input", { type: "number", min: 5, max: 10080, required: true, value: trigger.minutes, onInput: e => setTrigger({ minutes: Number(e.currentTarget.value) }) })),
                        h("p", null, "\u041F\u0435\u0440\u0432\u044B\u0439 \u0437\u0430\u043F\u0443\u0441\u043A \u2014 \u0447\u0435\u0440\u0435\u0437 \u0443\u043A\u0430\u0437\u0430\u043D\u043D\u044B\u0439 \u0438\u043D\u0442\u0435\u0440\u0432\u0430\u043B \u043F\u043E\u0441\u043B\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u044F. \u041F\u0440\u043E\u043F\u0443\u0449\u0435\u043D\u043D\u044B\u0435 \u0438\u043D\u0442\u0435\u0440\u0432\u0430\u043B\u044B \u043E\u0431\u044A\u0435\u0434\u0438\u043D\u044F\u044E\u0442\u0441\u044F \u0432 \u043E\u0434\u0438\u043D \u0437\u0430\u043F\u0443\u0441\u043A.")),
                    trigger.kind !== 'manual' && h(Fragment, null,
                        h("label", null,
                            "\u0422\u0435\u043C\u0430 \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u043E\u0439 \u0437\u0430\u044F\u0432\u043A\u0438",
                            h("input", { required: true, maxLength: 160, value: trigger.title, onInput: e => setTrigger({ title: e.currentTarget.value }) })),
                        h("label", null,
                            "\u041E\u043F\u0438\u0441\u0430\u043D\u0438\u0435 \u0437\u0430\u044F\u0432\u043A\u0438",
                            h("textarea", { maxLength: 4000, value: trigger.description, onInput: e => setTrigger({ description: e.currentTarget.value }) })),
                        h("p", null, "\u0410\u0432\u0442\u043E\u0437\u0430\u043F\u0443\u0441\u043A \u0432\u044B\u043F\u043E\u043B\u043D\u044F\u0435\u0442\u0441\u044F \u043E\u0442 \u0432\u0430\u0448\u0435\u0433\u043E \u0438\u043C\u0435\u043D\u0438 \u0438 \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u0441\u044F \u043F\u0440\u0438 \u043F\u043E\u0442\u0435\u0440\u0435 \u043F\u0440\u0430\u0432. \u041D\u0435 \u0431\u043E\u043B\u044C\u0448\u0435 20 \u0437\u0430\u043F\u0443\u0441\u043A\u043E\u0432 \u0432 \u0447\u0430\u0441 \u043D\u0430 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F.")),
                    trigger.kind === 'webhook' && h(Fragment, null,
                        h("p", null, "\u041F\u043E\u0441\u043B\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u044F \u043F\u043E\u043B\u0443\u0447\u0438\u0442\u0435 \u0430\u0434\u0440\u0435\u0441 \u0441\u043E\u0431\u044B\u0442\u0438\u044F \u0438 \u043A\u043B\u044E\u0447 \u0434\u043B\u044F \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u044F \u0431\u043E\u0442\u0430 \u0438\u043B\u0438 \u0441\u0435\u0440\u0432\u0438\u0441\u0430."),
                        draft.id > 0 && h("label", null,
                            h("input", { type: "checkbox", checked: !!trigger.rotate_token, onChange: e => setTrigger({ rotate_token: e.currentTarget.checked }) }),
                            "\u0417\u0430\u043C\u0435\u043D\u0438\u0442\u044C \u043A\u043B\u044E\u0447 \u0438 \u043E\u0442\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u043F\u0440\u0435\u0436\u043D\u0435\u0435 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435"))),
                draft.steps.map((s, i) => h(Fragment, { key: i },
                    h("div", { "aria-hidden": "true", class: "workflow-arrow" }, "\u2193"),
                    h("section", { class: "workflow-node workflow-approval", onDragOver: e => e.preventDefault(), onDrop: e => { e.preventDefault(); drop(i); } },
                        h("header", null,
                            h("strong", null,
                                "\u042D\u0442\u0430\u043F ",
                                i + 1,
                                " \u00B7 \u0441\u043E\u0433\u043B\u0430\u0441\u043E\u0432\u0430\u043D\u0438\u0435"),
                            h("button", { type: "button", class: "workflow-drag", draggable: !busy, onDragStart: e => { dragging.current = i; e.dataTransfer?.setData('text/plain', String(i)); }, onDragEnd: () => { dragging.current = null; }, "aria-label": 'Перетащить этап ' + (i + 1) }, "\u283F")),
                        h("label", null,
                            "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u044D\u0442\u0430\u043F\u0430",
                            h("input", { required: true, maxLength: 160, value: s.label, onInput: e => change(i, { label: e.currentTarget.value }) })),
                        h("label", null,
                            "\u0421\u043E\u0433\u043B\u0430\u0441\u0443\u044E\u0449\u0438\u0439",
                            h("select", { "aria-label": "\u0421\u043E\u0433\u043B\u0430\u0441\u0443\u044E\u0449\u0438\u0439", value: s.approver_id, onChange: e => change(i, { approver_id: Number(e.currentTarget.value) }) }, members.map(m => h("option", { value: m.id }, m.username)))),
                        h("div", { class: "workflow-node-actions" },
                            h("button", { type: "button", disabled: i === 0, onClick: () => move(i, -1), "aria-label": 'Поднять этап ' + (i + 1) }, "\u2191"),
                            h("button", { type: "button", disabled: i === draft.steps.length - 1, onClick: () => move(i, 1), "aria-label": 'Опустить этап ' + (i + 1) }, "\u2193"),
                            h("button", { type: "button", disabled: draft.steps.length === 1, onClick: () => setDraft({ ...draft, steps: draft.steps.filter((_, n) => n !== i) }) }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u044D\u0442\u0430\u043F"))))),
                h("div", { "aria-hidden": "true", class: "workflow-arrow" }, "\u2193"),
                h("div", { class: "workflow-node workflow-result" }, "\u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442 \u00B7 \u0441\u043E\u0433\u043B\u0430\u0441\u043E\u0432\u0430\u043D\u043E \u0438\u043B\u0438 \u043E\u0442\u043A\u043B\u043E\u043D\u0435\u043D\u043E")),
            h("button", { type: "button", disabled: draft.steps.length >= 10, onClick: () => setDraft({ ...draft, steps: [...draft.steps, { label: 'Согласование', approver_id: members[0]?.id ?? 0 }] }) }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u044D\u0442\u0430\u043F"),
            h("label", null,
                h("input", { type: "checkbox", checked: draft.enabled, onChange: e => setDraft({ ...draft, enabled: e.currentTarget.checked }) }),
                "\u0421\u0446\u0435\u043D\u0430\u0440\u0438\u0439 \u0432\u043A\u043B\u044E\u0447\u0451\u043D"),
            h("p", null, "\u0418\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u043F\u0440\u0438\u043C\u0435\u043D\u044F\u044E\u0442\u0441\u044F \u043A \u043D\u043E\u0432\u044B\u043C \u0437\u0430\u044F\u0432\u043A\u0430\u043C. \u0423\u0436\u0435 \u0437\u0430\u043F\u0443\u0449\u0435\u043D\u043D\u044B\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u044E\u0442 \u0441\u0432\u043E\u0438 \u044D\u0442\u0430\u043F\u044B."),
            h("button", { type: "submit", class: "primary" }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C"),
            h("button", { type: "button", onClick: cancel }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C")));
}
