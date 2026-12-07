import { h, Fragment } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
export function APIComparison() {
    const data = useLoad(async () => { const r = await fetch('/static/api-comparison.json'); if (!r.ok)
        throw new Error('Не удалось загрузить сопоставление'); return await r.json(); }, []);
    const [q, setQ] = useState(''), [group, setGroup] = useState(''), [limit, setLimit] = useState(50);
    const rows = data.data?.methods.filter(m => (!group || m.vk_method.toLowerCase().startsWith(group.toLowerCase() + '.')) && `${m.vk_method} ${m.local_route}`.toLowerCase().includes(q.toLowerCase())) ?? [];
    return h("section", { class: "library-panel" },
        h("h1", null, "\u0421\u043E\u043F\u043E\u0441\u0442\u0430\u0432\u043B\u0435\u043D\u0438\u0435 \u0441 VK API"),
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
            h("label", null,
                "\u0413\u0440\u0443\u043F\u043F\u0430 \u043C\u0435\u0442\u043E\u0434\u043E\u0432",
                h("select", { value: group, onChange: e => { setGroup(e.currentTarget.value); setLimit(50); } },
                    h("option", { value: "" }, "\u0412\u0441\u0435 \u0433\u0440\u0443\u043F\u043F\u044B"),
                    data.data.groups.map(g => h("option", null, g.name)))),
            group && h("p", { class: "info-notice" }, data.data.groups.find(g => g.name === group)?.note),
            h("label", null,
                "\u041F\u043E\u0438\u0441\u043A \u043C\u0435\u0442\u043E\u0434\u0430",
                h("input", { type: "search", value: q, onInput: e => { setQ(e.currentTarget.value); setLimit(50); } })),
            h("p", null,
                "\u041D\u0430\u0439\u0434\u0435\u043D\u043E: ",
                rows.length),
            h("div", { style: { overflowX: 'auto' } },
                h("table", null,
                    h("thead", null,
                        h("tr", null,
                            h("th", null, "VK"),
                            h("th", null, "\u0421\u043E\u0441\u0442\u043E\u044F\u043D\u0438\u0435"),
                            h("th", null, "\u041C\u0430\u0440\u0448\u0440\u0443\u0442 socialnet"))),
                    h("tbody", null, rows.slice(0, limit).map(m => h("tr", null,
                        h("td", null,
                            h("code", null, m.vk_method)),
                        h("td", null, m.status),
                        h("td", null,
                            h("code", null, m.local_route || '—'))))))),
            rows.length > limit && h("button", { onClick: () => setLimit(limit + 50) }, "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0435\u0449\u0451"),
            h("details", null,
                h("summary", null, "\u0421\u043E\u0441\u0442\u043E\u044F\u043D\u0438\u0435 \u0432\u0441\u0435\u0445 \u043D\u0430\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0439"),
                data.data.groups.map(g => h("p", null,
                    h("strong", null, g.name),
                    " \u2014 ",
                    g.note)))));
}
