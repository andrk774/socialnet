import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, post, del } from "./api.js";
import { ErrorLine, useLoad } from "./ui.js";
export { readPreviewFiles } from "./hostedpackage.js";
import { readPreviewFiles, codeReady, codeBytes, defaultHostingLimits } from "./hostedpackage.js";
export function PreviewFileUpload({ onLoaded }) {
    const [busy, setBusy] = useState(false), [error, setError] = useState(null), [loaded, setLoaded] = useState(null);
    const limits = useLoad(() => get("/app-directory/hosting-limits"), []);
    async function upload(input) { const files = Array.from(input.files || []); if (!files.length)
        return; setBusy(true); setError(null); try {
        const code = await readPreviewFiles(files, limits.data || defaultHostingLimits);
        onLoaded(code);
        setLoaded(code);
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
        input.value = "";
    } }
    return h("section", { class: "stack" },
        h("div", { class: "row" },
            h("label", null,
                "\u0412\u044B\u0431\u0440\u0430\u0442\u044C \u0444\u0430\u0439\u043B\u044B",
                h("input", { type: "file", multiple: true, accept: ".html,.htm,.css,.js,.mjs,.json,.txt", disabled: busy, onChange: e => void upload(e.currentTarget) })),
            h("label", null,
                "\u0412\u044B\u0431\u0440\u0430\u0442\u044C \u043F\u0430\u043F\u043A\u0443",
                h("input", { type: "file", multiple: true, ...{ webkitdirectory: "" }, disabled: busy, onChange: e => void upload(e.currentTarget) }))),
        h(ErrorLine, { error: error || limits.error }),
        loaded && h("p", { role: "status" },
            "\u0417\u0430\u0433\u0440\u0443\u0436\u0435\u043D\u043E \u0444\u0430\u0439\u043B\u043E\u0432: ",
            loaded.files?.length),
        h("p", { class: "hint" },
            "\u041D\u0435\u0441\u043A\u043E\u043B\u044C\u043A\u043E HTML, CSS \u0438 JavaScript, \u043C\u043E\u0434\u0443\u043B\u0438 MJS, \u0434\u0430\u043D\u043D\u044B\u0435 JSON \u0438 TXT. \u0414\u043E ",
            (limits.data || defaultHostingLimits).max_files,
            " \u0444\u0430\u0439\u043B\u043E\u0432 \u0438 ",
            Math.floor((limits.data || defaultHostingLimits).max_bytes / 1048576),
            " \u041C\u0438\u0411 \u043D\u0430 \u043F\u0430\u043A\u0435\u0442 \u2014 \u043B\u0438\u043C\u0438\u0442 \u0437\u0430\u0434\u0430\u0451\u0442 \u0430\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0442\u043E\u0440 \u0441\u0435\u0440\u0432\u0435\u0440\u0430. \u0417\u0430\u0433\u0440\u0443\u0437\u043A\u0430 \u0437\u0430\u043C\u0435\u043D\u044F\u0435\u0442 \u043A\u043E\u0434. \u0414\u043B\u044F \u0432\u043B\u043E\u0436\u0435\u043D\u043D\u044B\u0445 \u043F\u0430\u043F\u043E\u043A \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0439\u0442\u0435 \u00AB\u0412\u044B\u0431\u0440\u0430\u0442\u044C \u043F\u0430\u043F\u043A\u0443\u00BB, \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u0439\u0442\u0435 \u043E\u0442\u043D\u043E\u0441\u0438\u0442\u0435\u043B\u044C\u043D\u044B\u0435 \u0441\u0441\u044B\u043B\u043A\u0438. \u0412\u043D\u0435\u0448\u043D\u0438\u0435 \u0431\u0438\u0431\u043B\u0438\u043E\u0442\u0435\u043A\u0438 \u0438 API \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B \u043F\u043E HTTPS; \u0434\u043B\u044F \u0437\u0430\u043F\u0440\u043E\u0441\u043E\u0432 API \u0441\u0435\u0440\u0432\u0435\u0440 \u0434\u043E\u043B\u0436\u0435\u043D \u0440\u0430\u0437\u0440\u0435\u0448\u0430\u0442\u044C CORS. \u041F\u0430\u0440\u043E\u043B\u0438 \u0438 \u0441\u0435\u043A\u0440\u0435\u0442\u043D\u044B\u0435 API-\u043A\u043B\u044E\u0447\u0438 \u0432 \u043A\u043E\u0434 \u043D\u0435 \u0432\u0441\u0442\u0430\u0432\u043B\u044F\u0439\u0442\u0435."));
}
export function AppPreviews({ id, code }) {
    const limits = useLoad(() => get("/app-directory/hosting-limits"), []);
    const list = useLoad(() => get(`/app-directory/${id}/previews`), [id]);
    const [created, setCreated] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState(null), [copied, setCopied] = useState(false);
    const url = created?.url ? new URL(created.url, location.origin).href : "";
    return h("section", { class: "library-panel stack" },
        h("h2", null, "\u0422\u0435\u0441\u0442\u043E\u0432\u0430\u044F HTTPS-\u0441\u0441\u044B\u043B\u043A\u0430"),
        h("p", null, "\u0421\u043E\u0437\u0434\u0430\u0439\u0442\u0435 \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u044B\u0439 \u043F\u0440\u0435\u0434\u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440 \u0442\u0435\u043A\u0443\u0449\u0435\u0433\u043E \u043A\u043E\u0434\u0430, \u0432\u043A\u043B\u044E\u0447\u0430\u044F \u043D\u0435\u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u044B\u0435 \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F. \u041F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u044F \u0432 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0435 \u043D\u0435 \u0442\u0440\u0435\u0431\u0443\u0435\u0442\u0441\u044F."),
        h("p", { class: "hint" }, "\u0421\u0441\u044B\u043B\u043A\u0430 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430 \u043A\u0430\u0436\u0434\u043E\u043C\u0443, \u043A\u043E\u043C\u0443 \u0432\u044B \u0435\u0451 \u043F\u0435\u0440\u0435\u0434\u0430\u0434\u0438\u0442\u0435, \u0431\u0435\u0437 \u0432\u0445\u043E\u0434\u0430. \u0421\u0440\u043E\u043A \u2014 7 \u0434\u043D\u0435\u0439, \u043C\u0430\u043A\u0441\u0438\u043C\u0443\u043C 5 \u0434\u0435\u0439\u0441\u0442\u0432\u0443\u044E\u0449\u0438\u0445 \u0441\u0441\u044B\u043B\u043E\u043A. \u041A\u0430\u0436\u0434\u0430\u044F \u043E\u0442\u043A\u0440\u044B\u0432\u0430\u0435\u0442 \u0437\u0430\u0444\u0438\u043A\u0441\u0438\u0440\u043E\u0432\u0430\u043D\u043D\u0443\u044E \u0432\u0435\u0440\u0441\u0438\u044E. \u041E\u0442\u0437\u044B\u0432 \u0431\u043B\u043E\u043A\u0438\u0440\u0443\u0435\u0442 \u043D\u043E\u0432\u044B\u0435 \u043E\u0442\u043A\u0440\u044B\u0442\u0438\u044F; \u0443\u0436\u0435 \u043E\u0442\u043A\u0440\u044B\u0442\u043E\u0435 \u043E\u043A\u043D\u043E \u043F\u0440\u043E\u0434\u043E\u043B\u0436\u0438\u0442 \u0440\u0430\u0431\u043E\u0442\u0430\u0442\u044C \u0434\u043E \u0437\u0430\u043A\u0440\u044B\u0442\u0438\u044F."),
        h(ErrorLine, { error: error || list.error }),
        h("button", { type: "button", class: "primary", disabled: busy || !codeReady(code) || codeBytes(code) > (limits.data || defaultHostingLimits).max_bytes, onClick: async () => { setBusy(true); setError(null); try {
                setCreated(await post(`/app-directory/${id}/previews`, { code }));
                setCopied(false);
                list.reload();
            }
            catch (e) {
                setError(e);
            }
            finally {
                setBusy(false);
            } } }, busy ? "Подождите…" : "Создать тестовую ссылку"),
        created && h("div", { class: "stack" },
            h("label", null,
                "\u0421\u0441\u044B\u043B\u043A\u0430 \u043D\u0430 \u043F\u0440\u0435\u0434\u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440",
                h("input", { readOnly: true, value: url, onFocus: e => e.currentTarget.select() })),
            h("div", { class: "row" },
                h("a", { class: "primary", href: url, target: "_blank", rel: "noopener noreferrer", "data-external": true }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043F\u0440\u0435\u0434\u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440 \u2197"),
                h("button", { type: "button", onClick: async () => { try {
                        await navigator.clipboard.writeText(url);
                        setCopied(true);
                    }
                    catch {
                        setError(new Error("Выделите и скопируйте ссылку из поля."));
                    } } }, copied ? "Скопировано" : "Копировать ссылку")),
            h("p", null, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u0435 \u0441\u0441\u044B\u043B\u043A\u0443 \u0441\u0435\u0439\u0447\u0430\u0441: \u043F\u043E\u0441\u043B\u0435 \u043F\u0435\u0440\u0435\u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0438 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u044B \u043E\u043D\u0430 \u043D\u0435 \u043F\u043E\u043A\u0430\u0437\u044B\u0432\u0430\u0435\u0442\u0441\u044F \u043F\u043E\u0432\u0442\u043E\u0440\u043D\u043E.")),
        list.data?.items.map(p => h("div", { class: "row", key: p.id },
            h("span", null,
                "\u0412\u0435\u0440\u0441\u0438\u044F \u043E\u0442 ",
                new Date(p.created_at).toLocaleString(),
                " \u00B7 \u0434\u043E ",
                new Date(p.expires_at).toLocaleString()),
            h("button", { type: "button", class: "ghost", disabled: busy, onClick: async () => { setBusy(true); setError(null); try {
                    await del(`/app-directory/${id}/previews/${p.id}`);
                    if (created?.id === p.id)
                        setCreated(null);
                    list.reload();
                }
                catch (e) {
                    setError(e);
                }
                finally {
                    setBusy(false);
                } } }, "\u041E\u0442\u043E\u0437\u0432\u0430\u0442\u044C \u0441\u0441\u044B\u043B\u043A\u0443"))));
}
