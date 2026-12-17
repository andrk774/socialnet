import { Loader } from "./loaders.js";
import { startupLoader } from "./session.js";
import { h } from "../vendor/preact/index.js";
export function SessionScreen({ error = false, retry }) {
    return h("main", { id: "main", tabIndex: -1, class: "session-screen" },
        h("section", { class: "session-card", "aria-labelledby": "session-title" },
            h("span", { class: "app-boot-logo", "aria-hidden": "true" }, "s"),
            h("h1", { id: "session-title" }, error ? "Не удалось восстановить соединение" : "Открываем SocialNet"),
            h("p", { role: "status" }, error ? "Не удалось связаться с сервером. Повторно вводить пароль пока не нужно — попробуйте подключиться ещё раз." : "Восстанавливаем сеанс…"),
            error ? h("div", { class: "session-actions" },
                h("button", { class: "primary", onClick: retry }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435"),
                h("a", { href: "/offline" }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u044B\u0435 \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u044B")) : h(Loader, { style: startupLoader() })));
}
