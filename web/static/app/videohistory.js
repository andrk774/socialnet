import { h } from "../vendor/preact/index.js";
import { useState, useEffect } from "../vendor/preact/hooks.js";
import { get, del } from "./api.js";
import { ErrorLine, useLoad } from "./ui.js";
import { Video } from "./posts.js";
export function VideoHistory({ open, onQueue } = {}) {
    const list = useLoad(() => get("/video-history"), []);
    useEffect(() => {
        onQueue?.({ items: list.data?.items.map(row => row.video).filter(v => v.mp4_url || v.hls_url) ?? [], busy: !list.data && !list.error, retry: list.error ? list.reload : undefined });
    }, [list.data, list.error]);
    const [error, setError] = useState(null);
    return h("section", null,
        h("h2", null, "\u0418\u0441\u0442\u043E\u0440\u0438\u044F \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u0430"),
        h("p", null, "\u0417\u0434\u0435\u0441\u044C \u043F\u043E\u043A\u0430\u0437\u0430\u043D\u044B \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 100 \u0432\u0438\u0434\u0435\u043E. \u041F\u0440\u0438 \u043E\u0447\u0438\u0441\u0442\u043A\u0435 \u0443\u0434\u0430\u043B\u044F\u0442\u0441\u044F \u0438\u0441\u0442\u043E\u0440\u0438\u044F, \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u044B\u0435 \u043F\u043E\u0437\u0438\u0446\u0438\u0438 \u0438 \u0434\u0430\u043D\u043D\u044B\u0435 \u043E \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u0435 \u043A\u043B\u0438\u043F\u043E\u0432. \u041E\u043D\u0438 \u043F\u0435\u0440\u0435\u0441\u0442\u0430\u043D\u0443\u0442 \u0432\u043B\u0438\u044F\u0442\u044C \u043D\u0430 \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0438."),
        h("button", { onClick: () => { if (confirm("Удалить историю видео, позиции и данные о просмотре клипов?"))
                void del("/video-history").then(list.reload, setError); } }, "\u041E\u0447\u0438\u0441\u0442\u0438\u0442\u044C \u0438\u0441\u0442\u043E\u0440\u0438\u044E"),
        h(ErrorLine, { error: error ?? list.error }),
        list.data?.items.length === 0 && h("p", null, "\u0412\u044B \u0435\u0449\u0451 \u043D\u0435 \u0441\u043C\u043E\u0442\u0440\u0435\u043B\u0438 \u0432\u0438\u0434\u0435\u043E."),
        list.data?.items.map(({ video: v, position }) => h("article", { class: "post", key: v.id },
            h("h3", null, v.title),
            h("p", null,
                "\u041E\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u043B\u0438\u0441\u044C \u043D\u0430 ",
                Math.floor(position / 60),
                ":",
                String(Math.floor(position % 60)).padStart(2, "0")),
            open ? h("button", { type: "button", class: "video-thumbnail", onClick: () => open(v, position), "aria-label": `Смотреть: ${v.title}` },
                v.poster_url && h("img", { src: v.poster_url, loading: "lazy", alt: "" }),
                h("span", { class: "video-play", "aria-hidden": "true" }, "\u25B6")) : h(Video, { src: v.hls_url, mp4: v.mp4_url, poster: v.poster_url, title: v.title }))));
}
