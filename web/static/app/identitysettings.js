import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, post } from "./api.js";
import { ErrorLine, useLoad } from "./ui.js";
export function IdentityLinkSettings() {
    const load = useLoad(() => get("/auth/providers"), []);
    const methods = useLoad(() => get("/users/me/security-methods"), []);
    const [password, setPassword] = useState("");
    const [code, setCode] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    if (!load.data?.providers.length)
        return null;
    if (!methods.data)
        return methods.error ? h(ErrorLine, { error: methods.error }) : null;
    if (!methods.data.local_password)
        return h("section", null,
            h("h2", null, "\u0421\u043F\u043E\u0441\u043E\u0431 \u0432\u0445\u043E\u0434\u0430"),
            h("p", null, methods.data.mango_linked ? "Mango ID уже связан с вашим профилем SocialNet. Используйте «Войти с Mango ID», чтобы входить с тем же аккаунтом и паролем." : "Этот профиль использует внешний сервис входа."));
    async function link(id) { setBusy(true); setError(null); try {
        const result = await post(`/auth/oidc/${id}/link`, { password, code });
        setPassword("");
        setCode("");
        location.assign(result.url);
    }
    catch (e) {
        setError(e);
        setBusy(false);
    } }
    return h("section", null,
        h("h2", null, "\u0421\u0432\u044F\u0437\u0430\u0442\u044C \u0430\u043A\u043A\u0430\u0443\u043D\u0442 \u0441 \u0441\u0435\u0440\u0432\u0438\u0441\u043E\u043C \u0432\u0445\u043E\u0434\u0430"),
        h("p", null, "\u041F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u0435 \u043F\u0430\u0440\u043E\u043B\u044C \u0442\u0435\u043A\u0443\u0449\u0435\u0433\u043E \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430, \u0437\u0430\u0442\u0435\u043C \u0432\u043E\u0439\u0434\u0438\u0442\u0435 \u0443 \u043F\u0440\u043E\u0432\u0430\u0439\u0434\u0435\u0440\u0430. \u0412\u0430\u0448 \u043F\u0440\u043E\u0444\u0438\u043B\u044C \u0438 \u0434\u0430\u043D\u043D\u044B\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u0442\u0441\u044F. \u0410\u043A\u043A\u0430\u0443\u043D\u0442\u044B \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438 \u043D\u0435 \u043E\u0431\u044A\u0435\u0434\u0438\u043D\u044F\u044E\u0442\u0441\u044F."),
        h("label", null,
            "\u0422\u0435\u043A\u0443\u0449\u0438\u0439 \u043F\u0430\u0440\u043E\u043B\u044C",
            h("input", { type: "password", autoComplete: "current-password", value: password, onInput: e => setPassword(e.currentTarget.value) })),
        h("label", null,
            "\u041A\u043E\u0434 \u0434\u0432\u0443\u0445\u0444\u0430\u043A\u0442\u043E\u0440\u043D\u043E\u0439 \u0430\u0443\u0442\u0435\u043D\u0442\u0438\u0444\u0438\u043A\u0430\u0446\u0438\u0438 (\u0435\u0441\u043B\u0438 \u0432\u043A\u043B\u044E\u0447\u0435\u043D\u0430)",
            h("input", { inputMode: "numeric", autoComplete: "one-time-code", value: code, onInput: e => setCode(e.currentTarget.value) })),
        h(ErrorLine, { error: error }),
        load.data.providers.map(p => h("button", { disabled: busy || !password, onClick: () => link(p.id) },
            "\u0421\u0432\u044F\u0437\u0430\u0442\u044C \u0441 ",
            p.label)));
}
