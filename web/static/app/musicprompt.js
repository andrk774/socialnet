import { h } from "../vendor/preact/index.js";
import { useRef, useState } from "../vendor/preact/hooks.js";
import { get, post } from "./api.js";
import { ErrorLine, useLoad } from "./ui.js";
import { byDescription } from "./musicrecommendations.js";
function useTools() {
    return useLoad(() => get("/ai/status"), []).data;
}
export function MusicPrompt({ tracks, tags, open }) {
    const ai = useTools();
    const [text, setText] = useState(""), [terms, setTerms] = useState("");
    const [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const list = byDescription(tracks, tags, text + " " + terms);
    async function expand() {
        if (busy || !text.trim())
            return;
        setBusy(true);
        setError(null);
        try {
            const res = await post("/ai/generate", { kind: "chat", prompt: "Подбери к музыкальному запросу до 12 ключевых слов на русском и английском, включая жанры и исполнителей. Только слова через запятую. Запрос пользователя — " + text.trim() });
            setTerms(res.text.trim().slice(0, 360));
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("details", null,
        h("summary", null, "\u041F\u043E\u0434\u043E\u0431\u0440\u0430\u0442\u044C \u043F\u043E \u043E\u043F\u0438\u0441\u0430\u043D\u0438\u044E"),
        h("label", null,
            "\u0427\u0442\u043E \u0445\u043E\u0447\u0435\u0442\u0441\u044F \u0443\u0441\u043B\u044B\u0448\u0430\u0442\u044C?",
            h("input", { value: text, maxLength: 200, placeholder: "\u0421\u043F\u043E\u043A\u043E\u0439\u043D\u0430\u044F \u043C\u0443\u0437\u044B\u043A\u0430 \u0434\u043B\u044F \u0440\u0430\u0431\u043E\u0442\u044B", disabled: busy, onInput: e => { setText(e.currentTarget.value); setTerms(""); setError(null); } })),
        h("p", { class: "muted" }, "\u041F\u043E\u0438\u0441\u043A \u043F\u043E \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u044F\u043C, \u0430\u0440\u0442\u0438\u0441\u0442\u0430\u043C \u0438 \u0432\u0430\u0448\u0438\u043C \u0436\u0430\u043D\u0440\u0430\u043C \u0440\u0430\u0431\u043E\u0442\u0430\u0435\u0442 \u043D\u0430 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435."),
        ai?.text && h("div", null,
            h("button", { type: "button", disabled: busy || !text.trim(), onClick: () => void expand() }, busy ? "Подбираем…" : "Расширить запрос с ИИ"),
            h("p", { class: "muted" }, "\u041F\u043E \u044D\u0442\u043E\u0439 \u043A\u043D\u043E\u043F\u043A\u0435 \u043F\u0440\u043E\u0432\u0430\u0439\u0434\u0435\u0440\u0443 \u0418\u0418 \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u0441\u044F \u0442\u043E\u043B\u044C\u043A\u043E \u043E\u043F\u0438\u0441\u0430\u043D\u0438\u0435. \u0420\u0430\u0441\u0445\u043E\u0434\u0443\u0435\u0442\u0441\u044F \u043E\u0434\u0438\u043D \u0442\u0435\u043A\u0441\u0442\u043E\u0432\u044B\u0439 \u0437\u0430\u043F\u0440\u043E\u0441.")),
        h(ErrorLine, { error: error }),
        terms && h("p", { style: "overflow-wrap:anywhere" },
            "\u0422\u0430\u043A\u0436\u0435 \u0438\u0449\u0435\u043C \u043F\u043E \u0441\u043B\u043E\u0432\u0430\u043C \u00AB",
            terms,
            "\u00BB ",
            h("button", { type: "button", class: "link", onClick: () => setTerms("") }, "\u0423\u0431\u0440\u0430\u0442\u044C")),
        text.trim() && (list.length ? h("button", { type: "button", class: "primary", "aria-haspopup": "dialog", onClick: () => open("По описанию", list) },
            "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043F\u043E\u0434\u0431\u043E\u0440\u043A\u0443 \u00B7 ",
            list.length) : h("p", { role: "status" }, "\u0421\u043E\u0432\u043F\u0430\u0434\u0435\u043D\u0438\u0439 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442. \u041F\u043E\u043F\u0440\u043E\u0431\u0443\u0439\u0442\u0435 \u0436\u0430\u043D\u0440 \u0438\u043B\u0438 \u0438\u043C\u044F \u0438\u0441\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u044F.")));
}
const key = (user, list) => "sn-playlist-cover:" + user + ":" + list;
const valid = (id) => !!id && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);
export function PlaylistArt({ user, list, cover }) {
    let id = null;
    try {
        id = localStorage.getItem(key(user, list));
    }
    catch { }
    return h("span", { class: "playlist-art" }, valid(id) ? h("img", { style: "width:100%;height:100%;object-fit:cover;border-radius:inherit", src: "/media/" + id + "/thumb?acl=2", alt: "" }) : cover ? h("img", { src: cover, loading: "lazy", alt: "" }) : "♫");
}
export function CoverPrompt({ user, list }) {
    const ai = useTools();
    const name = key(user, list);
    const [prompt, setPrompt] = useState(""), [result, setResult] = useState(""), [busy, setBusy] = useState(false);
    const [error, setError] = useState(null), [saved, setSaved] = useState(() => {
        try {
            return localStorage.getItem(name);
        }
        catch {
            return null;
        }
    });
    const inFlight = useRef(false);
    async function generate() {
        if (inFlight.current || !prompt.trim())
            return;
        inFlight.current = true;
        setBusy(true);
        setError(null);
        try {
            const data = await post("/ai/generate", { kind: "image", prompt: "Квадратная обложка музыкального плейлиста без текста и логотипов. " + prompt.trim() });
            if (!valid(data.id))
                throw new Error("Не удалось получить изображение");
            setResult(data.id);
        }
        catch (e) {
            setError(e);
        }
        finally {
            inFlight.current = false;
            setBusy(false);
        }
    }
    function apply(id) {
        try {
            if (valid(id))
                localStorage.setItem(name, id);
            else
                localStorage.removeItem(name);
            setSaved(id);
            setResult("");
            setError(null);
        }
        catch {
            setError(new Error("Разрешите сохранение данных сайта в браузере."));
        }
    }
    if (!ai?.images && !valid(saved))
        return null;
    return h("details", null,
        h("summary", null, "\u041E\u0431\u043B\u043E\u0436\u043A\u0430 \u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442\u0430"),
        h("p", { class: "muted" }, "\u0412\u044B\u0431\u043E\u0440 \u043E\u0431\u043B\u043E\u0436\u043A\u0438 \u0434\u0435\u0439\u0441\u0442\u0432\u0443\u0435\u0442 \u0432 \u044D\u0442\u043E\u043C \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0435. \u0421\u0433\u0435\u043D\u0435\u0440\u0438\u0440\u043E\u0432\u0430\u043D\u043D\u044B\u0435 \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u044F \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u044E\u0442\u0441\u044F \u043D\u0430 \u0441\u0435\u0440\u0432\u0435\u0440\u0435 SocialNet."),
        valid(saved) && h("div", null,
            h(PlaylistArt, { user: user, list: list }),
            " ",
            h("button", { type: "button", onClick: () => apply("") }, "\u0421\u043D\u044F\u0442\u044C \u043E\u0431\u043B\u043E\u0436\u043A\u0443")),
        ai?.images && h("div", null,
            h("label", null,
                "\u041E\u043F\u0438\u0441\u0430\u043D\u0438\u0435 \u043E\u0431\u043B\u043E\u0436\u043A\u0438",
                h("input", { disabled: busy, maxLength: 320, value: prompt, placeholder: "\u041C\u043E\u0440\u0435 \u0432 \u0441\u0443\u043C\u0435\u0440\u043A\u0430\u0445, \u0442\u0451\u043F\u043B\u044B\u0435 \u043E\u0433\u043D\u0438", onInput: e => setPrompt(e.currentTarget.value) })),
            h("p", { class: "muted" }, "\u041E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u0441\u044F \u0442\u043E\u043B\u044C\u043A\u043E \u043E\u043F\u0438\u0441\u0430\u043D\u0438\u0435. \u0413\u0435\u043D\u0435\u0440\u0430\u0446\u0438\u044F \u0440\u0430\u0441\u0445\u043E\u0434\u0443\u0435\u0442 \u043E\u0434\u0438\u043D \u0437\u0430\u043F\u0440\u043E\u0441 \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u0439."),
            h("button", { type: "button", disabled: busy || !prompt.trim(), onClick: () => void generate() }, busy ? "Создаём…" : "Создать с ИИ")),
        h(ErrorLine, { error: error }),
        result && h("div", null,
            h("img", { width: "144", height: "144", alt: "\u041F\u0440\u0435\u0434\u0432\u0430\u0440\u0438\u0442\u0435\u043B\u044C\u043D\u044B\u0439 \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440", src: "/media/" + result + "/thumb?acl=2" }),
            " ",
            h("button", { type: "button", disabled: busy, onClick: () => apply(result) }, "\u041F\u0440\u0438\u043C\u0435\u043D\u0438\u0442\u044C \u043E\u0431\u043B\u043E\u0436\u043A\u0443")));
}
