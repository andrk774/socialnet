import { FamilyControls } from "./family.js";
import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, patch } from "./api.js";
import { useMe, loadMe } from "./session.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
const events = {
    family_invite: "Приглашение в семью", family_accept: "Подключена семейная защита", family_mode: "Изменён режим защиты семьи", family_leave: "Завершена семейная связь",
    login_oidc: "Вход через Mango ID", login_mobile: "Вход через Mango ID с телефона",
    register: "Регистрация", login: "Вход", login_failed: "Неудачная попытка входа", login_new_device: "Вход с нового устройства",
    email_verified: "Почта подтверждена", password_reset: "Сброс пароля", password_changed: "Изменение пароля",
    qr_login_approved: "Подтверждён вход по QR-коду", identity_linked: "Связан сервис входа", backup_code_used: "Использован резервный код",
    "2fa_enabled": "Включена двухфакторная защита", "2fa_disabled": "Отключена двухфакторная защита", "2fa_failed": "Ошибка второго фактора",
    session_revoked: "Сеанс завершён", sessions_revoked: "Сеансы завершены", backup_codes_regenerated: "Обновлены резервные коды",
    refresh_token_reuse: "Обнаружено повторное использование токена"
};
function device(agent) {
    const os = /iPhone|iPad/.test(agent) ? "iOS" : /Android|Windows|Linux|Mac OS/.exec(agent)?.[0] ?? "";
    const browser = agent.includes("Edg/") ? "Edge" : /Firefox|Chrome|Safari/.exec(agent)?.[0];
    return [browser, os].filter(Boolean).join(" · ") || "Устройство не определено";
}
function History() {
    const [stack, change] = useState([]);
    const before = stack.at(-1);
    const page = useLoad(() => get("/users/me/login-history?limit=10" + (before ? "&before=" + before : "")), [before]);
    const next = page.data?.next_cursor;
    return h("div", null,
        h(ErrorLine, { error: page.error }),
        !page.data && !page.error && h(Loading, null),
        page.data?.items.length === 0 && h("p", null, "\u0421\u043E\u0431\u044B\u0442\u0438\u0439 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442"),
        page.data?.items.map(e => h("article", { key: e.id },
            h("strong", null, events[e.type] ?? "Событие безопасности"),
            h("time", null, new Date(e.created_at).toLocaleString("ru")),
            h("small", null,
                device(e.user_agent),
                " ",
                e.ip))),
        h("div", { class: "row" },
            !!before && h("button", { onClick: () => change(stack.slice(0, -1)) }, "\u041D\u043E\u0432\u0435\u0435"),
            next && h("button", { onClick: () => change([...stack, next]) }, "\u0421\u0442\u0430\u0440\u0448\u0435")));
}
async function downloadData(id) {
    const [account, sections, apps, stories] = await Promise.all([
        get("/users/me"), get("/users/me/profile-sections"), get("/users/me/authorized-apps"), get("/stories/preferences")
    ]);
    if (account.id !== id)
        throw new Error("Аккаунт изменился. Обновите страницу.");
    const snapshot = { saved_at: new Date().toISOString(), account, sections, apps, stories };
    const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.download = "socialnet-" + account.username + ".json";
    link.href = url;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function AccountCheck() {
    const me = useMe();
    const [familyOpen, showFamily] = useState(false);
    const [show, expand] = useState(false), [busy, wait] = useState(false), [error, fail] = useState(null), [note, say] = useState("");
    const status = useLoad(() => Promise.all([
        get("/users/me"), get("/users/me/security-methods"),
        get("/sessions"), get("/users/me/authorized-apps")
    ]), [me.id, me.two_factor_enabled]);
    const [account, methods, sessions, apps] = status.data ?? [];
    const other = sessions?.items.filter(s => !s.current).length;
    async function apply(family) {
        if (busy)
            return;
        wait(true);
        say("");
        fail(null);
        try {
            if (family) {
                const current = await get("/users/me");
                if (current.id !== me.id)
                    throw new Error("Аккаунт изменился. Обновите страницу.");
                const changes = { searchable: false };
                for (const k of ["profile_visibility", "online_visibility", "friends_visibility", "message_privacy"]) {
                    if (current.privacy[k] === "everyone")
                        changes[k] = "friends";
                }
                await patch("/users/me/privacy", changes);
                await loadMe();
                status.reload();
                say("Ограничения сохранены");
            }
            else
                await downloadData(me.id);
        }
        catch (e) {
            fail(e);
        }
        finally {
            wait(false);
        }
    }
    return h("section", { class: "account-check" },
        h("h2", null, "\u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 \u0431\u0435\u0437\u043E\u043F\u0430\u0441\u043D\u043E\u0441\u0442\u0438"),
        h(ErrorLine, { error: status.error || error }),
        account && methods && h("ul", null,
            h("li", null, account.email_verified ? "Почта подтверждена" : "Подтвердите почту для восстановления доступа."),
            methods.local_password && h("li", null, account.two_factor_enabled ? "Двухфакторная защита включена" : "Включите двухфакторную защиту ниже."),
            methods.mango_security_url && h("li", null,
                h("a", { target: "_blank", rel: "noopener noreferrer", href: methods.mango_security_url }, "\u041F\u0440\u043E\u0432\u0435\u0440\u0438\u0442\u044C \u043A\u043B\u044E\u0447\u0438 \u0434\u043E\u0441\u0442\u0443\u043F\u0430 \u0432 Mango ID")),
            !!other && h("li", null,
                "\u0414\u0440\u0443\u0433\u0438\u0445 \u0441\u0435\u0430\u043D\u0441\u043E\u0432 \u00B7 ",
                other,
                ". \u0417\u0430\u0432\u0435\u0440\u0448\u0438\u0442\u0435 \u043D\u0435\u0437\u043D\u0430\u043A\u043E\u043C\u044B\u0435 \u0441\u0435\u0430\u043D\u0441\u044B \u043D\u0438\u0436\u0435."),
            !!apps?.items.length && h("li", null,
                "\u0414\u043E\u0441\u0442\u0443\u043F \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0439 \u00B7 ",
                apps.items.length,
                ". \u041E\u0442\u0437\u043E\u0432\u0438\u0442\u0435 \u043D\u0435\u043D\u0443\u0436\u043D\u044B\u0435 \u0440\u0430\u0437\u0440\u0435\u0448\u0435\u043D\u0438\u044F \u043D\u0438\u0436\u0435."),
            account.privacy.message_privacy === "everyone" && h("li", null,
                h("a", { href: "/settings?tab=privacy" }, "\u041E\u0433\u0440\u0430\u043D\u0438\u0447\u0438\u0442\u044C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u043E\u0442 \u043D\u0435\u0437\u043D\u0430\u043A\u043E\u043C\u044B\u0445 \u043B\u044E\u0434\u0435\u0439"))),
        h("details", { onToggle: e => expand(e.currentTarget.open) },
            h("summary", null, "\u0418\u0441\u0442\u043E\u0440\u0438\u044F \u0432\u0445\u043E\u0434\u043E\u0432 \u0438 \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u0439"),
            show && h(History, null)),
        h("details", { onToggle: e => showFamily(e.currentTarget.open) },
            h("summary", null, "\u0421\u0435\u043C\u0435\u0439\u043D\u044B\u0435 \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u044B \u0438 \u0440\u043E\u0434\u0438\u0442\u0435\u043B\u044C\u0441\u043A\u0438\u0439 \u043A\u043E\u043D\u0442\u0440\u043E\u043B\u044C"),
            familyOpen && h(FamilyControls, { key: me.id })),
        h("details", null,
            h("summary", null, "\u0421\u0435\u043C\u0435\u0439\u043D\u044B\u0439 \u0440\u0435\u0436\u0438\u043C \u043F\u0440\u0438\u0432\u0430\u0442\u043D\u043E\u0441\u0442\u0438"),
            h("p", null, "\u0421\u043A\u0440\u044B\u0442\u044C \u0430\u043A\u043A\u0430\u0443\u043D\u0442 \u0438\u0437 \u043F\u043E\u0438\u0441\u043A\u0430. \u041E\u0433\u0440\u0430\u043D\u0438\u0447\u0438\u0442\u044C \u043E\u0442\u043A\u0440\u044B\u0442\u044B\u0435 \u043F\u0440\u043E\u0444\u0438\u043B\u044C, \u0441\u043F\u0438\u0441\u043E\u043A \u0434\u0440\u0443\u0437\u0435\u0439, \u0441\u0442\u0430\u0442\u0443\u0441 \u0432 \u0441\u0435\u0442\u0438 \u0438 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u043A\u0440\u0443\u0433\u043E\u043C \u0434\u0440\u0443\u0437\u0435\u0439. \u0411\u043E\u043B\u0435\u0435 \u0441\u0442\u0440\u043E\u0433\u0438\u0435 \u043E\u0433\u0440\u0430\u043D\u0438\u0447\u0435\u043D\u0438\u044F \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u0442\u0441\u044F. \u0412\u043B\u0430\u0434\u0435\u043B\u0435\u0446 \u043C\u043E\u0436\u0435\u0442 \u0438\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0432 \u043B\u044E\u0431\u043E\u0435 \u0432\u0440\u0435\u043C\u044F."),
            h("button", { class: "ghost", disabled: busy, onClick: () => void apply(true) }, "\u041F\u0440\u0438\u043C\u0435\u043D\u0438\u0442\u044C \u043E\u0433\u0440\u0430\u043D\u0438\u0447\u0435\u043D\u0438\u044F"),
            " ",
            h("a", { href: "/settings?tab=privacy" }, "\u041D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u0432\u0440\u0443\u0447\u043D\u0443\u044E")),
        h("details", null,
            h("summary", null, "\u0421\u043A\u0430\u0447\u0430\u0442\u044C \u0434\u0430\u043D\u043D\u044B\u0435 \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430"),
            h("p", null, "JSON \u0441\u043E\u0434\u0435\u0440\u0436\u0438\u0442 \u043B\u0438\u0447\u043D\u044B\u0435 \u0441\u0432\u0435\u0434\u0435\u043D\u0438\u044F, \u0432\u0441\u0435 \u0440\u0430\u0437\u0434\u0435\u043B\u044B \u043F\u0440\u043E\u0444\u0438\u043B\u044F, \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u043F\u0440\u0438\u0432\u0430\u0442\u043D\u043E\u0441\u0442\u0438 \u0438 \u0441\u043F\u0438\u0441\u043E\u043A \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0451\u043D\u043D\u044B\u0445 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0439. \u041F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438 \u0438 \u043F\u0435\u0440\u0435\u043F\u0438\u0441\u043A\u0430 \u0432 \u0444\u0430\u0439\u043B \u043D\u0435 \u0432\u0445\u043E\u0434\u044F\u0442. \u0425\u0440\u0430\u043D\u0438\u0442\u0435 \u0435\u0433\u043E \u0432 \u0431\u0435\u0437\u043E\u043F\u0430\u0441\u043D\u043E\u043C \u043C\u0435\u0441\u0442\u0435."),
            h("button", { class: "ghost", disabled: busy, onClick: () => void apply(false) }, "\u0421\u043A\u0430\u0447\u0430\u0442\u044C JSON")),
        h("p", { role: "status" }, note));
}
