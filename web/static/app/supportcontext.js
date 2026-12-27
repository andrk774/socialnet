import { h } from "../vendor/preact/index.js";
import { questions } from "./helpcenter.js";
// Local web release identifier. Keep it visible before submitting a report.
export const webBuild = "SocialNet Web 2026.12.27.1";
export function contextFor(form) {
    const fields = new FormData(form);
    const link = String(fields.get("context_link") || "").trim();
    if (link) {
        const parsed = new URL(link);
        if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash || /[?#\\\s]/.test(link)) {
            throw new Error("Укажите публичную HTTPS-ссылку без логина, параметров и фрагмента.");
        }
    }
    return { build: webBuild, article: String(fields.get("context_article") || ""), link };
}
export function SupportContext({ article }) {
    const current = questions.find(item => item.id === article);
    return h("fieldset", { class: "stack", style: { minWidth: 0 } },
        h("legend", null, "\u0421\u0432\u0435\u0434\u0435\u043D\u0438\u044F \u0434\u043B\u044F \u043F\u043E\u0434\u0434\u0435\u0440\u0436\u043A\u0438"),
        h("small", null,
            "\u0412\u0435\u0440\u0441\u0438\u044F \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F \u00B7 ",
            webBuild),
        current && h("div", null,
            h("label", null,
                h("input", { type: "checkbox", name: "context_article", value: current.id, defaultChecked: true }),
                " \u041F\u0440\u0438\u043B\u043E\u0436\u0438\u0442\u044C \u0441\u0442\u0430\u0442\u044C\u044E "),
            h("a", { href: "/help?article=" + current.id, target: "_blank", rel: "noopener noreferrer" },
                current.id,
                " \u00B7 ",
                current.q)),
        h("label", null,
            "\u041F\u0443\u0431\u043B\u0438\u0447\u043D\u0430\u044F \u0441\u0441\u044B\u043B\u043A\u0430 (\u043F\u043E \u0436\u0435\u043B\u0430\u043D\u0438\u044E)",
            h("input", { name: "context_link", type: "url", maxLength: 500, placeholder: "https://example.org/page" })),
        h("small", null, "\u0423\u043A\u0430\u0436\u0438\u0442\u0435 \u0442\u043E\u043B\u044C\u043A\u043E \u043E\u0442\u043A\u0440\u044B\u0442\u044B\u0439 \u0430\u0434\u0440\u0435\u0441 \u0431\u0435\u0437 \u043F\u0430\u0440\u0430\u043C\u0435\u0442\u0440\u043E\u0432. \u041D\u0435 \u0434\u043E\u0431\u0430\u0432\u043B\u044F\u0439\u0442\u0435 \u0441\u0435\u043A\u0440\u0435\u0442\u043D\u044B\u0435 \u0441\u0441\u044B\u043B\u043A\u0438, \u043F\u0430\u0440\u043E\u043B\u0438 \u0438 \u043A\u043E\u0434\u044B."));
}
