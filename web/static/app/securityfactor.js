import { h, Fragment } from "../vendor/preact/index.js";
import { useRef, useState } from "../vendor/preact/hooks.js";
import { get, post } from "./api.js";
import { loadMe, useMe } from "./session.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
import { tr, useLocale } from "./i18n.js";
export function SecurityFactor() {
    useLocale();
    const me = useMe();
    const dialog = useRef(null);
    const [password, setPassword] = useState("");
    const [code, setCode] = useState("");
    const [secret, setSecret] = useState("");
    const [codes, setCodes] = useState([]);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const [mode, setMode] = useState("setup");
    const methods = useLoad(() => get("/users/me/security-methods"), []);
    function clear() { setPassword(""); setCode(""); setSecret(""); setCodes([]); setError(null); }
    async function submit(e) { e.preventDefault(); if (busy)
        return; setBusy(true); setError(null); try {
        if (mode === "disable") {
            await post("/users/me/2fa/disable", { password, code });
            await loadMe();
            dialog.current?.close();
        }
        else if (!secret) {
            const r = await post("/users/me/2fa/setup", { password });
            setSecret(r.secret);
            setPassword("");
        }
        else {
            const r = await post("/users/me/2fa/enable", { code });
            setCodes(r.backup_codes);
            setSecret("");
            setCode("");
            await loadMe();
        }
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    if (methods.error)
        return h("section", null,
            h(ErrorLine, { error: methods.error }),
            h("button", { class: "ghost", onClick: methods.reload }, tr("Повторить загрузку настроек защиты")));
    if (!methods.data)
        return h(Loading, null);
    if (!methods.data.local_password)
        return h("div", { class: "security-factor" },
            h("div", { class: "security-status" },
                h("strong", null, methods.data.mango_linked ? tr("Ваша защита — в Mango ID") : tr("Защита управляется сервисом входа")),
                h("p", { class: "muted" }, tr("Пароль, двухфакторный вход и ключи доступа настраиваются там, где вы входите в аккаунт. При необходимости Mango ID попросит ваш обычный пароль."))),
            methods.data.mango_security_url ? h("a", { class: "primary", href: methods.data.mango_security_url, "data-external": true, target: "_blank", rel: "noopener noreferrer" }, tr("Настроить защиту в Mango ID ↗")) : h("p", null, tr("Откройте настройки безопасности вашего сервиса входа.")),
            h("p", { class: "muted" }, tr("После настройки вернитесь в эту вкладку. Статус двухфакторной защиты Mango ID здесь автоматически не проверяется.")));
    return h("div", { class: "security-factor" },
        h("div", { class: "security-status" },
            h("strong", null, me.two_factor_enabled ? tr("Двухфакторная защита включена") : tr("Защиту можно усилить")),
            h("p", { class: "muted" }, me.two_factor_enabled ? tr("При входе требуется код из приложения-аутентификатора.") : tr("Подключите подтверждение входа одноразовым кодом."))),
        h("div", { class: "settings-row" },
            h("span", null, tr("Двухфакторная аутентификация")),
            h("button", { class: "ghost", onClick: () => { clear(); setMode(me.two_factor_enabled ? "disable" : "setup"); dialog.current?.showModal(); } }, me.two_factor_enabled ? tr("Отключить") : tr("Настроить"))),
        h("dialog", { ref: dialog, class: "music-dialog", "aria-label": tr("Двухфакторная аутентификация"), onClose: clear, onCancel: e => { if (busy)
                e.preventDefault(); } }, codes.length ? h(Fragment, null,
            h("h2", null, tr("Сохраните резервные коды")),
            h("p", null, tr("Каждый код можно использовать один раз. После закрытия окна коды больше не будут показаны.")),
            h("pre", { class: "backup-codes" }, codes.join("\n")),
            h("button", { class: "primary", onClick: () => dialog.current?.close() }, tr("Я сохранил коды"))) : h("form", { class: "stack", onSubmit: submit },
            h("h2", null, mode === "disable" ? tr("Отключить защиту") : tr("Подключить защиту")),
            !secret && h("label", null,
                tr("Текущий пароль"),
                h("input", { type: "password", autoComplete: "current-password", required: true, value: password, onInput: e => setPassword(e.currentTarget.value) })),
            secret && h(Fragment, null,
                h("p", null, tr("Добавьте ключ в приложение-аутентификатор, затем введите полученный код.")),
                h("code", { class: "totp-secret" }, secret)),
            (secret || mode === "disable") && h("label", null,
                tr("Одноразовый код"),
                h("input", { required: true, inputMode: "numeric", autoComplete: "one-time-code", pattern: "[0-9]{6}", maxLength: 6, value: code, onInput: e => setCode(e.currentTarget.value) })),
            h(ErrorLine, { error: error }),
            h("div", { class: "library-actions" },
                h("button", { class: "primary", disabled: busy }, mode === "disable" ? tr("Отключить") : secret ? tr("Включить") : tr("Продолжить")),
                h("button", { class: "ghost", type: "button", disabled: busy, onClick: () => dialog.current?.close() }, tr("Отмена"))))));
}
