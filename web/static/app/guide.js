import { h } from "../vendor/preact/index.js";
import { useEffect, useMemo, useRef, useState } from "../vendor/preact/hooks.js";
import * as L from "../vendor/leaflet/leaflet-src.esm.js";
import { get } from "./api.js";
import { useMe } from "./session.js";
import { ErrorLine } from "./ui.js";
import { makeLeg, follow } from "./trail-guide.js";
const meters = (n) => n < 1000 ? Math.round(n) + " м" : (n / 1000).toLocaleString("ru", { maximumFractionDigits: 2 }) + " км";
export function TrailGuide({ route, map }) {
    const me = useMe();
    const [part, select] = useState(0), [reverse, flip] = useState(false), [fix, update] = useState(null);
    const [tracking, watch] = useState(false), [gps, notify] = useState("");
    const [pins, show] = useState([]), [busy, wait] = useState(false), [message, report] = useState(""), [error, fail] = useState(null);
    const generation = useRef(0);
    const legs = useMemo(() => (route.detail?.length ? route.detail : [route.preview]).filter(s => s.length > 1), [route]);
    const leg = useMemo(() => makeLeg(legs[part] || [], reverse), [legs, part, reverse]);
    const nav = useMemo(() => fix && leg ? follow(leg, [fix.latitude, fix.longitude], fix.accuracy) : null, [fix, leg]);
    useEffect(() => {
        if (!tracking)
            return;
        let alive = true, id;
        function end(text) { if (alive) {
            update(null);
            watch(false);
            notify(text);
        } }
        function hide() { if (document.hidden)
            end("Навигация остановлена при сворачивании страницы."); }
        document.addEventListener("visibilitychange", hide);
        try {
            id = navigator.geolocation.watchPosition(p => {
                if (!alive)
                    return;
                const { latitude, longitude, accuracy } = p.coords;
                if (![latitude, longitude, accuracy].every(Number.isFinite) || accuracy < 0 || accuracy > 80) {
                    update(null);
                    notify("Слабый сигнал. Уточняем положение…");
                    return;
                }
                notify("");
                update({ latitude, longitude, accuracy });
            }, () => end("Положение недоступно. Проверьте разрешение на геолокацию."), { enableHighAccuracy: true, timeout: 15000, maximumAge: 3000 });
        }
        catch {
            end("На устройстве нет доступа к геолокации.");
        }
        return () => { alive = false; document.removeEventListener("visibilitychange", hide); if (id !== undefined)
            navigator.geolocation.clearWatch(id); };
    }, [tracking]);
    useEffect(() => {
        const g = L.layerGroup().addTo(map);
        for (const point of pins) {
            const label = document.createElement("span");
            label.textContent = point.title;
            L.circleMarker([point.lat, point.lon], { color: point.event ? "#c44118" : "#7c3ac9", radius: 10, weight: 3, fillOpacity: .65 }).addTo(g).bindTooltip(label);
        }
        if (fix) {
            const label = document.createElement("span");
            label.textContent = "Вы здесь";
            L.circleMarker([fix.latitude, fix.longitude], { color: "#106ed0", radius: 8, weight: 4, fillOpacity: .8 }).addTo(g).bindTooltip(label, { permanent: true });
        }
        return () => { g.remove(); };
    }, [map, fix, pins]);
    useEffect(() => () => { generation.current++; }, []);
    if (!leg)
        return null;
    const origin = leg.p[0];
    function clear() { generation.current++; show([]); wait(false); report(""); fail(null); }
    async function load() {
        clear();
        const seq = generation.current;
        wait(true);
        try {
            const [events, contacts, places] = await Promise.all([
                get("/events"),
                me ? get("/users/" + me.id + "/friends?limit=50") : Promise.resolve({ items: [] }),
                get("/search/geo?" + new URLSearchParams({ lat: String(origin[0]), lon: String(origin[1]), kind: "all", radius: "5000", sort: "newest", offset: "0" }))
            ]);
            if (seq !== generation.current)
                return;
            const friends = new Set(contacts.items.map(f => f.id));
            const list = events.items.filter(x => x.route_id === route.id).map(x => ({ title: x.title + " · " + new Date(x.starts_at).toLocaleDateString("ru"), lat: origin[0], lon: origin[1], event: true, href: "/events/" + x.id }));
            for (const h of places.items) {
                if (!friends.has(h.author.id) || !h.location)
                    continue;
                const { lat, lon, name } = h.location;
                list.push({ title: "@" + h.author.username + " · " + (name || "Геометка") + " · " + new Date(h.created_at).toLocaleDateString("ru"), lat, lon, event: false, href: "/search/geo?lat=" + lat + "&lon=" + lon });
            }
            show(list);
            report(list.length ? "На карте · " + list.length : "Совпадений среди загруженных событий и мест нет.");
        }
        catch (e) {
            if (seq === generation.current)
                fail(e);
        }
        finally {
            if (seq === generation.current)
                wait(false);
        }
    }
    function stop() { update(null); watch(false); notify(""); }
    return h("details", { class: "card", "data-trip": "navigator", onToggle: e => { if (!e.currentTarget.open) {
            stop();
            clear();
        } } },
        h("summary", null,
            h("b", null, "\u041F\u043E \u0442\u0440\u0435\u043A\u0443 \u00B7 \u0434\u0440\u0443\u0437\u044C\u044F \u0438 \u0441\u043E\u0431\u044B\u0442\u0438\u044F"),
            tracking ? " · Навигация включена" : ""),
        h("p", null, "\u0414\u0432\u0438\u0436\u0435\u043D\u0438\u0435 \u043F\u043E \u0437\u0430\u043F\u0438\u0441\u0430\u043D\u043D\u043E\u043C\u0443 \u043F\u0443\u0442\u0438. \u0421\u043B\u0435\u0434\u0438\u0442\u0435 \u0437\u0430 \u043F\u0440\u0435\u043F\u044F\u0442\u0441\u0442\u0432\u0438\u044F\u043C\u0438 \u043D\u0430 \u043C\u0435\u0441\u0442\u043D\u043E\u0441\u0442\u0438. \u041F\u0440\u0438 \u0440\u0430\u0437\u0440\u044B\u0432\u0435 \u0442\u0440\u0435\u043A\u0430 \u0432\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0441\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0439 \u0443\u0447\u0430\u0441\u0442\u043E\u043A \u0432\u0440\u0443\u0447\u043D\u0443\u044E."),
        legs.length > 1 && h("label", null,
            "\u0423\u0447\u0430\u0441\u0442\u043E\u043A",
            h("select", { value: part, onChange: e => { clear(); select(+e.currentTarget.value); } }, legs.map((_, i) => h("option", { value: i },
                i + 1,
                " \u0438\u0437 ",
                legs.length)))),
        h("label", null,
            h("input", { type: "checkbox", checked: reverse, onChange: () => { clear(); flip(!reverse); } }),
            " \u041E\u0431\u0440\u0430\u0442\u043D\u044B\u0439 \u043F\u0443\u0442\u044C"),
        h("p", null,
            meters(leg.length),
            " \u00B7 \u041F\u043E\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u043E\u0441\u0442\u0430\u0451\u0442\u0441\u044F \u0432 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0435. \u0417\u0430\u043A\u0440\u044B\u0442\u0438\u0435 \u043F\u0430\u043D\u0435\u043B\u0438 \u043E\u0441\u0442\u0430\u043D\u0430\u0432\u043B\u0438\u0432\u0430\u0435\u0442 \u043D\u0430\u0432\u0438\u0433\u0430\u0446\u0438\u044E."),
        h("button", { class: "primary", type: "button", onClick: () => tracking ? stop() : watch(true) }, tracking ? "Остановить навигацию" : "Идти по треку"),
        h("div", { role: "status" },
            gps || tracking && !fix && "Определяем положение…",
            nav && fix && h("div", null,
                h("progress", { max: 100, value: nav.percent }),
                h("b", null,
                    " ",
                    nav.percent,
                    "% \u00B7 \u041E\u0441\u0442\u0430\u043B\u043E\u0441\u044C ",
                    meters(nav.remaining)),
                h("p", null, nav.done ? "Конец участка" : nav.off ? "В стороне от трека на " + meters(nav.away) + ". Направление к треку " + nav.direction + "°" : "К следующей точке " + meters(nav.next) + " · " + nav.direction + "° от севера" + (Math.abs(nav.turn) >= 35 ? (nav.turn > 0 ? " · затем направо" : " · затем налево") : "")),
                h("small", null,
                    "\u0422\u043E\u0447\u043D\u043E\u0441\u0442\u044C \u00B1",
                    meters(fix.accuracy),
                    ". \u041D\u0430 \u043F\u0435\u0440\u0435\u0441\u0435\u0447\u0435\u043D\u0438\u044F\u0445 \u0441\u0432\u0435\u0440\u044C\u0442\u0435\u0441\u044C \u0441 \u043A\u0430\u0440\u0442\u043E\u0439."))),
        h("h3", null, "\u0421\u043E\u0431\u044B\u0442\u0438\u044F \u043C\u0430\u0440\u0448\u0440\u0443\u0442\u0430 \u0438 \u043C\u0435\u0441\u0442\u0430 \u0434\u0440\u0443\u0437\u0435\u0439"),
        h("p", null, "\u041E\u0440\u0430\u043D\u0436\u0435\u0432\u044B\u043C \u043E\u0442\u043C\u0435\u0447\u0435\u043D\u043E \u043D\u0430\u0447\u0430\u043B\u043E \u0443\u0447\u0430\u0441\u0442\u043A\u0430 \u0434\u043B\u044F \u0441\u043E\u0431\u044B\u0442\u0438\u0439 \u044D\u0442\u043E\u0433\u043E \u043C\u0430\u0440\u0448\u0440\u0443\u0442\u0430. \u0424\u0438\u043E\u043B\u0435\u0442\u043E\u0432\u044B\u043C \u043F\u043E\u043A\u0430\u0437\u0430\u043D\u044B \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B\u0435 \u0433\u0435\u043E\u043C\u0435\u0442\u043A\u0438 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0439 \u0434\u0440\u0443\u0437\u0435\u0439 \u0434\u043E 5 \u043A\u043C \u043E\u0442 \u0441\u0442\u0430\u0440\u0442\u0430. \u0422\u0435\u043A\u0443\u0449\u0435\u0435 \u043F\u043E\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u0434\u0440\u0443\u0437\u0435\u0439 \u0441\u043A\u0440\u044B\u0442\u043E. \u041F\u043E\u0438\u0441\u043A \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442 \u043F\u0435\u0440\u0432\u044B\u0435 50 \u0434\u0440\u0443\u0437\u0435\u0439 \u0438 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u044B \u043F\u043E \u043C\u0435\u0441\u0442\u0443."),
        h("button", { type: "button", disabled: busy, onClick: () => void load() }, busy ? "Загрузка…" : "Показать на карте"),
        (pins.length > 0 || busy) && h("button", { type: "button", onClick: clear }, "\u0423\u0431\u0440\u0430\u0442\u044C \u043E\u0442\u043C\u0435\u0442\u043A\u0438"),
        h(ErrorLine, { error: error }),
        h("p", { role: "status" }, message),
        pins.map(pin => h("div", null,
            h("button", { type: "button", onClick: () => map.setView([pin.lat, pin.lon], 14) }, pin.event ? "Событие" : "Место"),
            " ",
            h("a", { href: pin.href }, pin.title))));
}
