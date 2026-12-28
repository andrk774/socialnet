import { liveFile, LivePlayer, liveLabel } from "./live-chat.js";
import { isPhotoFile, uploadAttachment } from "./attachment-files.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useLayoutEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError } from "./api.js";
import { Icon } from "./shellparts.js";
export const MAX_CHAT_FILES = 20;
/** Uploads remain a draft until Send. A failed item can be retried or removed. */
export function useChatFiles(conversation) {
    const [items, setItems] = useState([]);
    const current = useRef([]), generation = useRef(0);
    function update(next) { current.current = next; setItems(next); }
    function clear() { generation.current++; current.current.forEach(x => { if (x.preview)
        URL.revokeObjectURL(x.preview); }); update([]); }
    // Reset before the new conversation can receive input; a deferred mount effect
    // could otherwise discard files selected immediately after opening the chat.
    useLayoutEffect(() => { clear(); return () => { generation.current++; current.current.forEach(x => { if (x.preview)
        URL.revokeObjectURL(x.preview); }); current.current = []; }; }, [conversation]);
    async function transfer(item, epoch) {
        if (epoch !== generation.current || !current.current.some(x => x.key === item.key))
            return;
        const patch = (values) => { if (epoch === generation.current)
            update(current.current.map(x => x.key === item.key ? { ...x, ...values } : x)); };
        patch({ uploading: true, error: undefined });
        try {
            const result = await uploadAttachment(item.kind, item.file, { message: true });
            patch({ id: result.id, uploading: false });
        }
        catch (e) {
            patch({ uploading: false, error: e instanceof Error ? e.message : "Не удалось загрузить файл" });
        }
    }
    async function add(files, kind, otherCount) {
        if (!files.length)
            return;
        if (current.current.length + files.length + otherCount > MAX_CHAT_FILES)
            throw new ApiError(400, "attachment_limit", `Можно прикрепить до ${MAX_CHAT_FILES} вложений. Выберите меньше файлов.`);
        const added = files.map((file) => {
            const type = kind === "photo" || isPhotoFile(file) ? "photo" : "document";
            return { key: crypto.randomUUID(), file, kind: type, uploading: true, preview: type === "photo" ? URL.createObjectURL(file) : undefined };
        });
        const epoch = generation.current;
        update([...current.current, ...added]);
        for (const item of added)
            await transfer(item, epoch);
    }
    function remove(key) { const item = current.current.find(x => x.key === key); if (item?.preview)
        URL.revokeObjectURL(item.preview); update(current.current.filter(x => x.key !== key)); }
    function retry(key) { const item = current.current.find(x => x.key === key); if (item && !item.uploading)
        void transfer(item, generation.current); }
    return { items, add, remove, retry, clear, pending: items.some(x => x.uploading || !x.id),
        references: () => current.current.map(x => { if (!x.id || x.uploading)
            throw new ApiError(400, "attachment_pending", "Дождитесь загрузки файлов или удалите вложения с ошибкой."); return { kind: x.kind, id: x.id }; }) };
}
export function ChatFileDraft({ files, disabled }) {
    if (!files.items.length)
        return null;
    return h("section", { class: "chat-file-draft", "aria-label": "\u0412\u044B\u0431\u0440\u0430\u043D\u043D\u044B\u0435 \u0444\u0430\u0439\u043B\u044B" },
        h("header", null,
            h("strong", null,
                "\u0412\u043B\u043E\u0436\u0435\u043D\u0438\u044F \u00B7 ",
                files.items.length,
                " / ",
                MAX_CHAT_FILES),
            h("small", null, "\u041E\u0442\u043F\u0440\u0430\u0432\u044F\u0442\u0441\u044F \u0432\u043C\u0435\u0441\u0442\u0435 \u0441 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435\u043C")),
        h("div", { class: "chat-file-list" }, files.items.map(item => h("div", { class: "chat-file-card", key: item.key, "aria-busy": item.uploading },
            item.kind === "document" && liveFile(item.file) ? h(LivePlayer, { file: item.file }) : item.preview ? h("img", { src: item.preview, alt: "\u041F\u0440\u0435\u0434\u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440 \u0432\u043B\u043E\u0436\u0435\u043D\u0438\u044F" }) : h("span", { class: "chat-tool-symbol" },
                h(Icon, { name: "file" })),
            h("div", { class: "chat-file-info" },
                h("strong", { title: item.file.name }, item.kind === "document" && liveFile(item.file) ? liveLabel(item.file.name) : item.file.name),
                h("small", null,
                    Math.ceil(item.file.size / 1024),
                    " \u041A\u0411 \u00B7 ",
                    item.uploading ? "Загрузка…" : item.error ? "Ошибка загрузки" : "Готово"),
                item.error && h(Fragment, null,
                    h("span", { class: "chat-file-error", role: "alert" }, item.error),
                    h("button", { type: "button", disabled: disabled, onClick: () => files.retry(item.key) }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0443"))),
            h("button", { type: "button", class: "icon-btn", disabled: disabled, "aria-label": `Удалить вложение: ${item.file.name}`, onClick: () => files.remove(item.key) },
                h(Icon, { name: "close" }))))));
}
