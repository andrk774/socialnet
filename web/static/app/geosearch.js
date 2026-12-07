import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { fullName, get } from "./api.js";
import { CoordinateFields, GeoMap, LocateButton } from "./geopicker.js";
import { Avatar, Empty, ErrorLine, Time } from "./ui.js";
import { Icon } from "./shellparts.js";
const distance = (n) => n < 1000 ? `${Math.round(n)} м` : `${(n / 1000).toLocaleString("ru", { maximumFractionDigits: 1 })} км`;
const day = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function initialPoint() {
    const q = new URLSearchParams(location.search), lat = Number(q.get("lat")), lon = Number(q.get("lon"));
    return q.has("lat") && q.has("lon") && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon, name: "" } : null;
}
export function GeoSearchPage() {
    const [point, setPoint] = useState(initialPoint), [radius, setRadius] = useState("5000"), [kind, setKind] = useState("all"), [sort, setSort] = useState("newest");
    const [from, setFrom] = useState(""), [until, setUntil] = useState(""), [q, setQ] = useState("");
    const [data, setData] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const generation = useRef(0), latest = useRef("");
    const signature = JSON.stringify([point, radius, kind, sort, from, until, q]);
    latest.current = signature;
    useEffect(() => { generation.current++; setData(null); setBusy(false); setError(null); }, [signature]);
    useEffect(() => () => { generation.current++; }, []);
    async function search(offset = 0) {
        if (!point)
            return;
        const current = signature, serial = ++generation.current;
        setBusy(true);
        setError(null);
        try {
            if (from && until && from > until)
                throw new Error("Дата начала должна быть не позже даты окончания.");
            const params = new URLSearchParams({ lat: String(point.lat), lon: String(point.lon), radius, kind, sort, q, offset: String(offset) });
            if (from)
                params.set("from", new Date(`${from}T00:00:00`).toISOString());
            if (until) {
                const end = new Date(`${until}T00:00:00`);
                end.setDate(end.getDate() + 1);
                params.set("until", end.toISOString());
            }
            const result = await get(`/search/geo?${params}`);
            if (serial !== generation.current || current !== latest.current)
                return;
            setData(previous => offset && previous ? { ...result, items: [...previous.items, ...result.items.filter(x => !previous.items.some(y => y.kind === x.kind && y.id === x.id))] } : result);
        }
        catch (e) {
            if (serial === generation.current && current === latest.current)
                setError(e);
        }
        finally {
            if (serial === generation.current)
                setBusy(false);
        }
    }
    function preset(days) { if (!days) {
        setFrom("");
        setUntil("");
        return;
    } const end = new Date(), start = new Date(); start.setDate(start.getDate() - days + 1); setFrom(day(start)); setUntil(day(end)); }
    return h("div", { class: "geo-page" },
        h("header", { class: "geo-hero" },
            h("div", null,
                h("span", { class: "geo-eyebrow" },
                    h(Icon, { name: "map" }),
                    " \u041E\u0422\u041A\u0420\u042B\u0412\u0410\u0419\u0422\u0415 \u041C\u0415\u0421\u0422\u0410"),
                h("h1", null, "\u0418\u0441\u0442\u043E\u0440\u0438\u0438 \u0440\u044F\u0434\u043E\u043C"),
                h("p", null, "\u0424\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u0438 \u0438 \u0437\u0430\u043F\u0438\u0441\u0438 \u2014 \u0432 \u043D\u0443\u0436\u043D\u043E\u043C \u043C\u0435\u0441\u0442\u0435 \u0438 \u0432 \u043D\u0443\u0436\u043D\u043E\u0435 \u0432\u0440\u0435\u043C\u044F.")),
            h("a", { class: "geo-back", href: "/search" }, "\u041E\u0431\u044B\u0447\u043D\u044B\u0439 \u043F\u043E\u0438\u0441\u043A \u2197")),
        h("div", { class: "geo-workspace" },
            h("div", { class: "geo-map-card" },
                h(GeoMap, { point: point, radius: Number(radius), markers: data?.items.map(x => x.location), onPick: setPoint }),
                h("div", { class: "geo-map-caption" },
                    h(Icon, { name: "map" }),
                    h("span", null,
                        point ? `${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}` : "Выберите место на карте",
                        h("small", null, point ? `Радиус поиска · ${distance(Number(radius))}` : "Или воспользуйтесь своим местоположением")))),
            h("form", { class: "geo-filters", onSubmit: e => { e.preventDefault(); void search(); } },
                h("h2", null, "\u041E\u0431\u043B\u0430\u0441\u0442\u044C \u043F\u043E\u0438\u0441\u043A\u0430"),
                h(LocateButton, { onLocate: setPoint }),
                h(CoordinateFields, { point: point, onChange: setPoint }),
                h("label", null,
                    "\u0420\u0430\u0434\u0438\u0443\u0441",
                    h("select", { "aria-label": "\u0420\u0430\u0434\u0438\u0443\u0441", value: radius, onChange: e => setRadius(e.currentTarget.value) }, [100, 500, 1000, 5000, 10000, 50000, 100000].map(n => h("option", { key: n, value: String(n) }, distance(n))))),
                h("fieldset", null,
                    h("legend", null, "\u0414\u0430\u0442\u0430 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438 \u0438\u043B\u0438 \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0438"),
                    h("div", { class: "geo-dates" },
                        h("label", null,
                            "\u0421",
                            h("input", { type: "date", value: from, max: until || undefined, onInput: e => setFrom(e.currentTarget.value) })),
                        h("label", null,
                            "\u041F\u043E",
                            h("input", { type: "date", value: until, min: from || undefined, onInput: e => setUntil(e.currentTarget.value) }))),
                    h("div", { class: "geo-presets" }, [[1, "Сегодня"], [7, "Неделя"], [30, "Месяц"], [0, "Всё время"]].map(([n, label]) => h("button", { type: "button", key: n, class: "link", onClick: () => preset(Number(n)) }, label)))),
                h("label", null,
                    "\u0421\u043B\u043E\u0432\u0430 \u0438\u043B\u0438 \u0445\u0435\u0448\u0442\u0435\u0433",
                    h("input", { type: "search", maxLength: 100, value: q, placeholder: "\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440, #\u043F\u0440\u043E\u0433\u0443\u043B\u043A\u0430", onInput: e => setQ(e.currentTarget.value) })),
                h("button", { type: "submit", class: "primary geo-submit", disabled: !point || busy },
                    busy ? "Ищем…" : "Найти на карте",
                    h(Icon, { name: "search" })),
                h(ErrorLine, { error: error }))),
        h("section", { class: "geo-results", "aria-label": "\u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u044B \u043F\u043E\u0438\u0441\u043A\u0430" },
            h("header", null,
                h("div", { class: "geo-tabs", role: "group", "aria-label": "\u0422\u0438\u043F \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u0430" }, [["all", "Всё"], ["photos", "Фотографии"], ["posts", "Записи"]].map(([key, label]) => h("button", { key: key, type: "button", "aria-pressed": key === kind, class: key === kind ? "on" : "", onClick: () => setKind(key) }, label))),
                h("label", { class: "geo-sort" },
                    h("span", { class: "sr-only" }, "\u0421\u043E\u0440\u0442\u0438\u0440\u043E\u0432\u043A\u0430"),
                    h("select", { "aria-label": "\u0421\u043E\u0440\u0442\u0438\u0440\u043E\u0432\u043A\u0430", value: sort, onChange: e => setSort(e.currentTarget.value) },
                        h("option", { value: "newest" }, "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u043D\u043E\u0432\u044B\u0435"),
                        h("option", { value: "distance" }, "\u0411\u043B\u0438\u0436\u0435 \u043A \u0442\u043E\u0447\u043A\u0435")))),
            h("p", { class: "geo-privacy" },
                h(Icon, { name: "shield" }),
                " \u0422\u043E\u043B\u044C\u043A\u043E \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B\u0435 \u0432\u0430\u043C \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u044B \u0441 \u0443\u043A\u0430\u0437\u0430\u043D\u043D\u044B\u043C \u043C\u0435\u0441\u0442\u043E\u043C. \u0414\u0430\u0442\u044B \u0432\u043A\u043B\u044E\u0447\u0430\u044E\u0442 \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u044B\u0435 \u0434\u043D\u0438 \u0446\u0435\u043B\u0438\u043A\u043E\u043C."),
            h("div", { role: "status", "aria-live": "polite" }, busy ? "Поиск…" : data ? `Найдено${data.next_offset !== null ? " не менее" : ""}: ${data.items.length}` : "Укажите место и нажмите «Найти на карте»."),
            data?.items.length === 0 && h(Empty, null, "\u0412 \u044D\u0442\u043E\u0439 \u043E\u0431\u043B\u0430\u0441\u0442\u0438 \u043D\u0438\u0447\u0435\u0433\u043E \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E. \u0423\u0432\u0435\u043B\u0438\u0447\u044C\u0442\u0435 \u0440\u0430\u0434\u0438\u0443\u0441 \u0438\u043B\u0438 \u0438\u0437\u043C\u0435\u043D\u0438\u0442\u0435 \u0434\u0430\u0442\u044B. \u0423 \u0441\u0442\u0430\u0440\u044B\u0445 \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u043E\u0432 \u043C\u0435\u0441\u0442\u043E \u043C\u043E\u0436\u0435\u0442 \u0431\u044B\u0442\u044C \u043D\u0435 \u0443\u043A\u0430\u0437\u0430\u043D\u043E."),
            h("div", { class: "geo-grid" }, data?.items.map(hit => h("article", { class: "geo-result", id: `geo-${hit.kind}-${hit.id}`, key: `${hit.kind}-${hit.id}` },
                h("a", { class: hit.photo ? "geo-result-cover" : "geo-result-text", href: hit.post_id ? `/p/${hit.post_id}` : `/photos?photo=${hit.id}` },
                    hit.photo ? h("img", { loading: "lazy", decoding: "async", src: hit.photo.thumb_url, alt: hit.text.slice(0, 120) || "Фотография" }) : h(Fragment, null,
                        h(Icon, { name: "file" }),
                        h("p", null, hit.text.slice(0, 240) || "Запись с вложениями")),
                    h("span", { class: "geo-distance" }, distance(hit.distance_m))),
                h("div", { class: "geo-result-body" },
                    h("div", { class: "geo-result-author" },
                        h(Avatar, { user: hit.author, size: 32 }),
                        h("div", null,
                            h("a", { href: `/u/${hit.author.username}` }, fullName(hit.author)),
                            h(Time, { iso: hit.created_at }))),
                    h("p", null,
                        h(Icon, { name: "map" }),
                        hit.location.name || `${hit.location.lat.toFixed(4)}, ${hit.location.lon.toFixed(4)}`),
                    hit.photo && hit.text && h("div", { class: "geo-result-description" }, hit.text.slice(0, 160)))))),
            data?.next_offset != null && h("button", { class: "ghost geo-more", disabled: busy, onClick: () => void search(data.next_offset) }, "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0435\u0449\u0451")));
}
