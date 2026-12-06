import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { upload, put } from "./api.js";
import { ErrorLine } from "./ui.js";
export function CommunityAppearance({ id, avatar, cover, reload }) {
    const [busy, setBusy] = useState(false), [error, setError] = useState(null), [done, setDone] = useState(false);
    async function save(kind, file) { if (busy)
        return; setBusy(true); setDone(false); setError(null); try {
        const media = file ? await upload("/media", file) : null;
        await put(`/communities/${id}/appearance`, { kind, media_id: media?.id ?? "" });
        reload();
        setDone(true);
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    return h("section", { class: "community-appearance" },
        h("h2", null, "\u041E\u0444\u043E\u0440\u043C\u043B\u0435\u043D\u0438\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430"),
        h("p", { class: "muted" }, "\u0410\u0432\u0430\u0442\u0430\u0440 \u0438 \u043E\u0431\u043B\u043E\u0436\u043A\u0430 \u0432\u0438\u0434\u043D\u044B \u0432\u043E\u0448\u0435\u0434\u0448\u0438\u043C \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F\u043C \u043D\u0430 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430. \u0418\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u044F JPEG, PNG \u0438\u043B\u0438 GIF, \u0434\u043E 10 \u041C\u0411."),
        [["avatar", "Аватар", avatar], ["cover", "Обложка", cover]].map(([kind, label, src]) => h("div", { class: "community-image-editor" },
            src && h("img", { class: kind === "cover" ? "community-cover-preview" : "community-avatar-preview", src: src, alt: label }),
            h("label", null,
                label,
                h("input", { disabled: busy, type: "file", accept: "image/jpeg,image/png,image/gif", onChange: e => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (file)
                        void save(kind, file); } })),
            src && h("button", { class: "ghost", disabled: busy, onClick: () => void save(kind) },
                "\u0423\u0434\u0430\u043B\u0438\u0442\u044C ",
                label?.toLowerCase()))),
        h(ErrorLine, { error: error }),
        busy && h("p", { role: "status" }, "\u0421\u043E\u0445\u0440\u0430\u043D\u044F\u0435\u043C \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u0435\u2026"),
        done && h("p", { role: "status" }, "\u041E\u0444\u043E\u0440\u043C\u043B\u0435\u043D\u0438\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u043E"));
}
