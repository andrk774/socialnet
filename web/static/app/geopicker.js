import { h } from "../vendor/preact/index.js";
import { useEffect, useLayoutEffect, useRef, useState } from "../vendor/preact/hooks.js";
import * as L from "../vendor/leaflet/leaflet-src.esm.js";
import { loadMapConfig } from "./routes.js";
import { ErrorLine } from "./ui.js";
import { Icon } from "./shellparts.js";
export function LocationLink({ place }) {
    return h("a", { class: "geo-location-link", href: `/search/geo?lat=${place.lat}&lon=${place.lon}` },
        h(Icon, { name: "map" }),
        place.name || `${place.lat.toFixed(4)}, ${place.lon.toFixed(4)}`);
}
export function GeoMap({ point, radius = 0, markers = [], onPick }) {
    const box = useRef(null), map = useRef(null), layers = useRef(null);
    const callback = useRef(onPick);
    callback.current = onPick;
    const [ready, setReady] = useState(false), [error, setError] = useState(null), [disabled, setDisabled] = useState(false);
    useEffect(() => {
        let active = true;
        let instance = null;
        let observer;
        void loadMapConfig().then(cfg => {
            if (!active || !box.current)
                return;
            if (!cfg.enabled) {
                setDisabled(true);
                return;
            }
            instance = L.map(box.current, { scrollWheelZoom: false, maxZoom: cfg.max_zoom });
            map.current = instance;
            instance.attributionControl.setPrefix(false);
            const two = !!cfg.twogis_tiles && (cfg.default_provider === "2gis" || cfg.osm_enabled === false);
            const attribution = two ? "© 2ГИС" : cfg.attribution;
            L.tileLayer(two ? cfg.twogis_tiles : cfg.tiles, { maxZoom: cfg.max_zoom, attribution: attribution.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`) }).addTo(instance);
            layers.current = L.layerGroup().addTo(instance);
            instance.setView([55, 40], 4);
            instance.on("click", e => callback.current({ lat: +e.latlng.lat.toFixed(6), lon: +(((e.latlng.lng + 180) % 360 + 360) % 360 - 180).toFixed(6), name: "" }));
            observer = new ResizeObserver(() => instance?.invalidateSize());
            observer.observe(box.current);
            setReady(true);
        }).catch(e => { if (active)
            setError(e); });
        return () => { active = false; observer?.disconnect(); instance?.remove(); map.current = null; layers.current = null; };
    }, []);
    useEffect(() => {
        if (!ready || !map.current || !point)
            return;
        map.current.setView([point.lat, point.lon], radius ? Math.max(4, Math.min(16, Math.floor(Math.log2(20000000 / radius)))) : 13);
    }, [ready, point?.lat, point?.lon, radius]);
    useEffect(() => {
        const group = layers.current;
        if (!ready || !group)
            return;
        group.clearLayers();
        if (point) {
            if (radius)
                L.circle([point.lat, point.lon], { radius, color: "#2878dc", weight: 1, fillOpacity: .09, interactive: false }).addTo(group);
            L.circleMarker([point.lat, point.lon], { radius: 8, color: "#fff", weight: 3, fillColor: "#2878dc", fillOpacity: 1, interactive: false }).addTo(group);
        }
        markers.forEach((p, i) => {
            const label = document.createElement("span");
            label.textContent = `${i + 1}. ${p.name || "Найденный материал"}`;
            L.circleMarker([p.lat, p.lon], { radius: 6, color: "#fff", weight: 2, fillColor: "#168979", fillOpacity: 1 }).addTo(group).bindTooltip(label);
        });
    }, [ready, point, radius, markers]);
    return h("div", { class: "geo-map-wrap" },
        h("div", { class: "geo-map", ref: box, "aria-label": "\u041A\u0430\u0440\u0442\u0430 \u0432\u044B\u0431\u043E\u0440\u0430 \u043C\u0435\u0441\u0442\u0430" }),
        h(ErrorLine, { error: error }),
        h("span", { class: "geo-map-hint" }, disabled ? "Карта отключена. Место можно задать координатами." : "Нажмите на карту, чтобы выбрать точку"));
}
export function CoordinateFields({ point, onChange }) {
    const [lat, setLat] = useState(point ? String(point.lat) : ""), [lon, setLon] = useState(point ? String(point.lon) : "");
    const emitted = useRef(null);
    useLayoutEffect(() => {
        if (point && emitted.current?.lat === point.lat && emitted.current?.lon === point.lon)
            return;
        setLat(point ? String(point.lat) : "");
        setLon(point ? String(point.lon) : "");
    }, [point?.lat, point?.lon]);
    function apply(a, b) {
        const x = Number(a), y = Number(b);
        if (a.trim() && b.trim() && Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 90 && Math.abs(y) <= 180) {
            const value = { lat: x, lon: y, name: point?.name ?? "" };
            emitted.current = value;
            onChange(value);
        }
    }
    return h("div", { class: "geo-coordinates" },
        h("label", null,
            "\u0428\u0438\u0440\u043E\u0442\u0430",
            h("input", { type: "number", step: "any", min: "-90", max: "90", value: lat, placeholder: "55.7558", onInput: e => setLat(e.currentTarget.value), onBlur: () => apply(lat, lon) })),
        h("label", null,
            "\u0414\u043E\u043B\u0433\u043E\u0442\u0430",
            h("input", { type: "number", step: "any", min: "-180", max: "180", value: lon, placeholder: "37.6173", onInput: e => setLon(e.currentTarget.value), onBlur: () => apply(lat, lon) })));
}
export function LocateButton({ onLocate }) {
    const [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const mounted = useRef(true);
    useEffect(() => () => { mounted.current = false; }, []);
    return h("div", null,
        h("button", { type: "button", class: "ghost geo-locate", disabled: busy, onClick: () => {
                setError(null);
                if (!navigator.geolocation) {
                    setError("Геолокация недоступна. Выберите точку на карте.");
                    return;
                }
                setBusy(true);
                navigator.geolocation.getCurrentPosition(p => { if (mounted.current) {
                    setBusy(false);
                    onLocate({ lat: +p.coords.latitude.toFixed(6), lon: +p.coords.longitude.toFixed(6), name: "" });
                } }, () => { if (mounted.current) {
                    setBusy(false);
                    setError("Не удалось определить место. Выберите его на карте или введите координаты.");
                } }, { timeout: 10000, maximumAge: 60000 });
            } },
            h(Icon, { name: "map" }),
            busy ? "Определяем место…" : "Моё местоположение"),
        error && h("p", { class: "error", role: "alert" }, error));
}
export function LocationPicker({ initial, hint, onClose, onSave }) {
    const dialog = useRef(null), [point, setPoint] = useState(initial ?? null), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    useEffect(() => { const previous = document.activeElement; dialog.current?.showModal(); return () => previous?.focus(); }, []);
    async function save(value) { setBusy(true); setError(null); try {
        await onSave(value);
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    return h("dialog", { class: "geo-picker", ref: dialog, "aria-label": "\u041C\u0435\u0441\u0442\u043E \u043D\u0430 \u043A\u0430\u0440\u0442\u0435", onClose: onClose, onCancel: e => { if (busy)
            e.preventDefault(); }, onKeyDown: e => e.stopPropagation() },
        h("header", null,
            h("div", null,
                h("small", null, "\u041C\u0415\u0421\u0422\u041E \u041D\u0410 \u041A\u0410\u0420\u0422\u0415"),
                h("h2", null, "\u0413\u0434\u0435 \u044D\u0442\u043E \u0431\u044B\u043B\u043E?")),
            h("button", { type: "button", class: "icon-btn", disabled: busy, "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u0432\u044B\u0431\u043E\u0440 \u043C\u0435\u0441\u0442\u0430", onClick: onClose }, "\u00D7")),
        h(GeoMap, { point: point, onPick: setPoint }),
        h("div", { class: "geo-picker-fields" },
            h(LocateButton, { onLocate: setPoint }),
            h(CoordinateFields, { point: point, onChange: setPoint }),
            h("label", null,
                "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u043C\u0435\u0441\u0442\u0430",
                h("input", { maxLength: 160, disabled: !point, value: point?.name ?? "", placeholder: "\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440, \u043F\u0430\u0440\u043A \u0443 \u043E\u0437\u0435\u0440\u0430", onInput: e => point && setPoint({ ...point, name: e.currentTarget.value }) })),
            h("p", { class: "muted" }, hint),
            h(ErrorLine, { error: error })),
        h("footer", null,
            initial && h("button", { type: "button", class: "ghost", disabled: busy, onClick: () => void save(null) }, "\u0423\u0431\u0440\u0430\u0442\u044C \u043C\u0435\u0441\u0442\u043E"),
            h("button", { type: "button", class: "primary", disabled: !point || busy, onClick: () => { const invalid = dialog.current?.querySelector('input:invalid'); if (invalid) {
                    invalid.reportValidity();
                    return;
                } void save(point); } }, busy ? "Сохраняем…" : "Сохранить место")));
}
