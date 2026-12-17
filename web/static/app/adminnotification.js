import { translate as t } from "./i18n.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useLayoutEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { fullName, post, get } from "./api.js";
import { Avatar, ErrorLine } from "./ui.js";
import { Icon } from "./shellparts.js";
export function AdminNotificationDialog({ users, selection, onClose, onSent }) {
    const dialog = useRef(null);
    const sending = useRef(false);
    const request = useRef(null);
    const [sendEmail, setSendEmail] = useState(false);
    const [kind, setKind] = useState("service");
    const [body, setBody] = useState("");
    const [title, setTitle] = useState("");
    const [period, setPeriod] = useState("");
    const message = [title.trim(), period.trim(), body.trim()].filter(Boolean).join("\n\n");
    const size = Array.from(message).length;
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const sender = kind === "team" ? "Команда SocialNet" : "Сервис SocialNet";
    useLayoutEffect(() => {
        const previous = document.activeElement;
        const element = dialog.current;
        element?.showModal();
        return () => { element?.close(); previous?.focus(); };
    }, []);
    function trapFocus(e) {
        if (e.key !== "Tab")
            return;
        const controls = Array.from(dialog.current?.querySelectorAll('button:not(:disabled), select:not(:disabled), textarea:not(:disabled), input:not(:disabled), a[href], [tabindex="0"]') ?? []).filter(el => el.getClientRects().length > 0);
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (!first) {
            e.preventDefault();
            dialog.current?.focus();
            return;
        }
        if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
            e.preventDefault();
            last.focus();
        }
        else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
        }
    }
    async function send(e) {
        e.preventDefault();
        if (sending.current || !body.trim() || size > 4000)
            return;
        sending.current = true;
        setBusy(true);
        setError(null);
        try {
            const payload = JSON.stringify({ kind, send_email: sendEmail, body: message, ...selection });
            if (request.current?.payload !== payload)
                request.current = { payload, id: crypto.randomUUID() };
            const batch = await post("/admin/notifications", { kind, send_email: sendEmail, body: message, user_ids: selection.user_ids, all: selection.all, scope: selection.scope, request_id: request.current.id });
            onSent(batch.request_id);
        }
        catch (e) {
            setError(e);
        }
        finally {
            sending.current = false;
            setBusy(false);
        }
    }
    return h("dialog", { ref: dialog, class: "admin-edit-dialog admin-notify-dialog", "aria-labelledby": "admin-notify-title", onKeyDown: trapFocus, onCancel: e => { e.preventDefault(); if (!sending.current)
            onClose(); } },
        h("form", { onSubmit: send },
            h("header", null,
                h("div", null,
                    h("span", { class: "admin-eyebrow" }, "\u041E\u0442 \u043A\u043E\u043C\u0430\u043D\u0434\u044B \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F\u043C"),
                    h("h2", { id: "admin-notify-title" }, "\u041E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u0435")),
                h("button", { type: "button", class: "icon-btn", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u0435", disabled: busy, onClick: onClose }, "\u00D7")),
            h("div", { class: "admin-notify-content" },
                h("div", { class: "admin-notify-recipient" },
                    users.length === 1 && !selection.all ? h(Avatar, { user: users[0], size: 48 }) : h(Icon, { name: "bell" }),
                    h("div", null,
                        h("small", null,
                            "\u041F\u043E\u043B\u0443\u0447\u0430\u0442\u0435\u043B\u0438 \u00B7 ",
                            selection.total),
                        h("strong", null, selection.scope ? "По выбранным городам" : selection.all ? "Все доступные пользователи" : selection.total === 1 && users[0] ? fullName(users[0]) : `Выбранные пользователи (${selection.total})`),
                        h("span", { class: "muted" }, selection.scope ? [selection.scope.cities.map(v => v || "Город не указан или скрыт").join(", "), selection.scope.q && "Поиск «" + selection.scope.q + "»", selection.scope.filter === "staff" ? "Модераторы и админы" : selection.scope.filter === "unverified" ? "Почта не подтверждена" : ""].filter(Boolean).join(" · ") : selection.all ? "Весь сайт, включая другие страницы" : users.slice(0, 4).map(u => `@${u.username}`).join(", ")))),
                h("label", null,
                    "\u0422\u0438\u043F \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F",
                    h("select", { "aria-label": "\u0422\u0438\u043F \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F", value: kind, disabled: busy, onChange: e => setKind(e.currentTarget.value) },
                        h("option", { value: "service" }, "\u0421\u043B\u0443\u0436\u0435\u0431\u043D\u043E\u0435 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u0435"),
                        h("option", { value: "team" }, "\u041B\u0438\u0447\u043D\u043E\u0435 \u043E\u0442 \u043A\u043E\u043C\u0430\u043D\u0434\u044B SocialNet"))),
                h("details", { class: "announcement-builder" },
                    h("summary", null, "\u041A\u043E\u043D\u0441\u0442\u0440\u0443\u043A\u0442\u043E\u0440 \u043E\u0431\u044A\u044F\u0432\u043B\u0435\u043D\u0438\u044F"),
                    h("div", { class: "row" }, ["Плановые работы", "Обновление SocialNet", "Работа сервиса восстановлена"].map(text => h("button", { type: "button", key: text, class: "ghost", disabled: busy, onClick: () => setTitle(text) }, text))),
                    h("label", null,
                        "\u0417\u0430\u0433\u043E\u043B\u043E\u0432\u043E\u043A",
                        h("input", { disabled: busy, maxLength: 120, value: title, onInput: e => setTitle(e.currentTarget.value) })),
                    h("label", null,
                        "\u0421\u0440\u043E\u043A\u0438 \u0438 \u0447\u0430\u0441\u043E\u0432\u043E\u0439 \u043F\u043E\u044F\u0441",
                        h("input", { disabled: busy, maxLength: 120, placeholder: "\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440, 15 \u044F\u043D\u0432\u0430\u0440\u044F, 02:00\u201303:00 \u041C\u0421\u041A", value: period, onInput: e => setPeriod(e.currentTarget.value) })),
                    h("small", { class: "muted" }, "\u042D\u0442\u0438 \u0441\u0442\u0440\u043E\u043A\u0438 \u0434\u043E\u0431\u0430\u0432\u044F\u0442\u0441\u044F \u043A \u0442\u0435\u043A\u0441\u0442\u0443. \u041E\u0442\u043F\u0440\u0430\u0432\u043A\u0430 \u043D\u0430\u0447\u0438\u043D\u0430\u0435\u0442\u0441\u044F \u0441\u0440\u0430\u0437\u0443 \u043F\u043E\u0441\u043B\u0435 \u043D\u0430\u0436\u0430\u0442\u0438\u044F \u043A\u043D\u043E\u043F\u043A\u0438.")),
                h("label", null,
                    "\u0422\u0435\u043A\u0441\u0442 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F",
                    h("textarea", { rows: 6, maxLength: 4000, required: true, disabled: busy, value: body, placeholder: "\u041D\u0430\u043F\u0438\u0448\u0438\u0442\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044E\u2026", onInput: e => setBody(e.currentTarget.value), "aria-describedby": "admin-notify-help" })),
                h("div", { class: "admin-notify-counter" },
                    size,
                    " / 4000"),
                h("label", { class: "row" },
                    h("input", { type: "checkbox", checked: sendEmail, disabled: busy, onChange: e => setSendEmail(e.currentTarget.checked), "aria-describedby": "admin-email-help" }),
                    t("notice.email")),
                h("small", { class: "muted", id: "admin-email-help" }, t("notice.emailHint")),
                h("div", { class: "admin-notify-preview" },
                    h(Icon, { name: "bell" }),
                    h("div", null,
                        h("strong", null, sender),
                        h("p", { class: "admin-notification-body" }, message || "Здесь появится текст уведомления"))),
                h("p", { class: "muted", id: "admin-notify-help" }, "\u0422\u0435\u043A\u0441\u0442 \u043F\u043E\u044F\u0432\u0438\u0442\u0441\u044F \u0432 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F\u0445 \u0438 \u0432 \u0434\u0438\u0430\u043B\u043E\u0433\u0435 \u0441 \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u0435\u043B\u0435\u043C \u043D\u0430 \u0441\u0430\u0439\u0442\u0435 \u0438 Android. Push \u043F\u0440\u0438\u0434\u0451\u0442, \u0435\u0441\u043B\u0438 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044C \u0440\u0430\u0437\u0440\u0435\u0448\u0438\u043B \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F."),
                h(ErrorLine, { error: error }),
                error != null && h("p", { class: "muted" }, "\u041E\u0442\u043F\u0440\u0430\u0432\u043A\u0430 \u043D\u0435 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u0430. \u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435 \u0441 \u0442\u0435\u043C \u0436\u0435 \u0442\u0435\u043A\u0441\u0442\u043E\u043C \u2014 \u043F\u043E\u0432\u0442\u043E\u0440\u043D\u044B\u0439 \u0437\u0430\u043F\u0440\u043E\u0441 \u043D\u0435 \u0441\u043E\u0437\u0434\u0430\u0441\u0442 \u043A\u043E\u043F\u0438\u044E.")),
            h("footer", null,
                h("button", { type: "button", class: "ghost", disabled: busy, onClick: onClose }, "\u041E\u0442\u043C\u0435\u043D\u0430"),
                h("button", { class: "primary", disabled: busy || !body.trim() || size > 4000 }, busy ? "Отправляю…" : `Отправить (${selection.total})`))));
}
export function AdminNotificationProgress({ requestId, onDismiss }) {
    const [batch, setBatch] = useState(null);
    const [error, setError] = useState(null);
    useEffect(() => {
        let live = true;
        let timer;
        async function poll() { try {
            const b = await get(`/admin/notifications/${requestId}`);
            if (!live)
                return;
            setBatch(b);
            setError(null);
            if (b.status !== "queued")
                return;
        }
        catch (e) {
            if (live)
                setError(e);
        } if (live)
            timer = setTimeout(poll, 2000); }
        void poll();
        return () => { live = false; clearTimeout(timer); };
    }, [requestId]);
    return h("section", { class: "admin-batch-progress", "aria-label": "\u0420\u0430\u0441\u0441\u044B\u043B\u043A\u0430 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u0439" },
        h("strong", null, batch?.status === "completed" ? "Рассылка завершена" : batch?.status === "cancelled" ? "Рассылка остановлена: права отправителя изменились" : "Отправка уведомлений"),
        h("p", { role: "status" }, batch ? `Сохранено в уведомлениях и сообщениях: ${batch.processed - batch.skipped} из ${batch.total}. Пропущено недоступных аккаунтов: ${batch.skipped}.` : "Загрузка состояния…"),
        batch?.send_email && h("p", null, t("notice.emailStatus", { count: batch.email_queued })),
        batch && h("progress", { value: batch.processed, max: batch.total }),
        h("p", { class: "muted" }, "\u0420\u0430\u0441\u0441\u044B\u043B\u043A\u0430 \u043F\u0440\u043E\u0434\u043E\u043B\u0436\u0438\u0442\u0441\u044F \u043D\u0430 \u0441\u0435\u0440\u0432\u0435\u0440\u0435 \u043F\u043E\u0441\u043B\u0435 \u0437\u0430\u043A\u0440\u044B\u0442\u0438\u044F \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u044B. \u041F\u043E\u043B\u0443\u0447\u0435\u043D\u0438\u0435 push \u0437\u0430\u0432\u0438\u0441\u0438\u0442 \u043E\u0442 \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043A \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0430."),
        h(ErrorLine, { error: error }),
        batch?.status !== "queued" && batch && h("button", { class: "ghost", onClick: onDismiss }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442"));
}
