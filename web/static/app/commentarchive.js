import { tr, translate } from "./i18n.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get } from "./api.js";
import { ErrorLine } from "./ui.js";
export function CommentArchivePage() {
    const [busy, setBusy] = useState(false), [count, setCount] = useState(0), [done, setDone] = useState(false), [error, setError] = useState(null);
    const cancel = useRef(false);
    useEffect(() => () => { cancel.current = true; }, []);
    async function download() {
        cancel.current = false;
        setBusy(true);
        setCount(0);
        setDone(false);
        setError(null);
        try {
            const parts = ["\uFEFFID;Post ID;Date UTC;Comment\r\n"];
            let after = 0, total = 0;
            const cell = (s) => '"' + String(s).replace(/^[=+@\-\t\r]/, "'$&").replace(/"/g, '""') + '"';
            do {
                const page = await get(`/users/me/comments?after=${after}`);
                if (cancel.current)
                    return;
                parts.push(page.items.map(c => [c.id, c.post_id, c.created_at, c.text].map(cell).join(";")).join("\r\n") + (page.items.length ? "\r\n" : ""));
                total += page.items.length;
                setCount(total);
                after = page.next_cursor || 0;
            } while (after);
            const url = URL.createObjectURL(new Blob(parts, { type: "text/csv;charset=utf-8" }));
            const a = document.createElement("a");
            a.href = url;
            a.download = "socialnet-my-comments.csv";
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            setDone(true);
        }
        catch (e) {
            if (!cancel.current)
                setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("article", { class: "library-panel info-page" },
        h("a", { href: "/help" }, tr("← Помощь")),
        h("h1", null, tr("Как найти все мои комментарии?")),
        h("p", null, tr("Скачайте сохранённые комментарии своего аккаунта socialnet в CSV. Файл открывается в Excel и других табличных редакторах.")),
        h("ol", null,
            h("li", null, tr("Нажмите «Скачать мои комментарии».")),
            h("li", null, tr("Дождитесь окончания выгрузки, не закрывая страницу.")),
            h("li", null, tr("Откройте файл и найдите нужную фразу поиском."))),
        h("p", { class: "muted" }, tr("В файл входят текст, дата, ID комментария и записи. Удалённые комментарии не восстанавливаются. Это выгрузка комментариев, а не полный архив аккаунта.")),
        h(ErrorLine, { error: error }),
        h("button", { class: "primary", disabled: busy, onClick: download }, tr("Скачать мои комментарии")),
        busy && h("button", { class: "ghost", onClick: () => { cancel.current = true; } }, tr("Отменить")),
        h("p", { role: "status" }, busy ? translate("comments.exportProgress", { count }) : done ? translate("comments.exportDone", { count }) : ""));
}
