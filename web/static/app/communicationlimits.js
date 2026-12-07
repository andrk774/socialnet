import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";
import { ErrorLine, Loading } from "./ui.js";
const fields = [
    { key: "call_speakers", label: "Собеседники в комнате звонка", min: 2, max: 32, help: "Участники с микрофоном и камерой. Прямые соединения между устройствами." },
    { key: "call_viewers", label: "Зрители эфира комнаты", min: 1, max: 128, help: "Только участники беседы. Ведущий передаёт видео каждому зрителю." },
    { key: "peer_live_viewers", label: "Зрители публичного эфира без медиасервера", min: 1, max: 128, help: "Лимит прямых подключений к устройству ведущего." },
    { key: "server_live_viewers", label: "Зрители серверного или внешнего эфира", min: 0, max: 100000, help: "0 — без прикладного лимита SocialNet. Реальная вместимость зависит от медиасервера и сети. У внешнего сервиса остаются собственные ограничения." }
];
export function CommunicationLimits() {
    const [data, setData] = useState(null), [error, setError] = useState(null), [busy, setBusy] = useState(false), [saved, setSaved] = useState(false), [revision, setRevision] = useState(0);
    useEffect(() => { let active = true; get("/admin/communication-limits").then(v => { if (active)
        setData(v); }, e => { if (active)
        setError(e); }); return () => { active = false; }; }, [revision]);
    const valid = !!data && fields.every(f => Number.isInteger(data[f.key]) && data[f.key] >= f.min && data[f.key] <= f.max);
    return h("section", { class: "communication-limits" },
        h("h3", null, "\u0412\u043C\u0435\u0441\u0442\u0438\u043C\u043E\u0441\u0442\u044C \u0437\u0432\u043E\u043D\u043A\u043E\u0432 \u0438 \u044D\u0444\u0438\u0440\u043E\u0432"),
        h("p", { class: "muted" }, "\u041D\u043E\u0432\u044B\u0435 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u044F \u043F\u0440\u0438\u043C\u0435\u043D\u044F\u044E\u0442\u0441\u044F \u043F\u0440\u0438 \u0441\u043B\u0435\u0434\u0443\u044E\u0449\u0435\u043C \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0438. \u0423\u0436\u0435 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0451\u043D\u043D\u044B\u0435 \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0438 \u043E\u0441\u0442\u0430\u043D\u0443\u0442\u0441\u044F \u0432 \u043A\u043E\u043C\u043D\u0430\u0442\u0435."),
        h(ErrorLine, { error: error }),
        !data ? (error ? h("button", { class: "ghost", onClick: () => { setError(null); setRevision(v => v + 1); } }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0443 \u043B\u0438\u043C\u0438\u0442\u043E\u0432") : h(Loading, null)) : h("form", { onSubmit: async (e) => { e.preventDefault(); if (!valid || busy)
                return; setBusy(true); setSaved(false); setError(null); try {
                setData(await put("/admin/communication-limits", data));
                setSaved(true);
            }
            catch (e) {
                setError(e);
            }
            finally {
                setBusy(false);
            } } },
            h("div", { class: "communication-limit-fields" }, fields.map(f => h("label", { key: f.key },
                f.label,
                h("input", { type: "number", required: true, min: f.min, max: f.max, step: "1", disabled: busy, value: Number.isFinite(data[f.key]) ? data[f.key] : "", "aria-describedby": `limit-${f.key}-help`, onInput: e => { setData({ ...data, [f.key]: e.currentTarget.value === "" ? NaN : Number(e.currentTarget.value) }); setSaved(false); } }),
                h("small", { id: `limit-${f.key}-help` }, f.help)))),
            h("p", { class: "muted" }, "\u041F\u043E\u0432\u044B\u0448\u0435\u043D\u0438\u0435 \u043B\u0438\u043C\u0438\u0442\u0430 \u043F\u0440\u044F\u043C\u044B\u0445 \u0441\u043E\u0435\u0434\u0438\u043D\u0435\u043D\u0438\u0439 \u0443\u0432\u0435\u043B\u0438\u0447\u0438\u0432\u0430\u0435\u0442 \u043D\u0430\u0433\u0440\u0443\u0437\u043A\u0443 \u043D\u0430 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0430. \u0414\u043B\u044F \u0431\u043E\u043B\u044C\u0448\u043E\u0439 \u0430\u0443\u0434\u0438\u0442\u043E\u0440\u0438\u0438 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0439\u0442\u0435 \u043F\u0443\u0431\u043B\u0438\u0447\u043D\u044B\u0439 \u044D\u0444\u0438\u0440 \u0447\u0435\u0440\u0435\u0437 \u043C\u0435\u0434\u0438\u0430\u0441\u0435\u0440\u0432\u0435\u0440 \u0438 \u043F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0435\u0433\u043E \u043F\u043E\u0434 \u043D\u0430\u0433\u0440\u0443\u0437\u043A\u043E\u0439."),
            h("button", { class: "primary", disabled: busy || !valid }, busy ? "Сохраняем…" : "Сохранить лимиты"),
            saved && h("p", { role: "status" }, "\u041B\u0438\u043C\u0438\u0442\u044B \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u044B")));
}
