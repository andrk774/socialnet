import { h } from "../vendor/preact/index.js";
import { me } from "./session.js";
import { UsersTab } from "./admin.js";
export function UsersPage() {
    return me()?.role === "admin" ? h(UsersTab, null) : h("section", null,
        h("h1", null, "\u041D\u0435\u0442 \u0434\u043E\u0441\u0442\u0443\u043F\u0430"));
}
