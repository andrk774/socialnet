import { h, Fragment } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
export function APIComparison() {
    const data = useLoad(async () => {
        const response = await fetch('/static/api-comparison.json');
        if (!response.ok)
            throw new Error('Не удалось загрузить сопоставление');
        return await response.json();
    }, []);
    const [query, setQuery] = useState('');
    const [group, setGroup] = useState('');
    const [status, setStatus] = useState('');
    const [limit, setLimit] = useState(50);
    const rows = data.data?.methods.filter(method => (!group || method.group === group) &&
        (!status || method.status_code === status) &&
        `${method.reference_method} ${method.local_route} ${method.note}`.toLowerCase().includes(query.toLowerCase())) ?? [];
    const selected = data.data?.groups.find(item => item.name === group);
    return h("section", { class: "library-panel" },
        h("h1", null, "\u0421\u043E\u043F\u043E\u0441\u0442\u0430\u0432\u043B\u0435\u043D\u0438\u0435 \u0441 \u044D\u0442\u0430\u043B\u043E\u043D\u043D\u043E\u0439 \u0441\u0445\u0435\u043C\u043E\u0439 API"),
        h(ErrorLine, { error: data.error }),
        !data.data && !data.error ? h(Loading, null) : data.data && h(Fragment, null,
            h("p", null,
                data.data.source,
                ". ",
                data.data.method_count,
                " \u043C\u0435\u0442\u043E\u0434\u043E\u0432 \u0432 ",
                data.data.group_count,
                " \u0433\u0440\u0443\u043F\u043F\u0430\u0445."),
            h("p", null, data.data.warning),
            h("p", null,
                h("a", { href: data.data.source_url, target: "_blank", rel: "noopener noreferrer" }, "\u041E\u0444\u0438\u0446\u0438\u0430\u043B\u044C\u043D\u044B\u0439 \u0438\u0441\u0442\u043E\u0447\u043D\u0438\u043A \u2197")),
            h("label", null,
                "\u0413\u0440\u0443\u043F\u043F\u0430 \u043C\u0435\u0442\u043E\u0434\u043E\u0432",
                h("select", { value: group, onChange: event => { setGroup(event.currentTarget.value); setLimit(50); } },
                    h("option", { value: "" }, "\u0412\u0441\u0435 \u0433\u0440\u0443\u043F\u043F\u044B"),
                    data.data.groups.map(item => h("option", { key: item.name, value: item.name },
                        item.name,
                        " \u00B7 ",
                        item.methods)))),
            selected && h("div", { class: "info-notice" },
                h("p", null,
                    h("strong", null, "\u0423\u0436\u0435 \u0435\u0441\u0442\u044C:"),
                    " ",
                    selected.available),
                h("p", null,
                    h("strong", null, "\u0427\u0442\u043E \u0434\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0438\u043B\u0438 \u0443\u0442\u043E\u0447\u043D\u0438\u0442\u044C:"),
                    " ",
                    selected.missing)),
            h("label", null,
                "\u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442 \u0441\u0432\u0435\u0440\u043A\u0438",
                h("select", { value: status, onChange: event => { setStatus(event.currentTarget.value); setLimit(50); } },
                    h("option", { value: "" }, "\u0412\u0441\u0435 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u044B"),
                    h("option", { value: "gap" }, "\u0410\u043D\u0430\u043B\u043E\u0433 \u043E\u043F\u0435\u0440\u0430\u0446\u0438\u0438 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D"),
                    h("option", { value: "partial" }, "\u0427\u0430\u0441\u0442\u0438\u0447\u043D\u043E"),
                    h("option", { value: "related" }, "\u0415\u0441\u0442\u044C \u0431\u043B\u0438\u0437\u043A\u0430\u044F \u0444\u0443\u043D\u043A\u0446\u0438\u044F"),
                    h("option", { value: "review" }, "\u041D\u0443\u0436\u043D\u0430 \u0434\u043E\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u044C\u043D\u0430\u044F \u0441\u0432\u0435\u0440\u043A\u0430"))),
            h("label", null,
                "\u041F\u043E\u0438\u0441\u043A \u043F\u043E \u043C\u0435\u0442\u043E\u0434\u0443 \u0438 \u043E\u043F\u0438\u0441\u0430\u043D\u0438\u044E",
                h("input", { type: "search", value: query, onInput: event => { setQuery(event.currentTarget.value); setLimit(50); } })),
            h("p", { "aria-live": "polite" },
                "\u041D\u0430\u0439\u0434\u0435\u043D\u043E: ",
                rows.length),
            h("div", { style: { overflowX: 'auto' } },
                h("table", null,
                    h("thead", null,
                        h("tr", null,
                            h("th", null, "\u041C\u0435\u0442\u043E\u0434 \u0438\u0437 \u0441\u0445\u0435\u043C\u044B"),
                            h("th", null, "\u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442"),
                            h("th", null, "\u0421\u0432\u044F\u0437\u0430\u043D\u043D\u0430\u044F \u043E\u043F\u0435\u0440\u0430\u0446\u0438\u044F SocialNet"))),
                    h("tbody", null, rows.slice(0, limit).map(method => h("tr", { key: method.reference_method },
                        h("td", null,
                            h("a", { href: method.source_url, target: "_blank", rel: "noopener noreferrer" },
                                h("code", null, method.reference_method)),
                            h("details", null,
                                h("summary", null, "\u041F\u0430\u0440\u0430\u043C\u0435\u0442\u0440\u044B \u0438 \u0442\u043E\u043A\u0435\u043D\u044B \u0438\u0437 \u0441\u0445\u0435\u043C\u044B"),
                                h("p", null, method.parameters || 'Параметры не указаны'),
                                h("p", null, method.token_types))),
                        h("td", null,
                            h("strong", null, method.status),
                            h("p", null, method.note)),
                        h("td", null,
                            h("code", null, method.local_route || '—'),
                            h("p", null, method.third_party_access))))))),
            rows.length > limit && h("button", { onClick: () => setLimit(limit + 50) }, "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0435\u0449\u0451"),
            h("details", null,
                h("summary", null, "\u0412\u0441\u0435 \u043D\u0430\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u044F"),
                data.data.groups.map(item => h("div", { key: item.name },
                    h("h2", null, item.name),
                    h("p", null,
                        "\u0423\u0436\u0435 \u0435\u0441\u0442\u044C: ",
                        item.available),
                    h("p", null,
                        "\u0427\u0442\u043E \u0434\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0438\u043B\u0438 \u0443\u0442\u043E\u0447\u043D\u0438\u0442\u044C: ",
                        item.missing))))));
}
