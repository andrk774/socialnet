import { tr } from "./i18n.js";
// Страницы по ссылкам из писем: подтверждение почты и новый пароль, а также
// форма «Забыли пароль?». Работают и без входа.
import { Fragment, h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { api } from "./api.js";
import { query } from "./router.js";
import { ErrorLine, Loading } from "./ui.js";
function Shell({ title, children }) {
    return (h("main", { class: "auth" },
        h("div", { class: "auth-mark", "aria-hidden": "true" }),
        h("h1", { class: "wordmark" }, "socialnet"),
        h("h2", null, title),
        children,
        h("p", { class: "auth-switch" },
            h("a", { href: "/" }, tr("На главную")))));
}
export function VerifyEmailPage() {
    const [state, setState] = useState("wait");
    const [error, setError] = useState(null);
    useEffect(() => {
        api("POST", "/auth/email/verify", { token: query("token") ?? "" }).then(() => setState("ok"), (e) => { setError(e); setState("error"); });
    }, []);
    return (h(Shell, { title: tr("Подтверждение почты") },
        state === "wait" && h(Loading, null),
        state === "ok" && h("p", null, tr("Почта подтверждена. Теперь доступны кошелёк и подписка.")),
        state === "error" && h(Fragment, null,
            h(ErrorLine, { error: error }),
            h("p", { class: "muted" }, tr("Ссылка устарела? Войдите и отправьте письмо ещё раз.")))));
}
export function ResetPasswordPage() {
    const [password, setPassword] = useState("");
    const [done, setDone] = useState(false);
    const [error, setError] = useState(null);
    const submit = (e) => {
        e.preventDefault();
        setError(null);
        api("POST", "/auth/password/reset", { token: query("token") ?? "", password }).then(() => setDone(true), setError);
    };
    return (h(Shell, { title: tr("Новый пароль") }, done ? h("p", null,
        tr("Пароль изменён, все сеансы завершены."),
        " ",
        h("a", { href: "/" }, tr("Войдите")),
        " ",
        " ",
        tr("с новым паролем.")) : (h("form", { class: "auth-form", onSubmit: submit },
        h("label", null,
            tr("Новый пароль"),
            h("input", { type: "password", autoComplete: "new-password", minLength: 8, maxLength: 128, required: true, value: password, onInput: (e) => setPassword(e.target.value) })),
        h(ErrorLine, { error: error }),
        h("button", { class: "primary wide" }, tr("Сохранить"))))));
}
export function ForgotPasswordPage() {
    const [email, setEmail] = useState("");
    const [sent, setSent] = useState(false);
    const [error, setError] = useState(null);
    const submit = (e) => {
        e.preventDefault();
        setError(null);
        api("POST", "/auth/password/forgot", { email }).then(() => setSent(true), setError);
    };
    return (h(Shell, { title: tr("Восстановление пароля") }, sent ? h("p", null, tr("Если такой адрес зарегистрирован, мы отправили на него ссылку. Она действует ограниченное время.")) : (h("form", { class: "auth-form", onSubmit: submit },
        h("label", null,
            tr("Почта"),
            h("input", { type: "email", autoComplete: "email", required: true, value: email, onInput: (e) => setEmail(e.target.value) })),
        h(ErrorLine, { error: error }),
        h("button", { class: "primary wide" }, tr("Отправить ссылку"))))));
}
