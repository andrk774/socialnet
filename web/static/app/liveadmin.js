import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get } from "./api.js";
import { ErrorLine } from "./ui.js";
import { TURNPanel } from "./turn.js";
import { CommunicationLimits } from "./communicationlimits.js";
export function LiveAdmin() {
    const [data, setData] = useState();
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    async function check() { setBusy(true); setError(null); try {
        setData(await get("/admin/live/health"));
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    useEffect(() => { void check(); }, []);
    return h("section", null,
        h("h2", null, "\u042D\u0444\u0438\u0440\u044B"),
        h(ErrorLine, { error: error }),
        h("button", { disabled: busy, onClick: check }, busy ? "Проверяем…" : "Проверить подключение"),
        data && h("div", null,
            h("p", null,
                "\u0420\u0435\u0436\u0438\u043C: ",
                data.server_configured ? "сервер трансляций" : "прямое соединение",
                "."),
            h("p", null,
                "\u0421\u0435\u0440\u0432\u0435\u0440: ",
                data.media_reachable ? "отвечает по HTTP" : "подключение не подтверждено",
                ". TURN: ",
                data.turn_configured ? "настроен" : "не настроен",
                "."),
            h("p", null,
                "\u0412 \u044D\u0444\u0438\u0440\u0435: ",
                data.live,
                ". \u0417\u0430\u043F\u043B\u0430\u043D\u0438\u0440\u043E\u0432\u0430\u043D\u043E: ",
                data.scheduled,
                "."),
            h("p", null, data.note)),
        h("p", null, "\u0421\u0435\u0440\u0432\u0435\u0440 \u0442\u0440\u0430\u043D\u0441\u043B\u044F\u0446\u0438\u0439 \u0438 \u0445\u0440\u0430\u043D\u0438\u043B\u0438\u0449\u0435 \u0437\u0430\u043F\u0438\u0441\u0435\u0439 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0430\u044E\u0442\u0441\u044F \u043F\u0440\u0438 \u0440\u0430\u0437\u0432\u0451\u0440\u0442\u044B\u0432\u0430\u043D\u0438\u0438. \u041F\u043E\u0441\u043B\u0435 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u044F \u0441\u043E\u0437\u0434\u0430\u0439\u0442\u0435 \u043D\u043E\u0432\u044B\u0439 \u044D\u0444\u0438\u0440. \u0414\u043B\u044F \u043A\u0430\u043C\u0435\u0440\u044B \u043D\u0430 \u0434\u0440\u0443\u0433\u0438\u0445 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0430\u0445 \u043D\u0443\u0436\u0435\u043D HTTPS."),
        h("a", { href: "/live" }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u044D\u0444\u0438\u0440\u044B"),
        h(CommunicationLimits, null),
        h(TURNPanel, null));
}
