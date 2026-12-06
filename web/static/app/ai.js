import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, put, post, upload } from "./api.js";
import { ErrorLine } from "./ui.js";
export function AIPanel() {
    const [data, setData] = useState();
    const [key, setKey] = useState("");
    const [clear, setClear] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [saved, setSaved] = useState(false);
    useEffect(() => { void get("/admin/ai").then(setData).catch(setError); }, []);
    function change(k, v) { if (data)
        setData({ ...data, [k]: v }); setSaved(false); }
    return h("section", { class: "music-panel" },
        h("h2", null, "\u0418\u0441\u043A\u0443\u0441\u0441\u0442\u0432\u0435\u043D\u043D\u044B\u0439 \u0438\u043D\u0442\u0435\u043B\u043B\u0435\u043A\u0442"),
        h(ErrorLine, { error: error }),
        data && h("form", { onSubmit: async (e) => { e.preventDefault(); if (busy)
                return; setBusy(true); setError(null); setSaved(false); try {
                await put("/admin/ai", { ...data, api_key: key, clear_key: clear });
                setKey("");
                setClear(false);
                setData(await get("/admin/ai"));
                setSaved(true);
            }
            catch (e) {
                setError(e);
            }
            finally {
                setBusy(false);
            } } },
            h("fieldset", { disabled: busy, style: "display:grid;gap:14px;border:0;padding:0;min-width:0" },
                h("label", null,
                    "\u0420\u0435\u0436\u0438\u043C \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u044F",
                    h("select", { value: data.mode, onChange: e => change("mode", e.currentTarget.value) },
                        h("option", { value: "off" }, "\u0412\u044B\u043A\u043B\u044E\u0447\u0435\u043D\u043E"),
                        h("option", { value: "direct" }, "\u041F\u0440\u044F\u043C\u043E\u0435 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435"),
                        h("option", { value: "gateway" }, "\u0427\u0435\u0440\u0435\u0437 Mango AI"))),
                h("label", null,
                    "\u0424\u043E\u0440\u043C\u0430\u0442 \u043F\u0440\u043E\u0432\u0430\u0439\u0434\u0435\u0440\u0430",
                    h("select", { value: data.provider, onChange: e => { const provider = e.currentTarget.value; setData({ ...data, provider, base_url: provider === "yandex" ? "https://ai.api.cloud.yandex.net/v1" : provider === "openai" ? "https://api.openai.com/v1" : data.base_url }); setSaved(false); } },
                        h("option", { value: "openai" }, "OpenAI"),
                        h("option", { value: "yandex" }, "Yandex AI Studio (Api-Key)"),
                        h("option", { value: "compatible" }, "\u0421\u043E\u0432\u043C\u0435\u0441\u0442\u0438\u043C\u044B\u0439 API (Bearer)"))),
                h("label", null,
                    h("input", { type: "checkbox", checked: data.allow_users, onChange: e => change("allow_users", e.currentTarget.checked) }),
                    " \u0420\u0430\u0437\u0440\u0435\u0448\u0438\u0442\u044C \u0432\u0441\u0435\u043C \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F\u043C (\u0438\u043D\u0430\u0447\u0435 \u0442\u043E\u043B\u044C\u043A\u043E \u0430\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0442\u043E\u0440\u0430\u043C)"),
                h("label", null,
                    "\u0410\u0434\u0440\u0435\u0441 API (\u043F\u0440\u044F\u043C\u043E\u0435 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435 \u2014 HTTPS)",
                    h("input", { type: "url", required: true, maxLength: 512, value: data.base_url, onInput: e => change("base_url", e.currentTarget.value) })),
                h("label", null,
                    "\u041C\u043E\u0434\u0435\u043B\u044C \u0442\u0435\u043A\u0441\u0442\u0430",
                    h("input", { maxLength: 128, value: data.text_model, placeholder: "\u0418\u0434\u0435\u043D\u0442\u0438\u0444\u0438\u043A\u0430\u0442\u043E\u0440 \u043C\u043E\u0434\u0435\u043B\u0438 \u0443 \u043F\u0440\u043E\u0432\u0430\u0439\u0434\u0435\u0440\u0430", onInput: e => change("text_model", e.currentTarget.value) })),
                h("label", null,
                    "\u041C\u043E\u0434\u0435\u043B\u044C \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u0439",
                    h("input", { maxLength: 128, value: data.image_model, placeholder: "\u041E\u0441\u0442\u0430\u0432\u044C\u0442\u0435 \u043F\u0443\u0441\u0442\u044B\u043C, \u0447\u0442\u043E\u0431\u044B \u043E\u0442\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u0433\u0435\u043D\u0435\u0440\u0430\u0446\u0438\u044E \u0441\u0442\u0438\u043A\u0435\u0440\u043E\u0432", onInput: e => change("image_model", e.currentTarget.value) })),
                h("label", null,
                    "API-\u043A\u043B\u044E\u0447",
                    h("input", { type: "password", autoComplete: "new-password", maxLength: 4096, disabled: clear, value: key, placeholder: data.key_set ? "Сохранён — пустое поле не меняет ключ" : "Введите ключ провайдера", onInput: e => { setKey(e.currentTarget.value); setSaved(false); } })),
                h("label", null,
                    h("input", { type: "checkbox", checked: clear, onChange: e => { setClear(e.currentTarget.checked); setSaved(false); } }),
                    " \u0423\u0434\u0430\u043B\u0438\u0442\u044C \u043A\u043B\u044E\u0447"),
                h("p", { class: "muted" }, "\u041B\u0438\u043C\u0438\u0442 \u043D\u0430 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F \u0432 \u0441\u0443\u0442\u043A\u0438: 30 \u0437\u0430\u043F\u0440\u043E\u0441\u043E\u0432 \u0442\u0435\u043A\u0441\u0442\u0430 (\u0432\u043A\u043B\u044E\u0447\u0430\u044F \u0447\u0430\u0442 \u0441 \u0418\u0418) \u0438 5 \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u0439, \u0432\u043A\u043B\u044E\u0447\u0430\u044F \u043D\u0435\u0443\u0434\u0430\u0447\u043D\u044B\u0435 \u043F\u043E\u043F\u044B\u0442\u043A\u0438. \u041F\u0440\u043E\u0432\u0430\u0439\u0434\u0435\u0440 \u043C\u043E\u0436\u0435\u0442 \u0441\u043F\u0438\u0441\u044B\u0432\u0430\u0442\u044C \u043E\u043F\u043B\u0430\u0442\u0443 \u0437\u0430 \u0437\u0430\u043F\u0440\u043E\u0441\u044B. \u041F\u0440\u0438 \u0440\u0435\u0434\u0430\u043A\u0442\u0438\u0440\u043E\u0432\u0430\u043D\u0438\u0438 \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u044F\u0435\u0442\u0441\u044F \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u044B\u0439 \u0442\u0435\u043A\u0441\u0442; \u0432 \u0447\u0430\u0442\u0435 \u0441 \u0418\u0418 \u2014 \u0432\u043E\u043F\u0440\u043E\u0441 \u0438 \u0434\u043E 10 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0445 \u043F\u0430\u0440 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0439 \u044D\u0442\u043E\u0433\u043E \u0434\u0438\u0430\u043B\u043E\u0433\u0430. \u041B\u0438\u0447\u043D\u0430\u044F \u043F\u0435\u0440\u0435\u043F\u0438\u0441\u043A\u0430 \u0441 \u0434\u0440\u0443\u0433\u0438\u043C\u0438 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F\u043C\u0438 \u043D\u0435 \u043F\u0435\u0440\u0435\u0434\u0430\u0451\u0442\u0441\u044F."),
                h("label", null,
                    "\u041C\u0435\u0441\u044F\u0447\u043D\u044B\u0439 \u0440\u0435\u0437\u0435\u0440\u0432, USD",
                    h("input", { type: "number", min: "0.01", max: "1000", step: "0.01", value: data.monthly_microusd / 1000000, onInput: e => change("monthly_microusd", Math.round(Number(e.currentTarget.value) * 1000000)) })),
                h("label", null,
                    "\u0420\u0435\u0437\u0435\u0440\u0432 \u043D\u0430 \u0437\u0430\u043F\u0440\u043E\u0441, USD",
                    h("input", { type: "number", min: "0.000001", step: "0.000001", value: data.request_microusd / 1000000, onInput: e => change("request_microusd", Math.round(Number(e.currentTarget.value) * 1000000)) })),
                h("p", { class: "muted" }, "\u0420\u0435\u0437\u0435\u0440\u0432 \u043E\u0433\u0440\u0430\u043D\u0438\u0447\u0438\u0432\u0430\u0435\u0442 \u043F\u043E\u043F\u044B\u0442\u043A\u0438, \u043D\u043E \u043D\u0435 \u044F\u0432\u043B\u044F\u0435\u0442\u0441\u044F \u0441\u0447\u0451\u0442\u043E\u043C \u043F\u0440\u043E\u0432\u0430\u0439\u0434\u0435\u0440\u0430. \u041E\u0448\u0438\u0431\u043A\u0438 \u0442\u0430\u043A\u0436\u0435 \u0440\u0430\u0441\u0445\u043E\u0434\u0443\u044E\u0442 \u0440\u0435\u0437\u0435\u0440\u0432. \u0414\u043B\u044F Mango AI \u043E\u043F\u0435\u0440\u0430\u0442\u043E\u0440 \u0437\u0430\u0434\u0430\u0451\u0442 \u0434\u043E\u0432\u0435\u0440\u0435\u043D\u043D\u044B\u0439 SOCIAL_AI_GATEWAY_URL; \u0437\u0434\u0435\u0441\u044C \u0443\u043A\u0430\u0436\u0438\u0442\u0435 \u0442\u043E\u0442 \u0436\u0435 \u0430\u0434\u0440\u0435\u0441 \u0438 \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u044B\u0439 \u043A\u043B\u044E\u0447 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F. \u041F\u0443\u0441\u0442\u0430\u044F \u043C\u043E\u0434\u0435\u043B\u044C \u043E\u0442\u043A\u043B\u044E\u0447\u0430\u0435\u0442 \u0441\u043E\u043E\u0442\u0432\u0435\u0442\u0441\u0442\u0432\u0443\u044E\u0449\u0443\u044E \u0432\u043E\u0437\u043C\u043E\u0436\u043D\u043E\u0441\u0442\u044C. OCR \u0438 \u0440\u0435\u0447\u044C \u0437\u0434\u0435\u0441\u044C \u043D\u0435 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0430\u044E\u0442\u0441\u044F."),
                h("button", { type: "submit", class: "primary", style: "justify-self:start" }, busy ? "Сохранение…" : "Сохранить настройки ИИ"),
                h("button", { type: "button", onClick: async () => { setBusy(true); setError(null); try {
                        const r = await post("/admin/ai/test", { kind: "text" });
                        alert(r.message);
                    }
                    catch (e) {
                        setError(e);
                    }
                    finally {
                        setBusy(false);
                    } } }, "\u041F\u0440\u043E\u0432\u0435\u0440\u0438\u0442\u044C \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u044B\u0439 \u0442\u0435\u043A\u0441\u0442\u043E\u0432\u044B\u0439 API \u00B7 \u0432\u043E\u0437\u043C\u043E\u0436\u0435\u043D \u0440\u0430\u0441\u0445\u043E\u0434")),
            saved && h("p", { role: "status" }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u043E. \u0417\u0430\u043F\u0440\u043E\u0441\u044B \u043F\u0440\u043E\u0432\u0430\u0439\u0434\u0435\u0440\u0443 \u043F\u0440\u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u0438 \u043D\u0435 \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u044F\u044E\u0442\u0441\u044F.")));
}
export function AIText({ text, apply }) {
    const [enabled, setEnabled] = useState(false);
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState("");
    const [error, setError] = useState(null);
    useEffect(() => { void get("/ai/status").then(x => setEnabled(x.text)).catch(() => { }); }, []);
    if (!enabled)
        return null;
    return h("aside", null,
        h("details", { class: "chat-ai-details" },
            h("summary", null, "\u041F\u043E\u043C\u043E\u0449\u044C \u0418\u0418 \u0441 \u0442\u0435\u043A\u0441\u0442\u043E\u043C"),
            h("p", { class: "muted" }, "\u0418\u0418 \u043F\u043E\u043B\u0443\u0447\u0438\u0442 \u0442\u043E\u043B\u044C\u043A\u043E \u0442\u0435\u043A\u0441\u0442 \u0432\u0430\u0448\u0435\u0433\u043E \u0447\u0435\u0440\u043D\u043E\u0432\u0438\u043A\u0430."),
            h("button", { type: "button", disabled: busy || !text.trim(), onClick: async () => { setBusy(true); setError(null); setResult(""); try {
                    setResult((await post("/ai/generate", { kind: "text", prompt: text })).text);
                }
                catch (e) {
                    setError(e);
                }
                finally {
                    setBusy(false);
                } } }, busy ? "ИИ работает…" : "Улучшить текст с ИИ"),
            h(ErrorLine, { error: error }),
            result && h("div", null,
                h("p", { style: "white-space:pre-wrap" }, result),
                h("button", { type: "button", onClick: () => { apply(result); setResult(""); } }, "\u0412\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u0432 \u0447\u0435\u0440\u043D\u043E\u0432\u0438\u043A"),
                h("button", { type: "button", onClick: () => setResult("") }, "\u041E\u0442\u043C\u0435\u043D\u0430"))));
}
export function AISticker({ created }) {
    const [enabled, setEnabled] = useState(false), [prompt, setPrompt] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const [file, setFile] = useState(), [preview, setPreview] = useState(""), [source, setSource] = useState(), [result, setResult] = useState(), [saved, setSaved] = useState(false);
    useEffect(() => { void get("/ai/status").then(x => setEnabled(x.images)).catch(() => { }); }, []);
    useEffect(() => { if (!file) {
        setPreview("");
        return;
    } const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url); }, [file]);
    async function saveResult(photo) { await created(photo); setSaved(true); }
    async function generate() {
        if (busy || !prompt.trim())
            return;
        setBusy(true);
        setError(null);
        try {
            let base = source;
            if (file) {
                base = await upload("/media", file, { purpose: "sticker" });
                setSource(base);
                setFile(undefined);
            }
            const photo = await post("/ai/generate", { kind: "image", prompt: prompt.trim(), ...(base ? { source_media_id: base.id } : {}) });
            setResult(photo);
            setSaved(false);
            await saveResult(photo);
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    if (!enabled)
        return null;
    return h("div", { class: "ai-sticker-editor" },
        h("h4", null, "\u0421\u0442\u0438\u043A\u0435\u0440 \u0441 \u0418\u0418"),
        h("label", { class: "ai-sticker-file" },
            "\u0418\u0441\u0445\u043E\u0434\u043D\u0430\u044F \u043A\u0430\u0440\u0442\u0438\u043D\u043A\u0430 ",
            h("span", { class: "muted" }, "\u00B7 \u043D\u0435\u043E\u0431\u044F\u0437\u0430\u0442\u0435\u043B\u044C\u043D\u043E"),
            h("input", { type: "file", accept: "image/png,image/jpeg,image/gif", disabled: busy, "aria-label": "\u0418\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u0435 \u0434\u043B\u044F \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u0441 \u0418\u0418", onChange: e => { const selected = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (!selected)
                    return; if (selected.size > 10 * 1024 * 1024) {
                    setError(new Error("Выберите изображение до 10 МБ"));
                    return;
                } setFile(selected); setSource(undefined); setError(null); } })),
        (preview || source) && h("div", { class: "ai-sticker-source" },
            h("img", { src: preview || source?.thumb_url || source?.url, alt: "\u0418\u0441\u0445\u043E\u0434\u043D\u0430\u044F \u043A\u0430\u0440\u0442\u0438\u043D\u043A\u0430 \u0434\u043B\u044F \u0418\u0418" }),
            h("button", { type: "button", class: "ghost", disabled: busy, onClick: () => { setFile(undefined); setSource(undefined); } }, "\u0423\u0431\u0440\u0430\u0442\u044C \u0438\u0441\u0445\u043E\u0434\u043D\u0443\u044E \u043A\u0430\u0440\u0442\u0438\u043D\u043A\u0443")),
        h("label", null,
            file || source ? "Что изменить в картинке?" : "Стикер с ИИ: опишите картинку",
            h("textarea", { maxLength: 1000, disabled: busy, value: prompt, placeholder: file || source ? "Например: добавь солнечные очки и сделай фон прозрачным" : "Например: весёлый кот машет лапой", onInput: e => setPrompt(e.currentTarget.value) })),
        h("p", { class: "muted" },
            file || source ? "Исходная картинка и описание будут отправлены провайдеру ИИ." : "Описание будет отправлено провайдеру ИИ.",
            " \u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u044B \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u044E\u0442\u0441\u044F \u0432 \u0441\u0442\u0438\u043A\u0435\u0440\u0430\u0445. \u041A\u0430\u0436\u0434\u044B\u0439 \u043D\u043E\u0432\u044B\u0439 \u0432\u0430\u0440\u0438\u0430\u043D\u0442 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442 \u043B\u0438\u043C\u0438\u0442 \u0418\u0418."),
        h("button", { class: "primary", type: "button", disabled: busy || !prompt.trim(), onClick: () => void generate() }, busy ? "Создаём вариант…" : file || source ? "Изменить с ИИ" : result ? "Создать ещё вариант" : "Создать с ИИ"),
        h(ErrorLine, { error: error }),
        result && h("div", { class: "ai-sticker-result" },
            h("img", { src: result.url, alt: "\u0421\u043E\u0437\u0434\u0430\u043D\u043D\u044B\u0439 \u0441\u0442\u0438\u043A\u0435\u0440" }),
            h("div", null,
                saved ? h("p", { role: "status" }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0451\u043D \u0432 \u00AB\u041C\u043E\u0438\u0445 \u0441\u0442\u0438\u043A\u0435\u0440\u0430\u0445\u00BB") : h("button", { class: "ghost", disabled: busy, onClick: async () => { setBusy(true); setError(null); try {
                        await saveResult(result);
                    }
                    catch (e) {
                        setError(e);
                    }
                    finally {
                        setBusy(false);
                    } } }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0441\u0442\u0438\u043A\u0435\u0440"),
                h("button", { class: "ghost", type: "button", disabled: busy, onClick: () => { setSource(result); setFile(undefined); setPrompt(""); } }, "\u0418\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u044D\u0442\u043E\u0442 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442"))));
}
