import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, put, post } from "./api.js";
import { ErrorLine, Loading } from "./ui.js";
export function MapsAdmin() {
    const [settings, setSettings] = useState(null);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");
    const [results, setResults] = useState({});
    useEffect(() => { get("/admin/maps").then(setSettings, setError); }, []);
    function change(p) { if (settings)
        setSettings({ ...settings, ...p }); setMessage(""); setResults({}); }
    async function run(check) {
        if (!settings)
            return;
        setBusy(true);
        setError(null);
        setMessage("");
        setResults({});
        try {
            if (check)
                setResults(await post("/admin/maps/check", settings));
            else {
                setSettings(await put("/admin/maps", settings));
                setMessage("Настройки сохранены. Заново откройте карту, чтобы применить изменения.");
            }
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("section", { class: "library-panel" },
        h("h2", null, "\u041A\u0430\u0440\u0442\u044B"),
        h(ErrorLine, { error: error }),
        !settings && !error && h(Loading, null),
        settings && h("form", { onSubmit: e => { e.preventDefault(); void run(false); } },
            h("fieldset", { disabled: busy },
                h("legend", null, "\u041F\u0440\u043E\u0432\u0430\u0439\u0434\u0435\u0440\u044B"),
                h("p", null,
                    h("label", null,
                        h("input", { type: "checkbox", checked: settings.osm_enabled, onChange: e => change({ osm_enabled: e.currentTarget.checked }) }),
                        " OpenStreetMap")),
                h("p", null,
                    h("label", null,
                        h("input", { type: "checkbox", checked: settings.twogis_enabled, onChange: e => change({ twogis_enabled: e.currentTarget.checked }) }),
                        " 2\u0413\u0418\u0421")),
                h("p", null,
                    h("label", null,
                        h("input", { type: "checkbox", checked: settings.yandex_enabled, onChange: e => change({ yandex_enabled: e.currentTarget.checked }) }),
                        " \u042F\u043D\u0434\u0435\u043A\u0441 \u041A\u0430\u0440\u0442\u044B")),
                h("p", null,
                    h("label", null,
                        "\u041A\u043B\u044E\u0447 \u042F\u043D\u0434\u0435\u043A\u0441 Tiles API ",
                        h("input", { type: "password", autoComplete: "off", value: settings.yandex_key || "", maxLength: 2048, onInput: e => change({ yandex_key: e.currentTarget.value }) }))),
                h("p", { class: "muted" }, "\u041F\u043E\u0434\u043A\u043B\u044E\u0447\u0438\u0442\u0435 \u043F\u0430\u043A\u0435\u0442 \u00ABTiles API\u00BB \u0432 \u043A\u0430\u0431\u0438\u043D\u0435\u0442\u0435 \u042F\u043D\u0434\u0435\u043A\u0441\u0430 \u0438 \u043E\u0433\u0440\u0430\u043D\u0438\u0447\u044C\u0442\u0435 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u043D\u044B\u0439 \u043A\u043B\u044E\u0447 \u0434\u043E\u043C\u0435\u043D\u0430\u043C\u0438 \u0432\u0430\u0448\u0435\u0433\u043E \u0441\u0430\u0439\u0442\u0430. \u041A\u043B\u044E\u0447 JavaScript API \u2014 \u0434\u043B\u044F \u0434\u0440\u0443\u0433\u043E\u0433\u043E \u0441\u0435\u0440\u0432\u0438\u0441\u0430. \u0417\u0434\u0435\u0441\u044C \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442\u0441\u044F \u0441\u0445\u0435\u043C\u0430 \u043A\u0430\u0440\u0442\u044B; \u0441\u043F\u0443\u0442\u043D\u0438\u043A \u0438 \u043F\u0440\u043E\u0431\u043A\u0438 \u043D\u0435 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u044B."),
                h("p", null,
                    h("label", null,
                        "\u041A\u043B\u044E\u0447 2\u0413\u0418\u0421 Raster Tiles API ",
                        h("input", { type: "password", autoComplete: "off", value: settings.twogis_key, maxLength: 2048, onInput: e => change({ twogis_key: e.currentTarget.value }) }))),
                h("p", { class: "muted" }, "\u0411\u0440\u0430\u0443\u0437\u0435\u0440\u043D\u044B\u0439 \u043A\u043B\u044E\u0447 \u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D \u043F\u043E\u0441\u0435\u0442\u0438\u0442\u0435\u043B\u044F\u043C \u043A\u0430\u0440\u0442\u044B. \u041E\u0433\u0440\u0430\u043D\u0438\u0447\u044C\u0442\u0435 \u0435\u0433\u043E \u0434\u043E\u043C\u0435\u043D\u0430\u043C\u0438 \u0432\u0430\u0448\u0435\u0433\u043E \u0441\u0430\u0439\u0442\u0430 \u0432 \u043A\u0430\u0431\u0438\u043D\u0435\u0442\u0435 2\u0413\u0418\u0421. \u041E\u0447\u0438\u0441\u0442\u0438\u0442\u0435 \u043F\u043E\u043B\u0435 \u0434\u043B\u044F \u0443\u0434\u0430\u043B\u0435\u043D\u0438\u044F \u043A\u043B\u044E\u0447\u0430."),
                h("p", null,
                    h("label", null,
                        "\u041A\u0430\u0440\u0442\u0430 \u043F\u043E \u0443\u043C\u043E\u043B\u0447\u0430\u043D\u0438\u044E ",
                        h("select", { value: settings.default_provider, onChange: e => change({ default_provider: e.currentTarget.value }) },
                            h("option", { value: "osm" }, "OpenStreetMap"),
                            h("option", { value: "2gis" }, "2\u0413\u0418\u0421"),
                            h("option", { value: "yandex" }, "\u042F\u043D\u0434\u0435\u043A\u0441 \u041A\u0430\u0440\u0442\u044B")))),
                h("p", { class: "muted" }, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0432\u043A\u043B\u044E\u0447\u0451\u043D\u043D\u043E\u0433\u043E \u043F\u0440\u043E\u0432\u0430\u0439\u0434\u0435\u0440\u0430. \u0427\u0442\u043E\u0431\u044B \u043E\u0442\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u0432\u0441\u0435 \u043A\u0430\u0440\u0442\u044B, \u0441\u043D\u0438\u043C\u0438\u0442\u0435 \u0432\u0441\u0435 \u043E\u0442\u043C\u0435\u0442\u043A\u0438 \u0438 \u0432\u044B\u0431\u0435\u0440\u0438\u0442\u0435 OpenStreetMap. \u0418\u0441\u0442\u043E\u0447\u043D\u0438\u043A OSM \u0437\u0430\u0434\u0430\u0451\u0442\u0441\u044F \u0441\u0435\u0440\u0432\u0435\u0440\u043D\u043E\u0439 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u043E\u0439 TILE_URL."),
                h("button", { type: "submit" }, busy ? "Подождите…" : "Сохранить"),
                " ",
                h("button", { type: "button", onClick: () => void run(true) }, "\u041F\u0440\u043E\u0432\u0435\u0440\u0438\u0442\u044C \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435")),
            h("p", { role: "status" }, message),
            h("ul", { "aria-live": "polite" }, Object.entries(results).map(([k, v]) => h("li", { key: k },
                h("strong", null,
                    k === "osm" ? "OpenStreetMap" : k === "yandex" ? "Яндекс Карты" : "2ГИС",
                    ":"),
                " ",
                v))),
            h("p", { class: "muted" }, "\u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442 \u0432\u0432\u0435\u0434\u0451\u043D\u043D\u044B\u0435 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0431\u0435\u0437 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u044F \u0438 \u0437\u0430\u043F\u0440\u0430\u0448\u0438\u0432\u0430\u0435\u0442 \u043E\u0434\u0438\u043D \u0442\u0430\u0439\u043B \u0441 \u0441\u0435\u0440\u0432\u0435\u0440\u0430. \u041E\u0433\u0440\u0430\u043D\u0438\u0447\u0435\u043D\u0438\u044F \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u043D\u043E\u0433\u043E \u043A\u043B\u044E\u0447\u0430 \u043C\u043E\u0433\u0443\u0442 \u043E\u0442\u043B\u0438\u0447\u0430\u0442\u044C\u0441\u044F: \u043F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0442\u0430\u043A\u0436\u0435 \u043A\u0430\u0440\u0442\u0443 \u043C\u0430\u0440\u0448\u0440\u0443\u0442\u0430.")));
}
