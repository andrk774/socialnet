import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get } from "./api.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
export function AudiencePreview() {
    const [role, setRole] = useState("guest");
    const [cid, choose] = useState(0);
    const [before, page] = useState(0);
    const [revision, refresh] = useState(0);
    function reset() { choose(0); page(0); }
    useEffect(() => {
        const update = () => { if (document.visibilityState === "visible")
            refresh(n => n + 1); };
        window.addEventListener("focus", update);
        document.addEventListener("visibilitychange", update);
        return () => { window.removeEventListener("focus", update); document.removeEventListener("visibilitychange", update); };
    }, []);
    return h("section", { class: "library-panel stack", style: { overflowWrap: "anywhere", marginBottom: "7rem" } },
        h("div", { class: "row" },
            h("a", { href: "/edit" }, "\u0420\u0435\u0434\u0430\u043A\u0442\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u043F\u0440\u043E\u0444\u0438\u043B\u044C"),
            h("a", { href: "/collections" }, "\u041C\u043E\u0438 \u043A\u043E\u043B\u043B\u0435\u043A\u0446\u0438\u0438")),
        h("h1", null, "\u041A\u0430\u043A \u0432\u0438\u0434\u044F\u0442 \u043C\u043E\u0439 \u043F\u0440\u043E\u0444\u0438\u043B\u044C"),
        h("label", null,
            "\u0420\u0435\u0436\u0438\u043C \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u0430",
            h("select", { value: role, onChange: e => { reset(); setRole(e.currentTarget.value); } },
                h("option", { value: "guest" }, "\u0413\u043E\u0441\u0442\u044C"),
                h("option", { value: "friend" }, "\u0414\u0440\u0443\u0433"),
                h("option", { value: "subscriber" }, "\u041F\u043E\u0434\u043F\u0438\u0441\u0447\u0438\u043A"))),
        h("p", { class: "muted" }, "\u0413\u043E\u0441\u0442\u044C \u0432\u043E\u0448\u0451\u043B \u043D\u0430 \u0441\u0430\u0439\u0442 \u0431\u0435\u0437 \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0438. \u041F\u043E\u0434\u043F\u0438\u0441\u0447\u0438\u043A \u0447\u0438\u0442\u0430\u0435\u0442 \u0432\u0430\u0441, \u0430 \u0441 \u0434\u0440\u0443\u0433\u043E\u043C \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0430 \u0432\u0437\u0430\u0438\u043C\u043D\u0430\u044F. \u0412 \u044D\u0442\u043E\u043C \u043F\u0440\u0438\u043C\u0435\u0440\u0435 \u043D\u0435\u0442 \u043B\u0438\u0447\u043D\u044B\u0445 \u0438\u0441\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0439 \u0438 \u0434\u043E\u0441\u0442\u0443\u043F\u0430 \u043F\u043E \u0441\u043F\u0438\u0441\u043A\u0430\u043C."),
        cid > 0 && h("button", { class: "link", onClick: reset }, "\u2190 \u0412\u0441\u0435 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B\u0435 \u043A\u043E\u043B\u043B\u0435\u043A\u0446\u0438\u0438"),
        h(PreviewResult, { key: [role, cid, before, revision].join("-"), role: role, cid: cid, choose: choose, before: before, page: page }));
}
function PreviewResult({ role, cid, choose, before, page }) {
    const path = "/users/me/preview?as=" + role + (cid ? "&collection=" + cid : "") + (before ? "&before=" + before : "");
    const result = useLoad(() => get(path), [path]);
    if (result.error)
        return h(ErrorLine, { error: result.error });
    if (!result.data)
        return h(Loading, null);
    const { profile: p, collections, posts, items, searchable, before: next } = result.data;
    return h("div", { class: "stack" },
        h("div", null,
            h("h2", null,
                p.first_name,
                " ",
                p.last_name),
            h("span", { class: "muted" },
                "@",
                p.username,
                " \u00B7 ",
                searchable ? "Видно в поиске людей" : "Скрыто в поиске людей"),
            p.closed ? h("p", null, "\u041F\u0440\u043E\u0444\u0438\u043B\u044C \u0437\u0430\u043A\u0440\u044B\u0442") : h("div", null,
                p.status_text && h("p", null, p.status_text),
                p.city && h("p", null, p.city),
                p.about && h("p", null, p.about))),
        h("div", null,
            h("h2", null, "\u041A\u043E\u043B\u043B\u0435\u043A\u0446\u0438\u0438 \u043F\u043E \u0441\u0441\u044B\u043B\u043A\u0435"),
            !collections.length && h("p", null, "\u041D\u0435\u0442 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B\u0445 \u043A\u043E\u043B\u043B\u0435\u043A\u0446\u0438\u0439."),
            collections.map(c => h("div", { key: c.id },
                h("button", { type: "button", "aria-pressed": cid === c.id, class: "link", onClick: () => choose(c.id) }, c.title),
                cid === c.id && items && h("div", null,
                    h(Cards, { list: items }),
                    h("small", null, "\u041F\u043E\u043A\u0430\u0437\u0430\u043D\u044B \u0441\u0441\u044B\u043B\u043A\u0438, \u0437\u0430\u043F\u0438\u0441\u0438, \u0432\u0438\u0434\u0435\u043E \u0438 \u0444\u043E\u0442\u043E \u043F\u0440\u043E\u0444\u0438\u043B\u044F \u0438\u043B\u0438 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0439 \u0431\u0435\u0437 \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0438 \u0432\u043B\u043E\u0436\u0435\u043D\u0438\u0439."))))),
        h("div", null,
            h("h2", null, "\u0417\u0430\u043F\u0438\u0441\u0438 \u043D\u0430 \u0441\u0442\u0435\u043D\u0435"),
            h(Cards, { list: posts }),
            h("div", { class: "row" },
                before > 0 && h("button", { class: "link", onClick: () => page(0) }, "\u041A \u043F\u0435\u0440\u0432\u044B\u043C \u0437\u0430\u043F\u0438\u0441\u044F\u043C"),
                next && h("button", { class: "ghost", onClick: () => page(next) }, "\u0411\u043E\u043B\u0435\u0435 \u0440\u0430\u043D\u043D\u0438\u0435"))));
}
function Cards({ list }) {
    const labels = { post: "Запись", link: "Ссылка", video: "Видео", photo: "Фото" };
    return list.length ? h("ul", { class: "plain-list" }, list.map(c => h("li", { key: c.id, style: { display: "block" } },
        h("span", { class: "muted" },
            labels[c.kind],
            " \u00B7 "),
        c.text || "Без подписи"))) : h("p", { class: "muted" }, "\u041D\u0435\u0442 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B\u0445 \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u043E\u0432.");
}
