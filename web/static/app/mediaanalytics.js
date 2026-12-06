import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get } from "./api.js";
import { Loading, ErrorLine, Empty } from "./ui.js";
export function MediaAnalytics({ kind }) {
    const [data, setData] = useState(), [error, setError] = useState(null), [busy, setBusy] = useState(true), [revision, setRevision] = useState(0);
    useEffect(() => { let active = true; setBusy(true); setError(null); get(`/admin/media-analytics?kind=${kind}`).then(value => { if (active)
        setData(value); }, e => { if (active)
        setError(e); }).finally(() => { if (active)
        setBusy(false); }); return () => { active = false; }; }, [kind, revision]);
    return h("section", { class: "admin-analytics", "aria-busy": busy },
        h("div", { class: "admin-section-heading" },
            h("h2", null, kind === "video" ? "Видеоаналитика" : "Аудиоаналитика"),
            h("button", { class: "primary admin-refresh", disabled: busy, onClick: () => setRevision(n => n + 1) },
                h("svg", { viewBox: "0 0 24 24", width: "18", height: "18", fill: "none", stroke: "currentColor", "stroke-width": "2", "aria-hidden": "true" },
                    h("path", { d: "M20 7v5h-5M4 17v-5h5M6 7a7 7 0 0 1 12-1l2 3M4 15l2 3a7 7 0 0 0 12-1" })),
                busy ? "Обновляем…" : "Обновить")),
        h("p", null, kind === "video" ? "Топ-50 видео за всё время по уникальным зрителям. Время просмотра приблизительное; удаление истории уменьшает его." : "Топ-50 треков по прослушиваниям: не более одного на пользователя в сутки UTC. Веб-плеер отправляет событие после 30 секунд воспроизведения (или половины короткого трека). Сбор начинается с установки обновления; старые прослушивания и другие плееры не учитываются."),
        h(ErrorLine, { error: error }),
        !data && busy && h(Loading, null),
        data && (data.items.length ? h("div", { class: "admin-table-scroll" },
            h("table", null,
                h("thead", null,
                    h("tr", null,
                        h("th", null, "\u041C\u0435\u0441\u0442\u043E"),
                        h("th", null, "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435"),
                        h("th", null, kind === "video" ? "Зрители" : "Прослушивания"),
                        kind === "audio" && h("th", null, "\u0421\u043B\u0443\u0448\u0430\u0442\u0435\u043B\u0438"),
                        h("th", null, kind === "video" ? "Минуты просмотра" : "В своей музыке"))),
                h("tbody", null, data.items.map((e, i) => h("tr", { key: e.id },
                    h("td", null, i + 1),
                    h("td", null,
                        e.title,
                        e.artist && h("small", null,
                            " \u2014 ",
                            e.artist)),
                    h("td", null, e.count),
                    kind === "audio" && h("td", null, e.people),
                    h("td", null, kind === "video" ? Math.round(e.extra / 60) : e.extra)))))) : h(Empty, null, "\u041F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0437\u0430\u043F\u0438\u0441\u0435\u0439. \u0421\u0442\u0430\u0442\u0438\u0441\u0442\u0438\u043A\u0430 \u043F\u043E\u044F\u0432\u0438\u0442\u0441\u044F \u043F\u043E\u0441\u043B\u0435 \u043F\u0435\u0440\u0432\u044B\u0445 \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u043E\u0432 \u0438\u043B\u0438 \u043F\u0440\u043E\u0441\u043B\u0443\u0448\u0438\u0432\u0430\u043D\u0438\u0439.")));
}
