import { h, Fragment } from '../vendor/preact/index.js';
import { useEffect, useRef, useState } from '../vendor/preact/hooks.js';
import { get, post } from './api.js';
import { ErrorLine } from './ui.js';
import { tr, translate, useLocale } from './i18n.js';
const labels = { pending: 'Ожидает решения', approved: 'Согласовано', rejected: 'Отклонено', cancelled: 'Отменено', approve: 'Согласовать', reject: 'Отклонить', cancel: 'Отменить' };
export function WorkflowsPage({ myId }) {
    const locale = useLocale();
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
    const person = (id) => data?.members.find(m => m.id === id)?.username ?? translate('workflow.member', { id });
    return h("section", { class: "discover" },
        h("header", { class: "discover-hero" },
            h("div", null,
                h("span", { class: "discover-eyebrow" }, "MANGO BOT PLATFORM"),
                h("h1", null, tr("Сценарии и согласования")),
                h("p", null, tr("Соберите последовательность решений. Новая заявка проходит этапы по порядку и сохраняет историю согласования.")))),
        h("label", null,
            tr("Сообщество"),
            h("select", { disabled: busy, value: community, onChange: e => { const id = Number(e.currentTarget.value); setCommunity(id); setHook(null); history.replaceState(null, '', '?community=' + id); } },
                h("option", { value: 0 }, tr("Выберите сообщество")),
                communities.map(c => h("option", { value: c.id }, c.name)))),
        h(ErrorLine, { error: error }),
        h("p", { role: "status" }, tr(notice)),
        hook && h("aside", { class: "workflow-secret", role: "region", "aria-label": tr("Подключение события") },
            h("h2", null, tr("Подключение события")),
            h("p", null, tr("Скопируйте ключ сейчас: повторно он не показывается. Он позволяет запускать только этот сценарий.")),
            h("label", null,
                tr("Адрес для POST-запроса"),
                h("input", { readOnly: true, value: location.origin + '/api/v1/workflow-hooks/' + hook.id })),
            h("label", null,
                tr("Ключ запуска"),
                h("input", { readOnly: true, type: "password", autoComplete: "off", value: hook.token })),
            h("button", { onClick: async () => { try {
                    await navigator.clipboard.writeText(hook.token);
                    setNotice('Ключ скопирован');
                }
                catch (e) {
                    setError(e);
                } } }, tr("Скопировать ключ")),
            h("p", null, tr("Передавайте ключ в Authorization: Bearer, а уникальный event_id — в JSON. Повтор того же события не создаёт новую заявку.")),
            h("button", { onClick: () => setHook(null) }, tr("Закрыть"))),
        community > 0 && !data && h("p", null, tr("Загрузка…")),
        data && h(Fragment, null,
            data.can_edit && h(Fragment, null,
                h("button", { onClick: () => setEdit({ id: 0, name: '', enabled: true, steps: [{ label: tr('Согласование'), approver_id: myId }] }) }, tr("Создать сценарий")),
                edit && h(FlowEditor, { key: edit.id, flow: edit, members: data.members, busy: busy, save: async (flow) => { if (await act('/workflows', flow))
                        setEdit(null); }, cancel: () => setEdit(null) })),
            h("h2", null, tr("Сценарии")),
            data.flows.length === 0 && h("p", null, tr("Администратор может создать первый сценарий.")),
            h("div", { class: "discover-grid" }, data.flows.map(f => h("article", { class: "discover-card", key: f.id },
                h("div", { class: "discover-card-body" },
                    h("h3", null, f.name),
                    h("p", { class: "workflow-trigger-badge" }, f.trigger?.kind === 'interval' ? translate('workflow.interval_badge', { minutes: f.trigger.minutes }) : tr(f.trigger?.kind === 'webhook' ? 'Автоматически · входящее событие' : 'Ручной запуск')),
                    f.enabled && f.trigger?.next_run_at && h("p", null,
                        tr('Следующий запуск:'),
                        " ",
                        new Date(f.trigger.next_run_at).toLocaleString(locale)),
                    f.trigger?.last_error && h("p", { role: "status" }, f.trigger.last_error),
                    h("ol", null, f.steps.map(s => h("li", null,
                        s.label,
                        " \u00B7 ",
                        person(s.approver_id)))),
                    data.can_edit && h("button", { onClick: () => setEdit(f) }, tr("Изменить")),
                    f.enabled ? h(RunForm, { key: f.id, busy: busy, send: (v) => act('/workflow-runs', { ...v, workflow_id: f.id }) }) : h("p", null, tr("Сценарий выключен")))))),
            h("h2", null, tr("Заявки")),
            data.runs.length === 0 && h("p", null, tr("Здесь появятся ваши заявки и назначенные вам согласования.")),
            h("div", { class: "discover-grid" }, data.runs.map(r => h("article", { class: "discover-card", key: r.id },
                h("div", { class: "discover-card-body" },
                    h("h3", null, r.title),
                    h("p", null, r.description),
                    h("strong", null, tr(labels[r.status] ?? r.status)),
                    r.status === 'pending' && h("p", null,
                        translate('workflow.run_step', { step: r.current_step + 1 }),
                        " ",
                        r.steps[r.current_step].label,
                        " \u00B7 ",
                        person(r.steps[r.current_step].approver_id)),
                    h("ol", null, r.decisions.map(d => h("li", null,
                        person(d.actor_id),
                        " \u00B7 ",
                        tr(d.decision === 'approve' ? 'Согласовано' : d.decision === 'reject' ? 'Отклонено' : 'Отменено'),
                        " \u00B7 ",
                        new Date(d.at).toLocaleString(locale),
                        d.comment && h("p", null, d.comment)))),
                    r.status === 'pending' && h("form", { onSubmit: e => { e.preventDefault(); const f = new FormData(e.currentTarget); const button = e.submitter; if (button)
                            void act('/workflow-runs/' + r.id + '/decision', { step: r.current_step, decision: button.value, comment: String(f.get('comment') || '') }); } },
                        h("fieldset", { disabled: busy },
                            h("label", null,
                                tr("Комментарий"),
                                h("textarea", { name: "comment", maxLength: 1000 })),
                            r.steps[r.current_step].approver_id === myId && h(Fragment, null,
                                h("button", { type: "submit", class: "primary", value: "approve" }, tr("Согласовать")),
                                h("button", { type: "submit", value: "reject" }, tr("Отклонить"))),
                            (r.initiator_id === myId || data.can_edit) && h("button", { type: "submit", value: "cancel" }, tr("Отменить заявку"))))))))));
}
function RunForm({ busy, send }) {
    useLocale();
    const id = useRef(crypto.randomUUID());
    return h("form", { onInput: () => { id.current = crypto.randomUUID(); }, onSubmit: async (e) => { e.preventDefault(); const form = e.currentTarget, f = new FormData(form); if (await send({ id: id.current, title: String(f.get('title')), description: String(f.get('description')) })) {
            id.current = crypto.randomUUID();
            form.reset();
        } } },
        h("fieldset", { disabled: busy },
            h("label", null,
                tr("Тема заявки"),
                h("input", { name: "title", maxLength: 160, required: true })),
            h("label", null,
                tr("Описание"),
                h("textarea", { name: "description", maxLength: 4000 })),
            h("button", { class: "primary" }, tr("Запустить согласование"))));
}
function FlowEditor({ flow, members, busy, save, cancel }) {
    useLocale();
    const [draft, setDraft] = useState({ ...flow, steps: flow.steps.map(x => ({ ...x })), trigger: flow.trigger ? { ...flow.trigger, rotate_token: false } : { kind: 'manual', minutes: 60, title: tr('Новая заявка'), description: '' } });
    const dragging = useRef(null);
    const trigger = draft.trigger;
    const setTrigger = (value) => setDraft({ ...draft, trigger: { ...trigger, ...value } });
    const change = (i, value) => setDraft({ ...draft, steps: draft.steps.map((s, n) => n === i ? { ...s, ...value } : s) });
    const move = (i, direction) => { const steps = [...draft.steps], j = i + direction; if (j < 0 || j >= steps.length)
        return; [steps[i], steps[j]] = [steps[j], steps[i]]; setDraft({ ...draft, steps }); };
    const drop = (at) => { const from = dragging.current; dragging.current = null; if (from === null || from === at || busy)
        return; const steps = [...draft.steps]; steps.splice(at, 0, steps.splice(from, 1)[0]); setDraft({ ...draft, steps }); };
    return h("form", { class: "discover-editor workflow-editor", onSubmit: e => { e.preventDefault(); void save(draft); } },
        h("h2", null, tr(draft.id ? 'Редактирование' : 'Новый сценарий')),
        h("fieldset", { disabled: busy },
            h("label", null,
                tr("Название"),
                h("input", { value: draft.name, maxLength: 160, required: true, onInput: e => setDraft({ ...draft, name: e.currentTarget.value }) })),
            h("div", { class: "workflow-canvas" },
                h("section", { class: "workflow-node workflow-trigger" },
                    h("strong", null, tr("Начало")),
                    h("label", null,
                        tr("Запуск"),
                        h("select", { "aria-label": tr("Запуск"), value: trigger.kind, onChange: e => setTrigger({ kind: e.currentTarget.value }) },
                            h("option", { value: "manual" }, tr("Вручную")),
                            h("option", { value: "interval" }, tr("По расписанию")),
                            h("option", { value: "webhook" }, tr("При входящем событии")))),
                    trigger.kind === 'interval' && h(Fragment, null,
                        h("label", null,
                            tr("Интервал, минуты"),
                            h("input", { type: "number", min: 5, max: 10080, required: true, value: trigger.minutes, onInput: e => setTrigger({ minutes: Number(e.currentTarget.value) }) })),
                        h("p", null, tr("Первый запуск — через указанный интервал после сохранения. Пропущенные интервалы объединяются в один запуск."))),
                    trigger.kind !== 'manual' && h(Fragment, null,
                        h("label", null,
                            tr("Тема автоматической заявки"),
                            h("input", { required: true, maxLength: 160, value: trigger.title, onInput: e => setTrigger({ title: e.currentTarget.value }) })),
                        h("label", null,
                            tr("Описание заявки"),
                            h("textarea", { maxLength: 4000, value: trigger.description, onInput: e => setTrigger({ description: e.currentTarget.value }) })),
                        h("p", null, tr("Автозапуск выполняется от вашего имени и остановится при потере прав. Не больше 20 запусков в час на пользователя."))),
                    trigger.kind === 'webhook' && h(Fragment, null,
                        h("p", null, tr("После сохранения получите адрес события и ключ для подключения бота или сервиса.")),
                        draft.id > 0 && h("label", null,
                            h("input", { type: "checkbox", checked: !!trigger.rotate_token, onChange: e => setTrigger({ rotate_token: e.currentTarget.checked }) }),
                            tr("Заменить ключ и отключить прежнее подключение")))),
                draft.steps.map((s, i) => h(Fragment, { key: i },
                    h("div", { "aria-hidden": "true", class: "workflow-arrow" }, "\u2193"),
                    h("section", { class: "workflow-node workflow-approval", onDragOver: e => e.preventDefault(), onDrop: e => { e.preventDefault(); drop(i); } },
                        h("header", null,
                            h("strong", null, translate('workflow.approval_step', { step: i + 1 })),
                            h("button", { type: "button", class: "workflow-drag", draggable: !busy, onDragStart: e => { dragging.current = i; e.dataTransfer?.setData('text/plain', String(i)); }, onDragEnd: () => { dragging.current = null; }, "aria-label": translate('workflow.drag_step', { step: i + 1 }) }, "\u283F")),
                        h("label", null,
                            tr("Название этапа"),
                            h("input", { required: true, maxLength: 160, value: s.label, onInput: e => change(i, { label: e.currentTarget.value }) })),
                        h("label", null,
                            tr("Согласующий"),
                            h("select", { "aria-label": tr("Согласующий"), value: s.approver_id, onChange: e => change(i, { approver_id: Number(e.currentTarget.value) }) }, members.map(m => h("option", { value: m.id }, m.username)))),
                        h("div", { class: "workflow-node-actions" },
                            h("button", { type: "button", disabled: i === 0, onClick: () => move(i, -1), "aria-label": translate('workflow.raise_step', { step: i + 1 }) }, "\u2191"),
                            h("button", { type: "button", disabled: i === draft.steps.length - 1, onClick: () => move(i, 1), "aria-label": translate('workflow.lower_step', { step: i + 1 }) }, "\u2193"),
                            h("button", { type: "button", disabled: draft.steps.length === 1, onClick: () => setDraft({ ...draft, steps: draft.steps.filter((_, n) => n !== i) }) }, tr("Удалить этап")))))),
                h("div", { "aria-hidden": "true", class: "workflow-arrow" }, "\u2193"),
                h("div", { class: "workflow-node workflow-result" }, tr("Результат · согласовано или отклонено"))),
            h("button", { type: "button", disabled: draft.steps.length >= 10, onClick: () => setDraft({ ...draft, steps: [...draft.steps, { label: tr('Согласование'), approver_id: members[0]?.id ?? 0 }] }) }, tr("Добавить этап")),
            h("label", null,
                h("input", { type: "checkbox", checked: draft.enabled, onChange: e => setDraft({ ...draft, enabled: e.currentTarget.checked }) }),
                tr("Сценарий включён")),
            h("p", null, tr("Изменения применяются к новым заявкам. Уже запущенные сохраняют свои этапы.")),
            h("button", { type: "submit", class: "primary" }, tr("Сохранить")),
            h("button", { type: "button", onClick: cancel }, tr("Закрыть"))));
}
