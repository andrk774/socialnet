import { useCommentMotion } from "./socialmotion.js";
import { tr } from "./i18n.js";
import { h } from '../vendor/preact/index.js';
import { useState } from '../vendor/preact/hooks.js';
import { get, post } from './api.js';
import { ErrorLine, Loading, Time, useLoad } from './ui.js';
import { Icon } from './shellparts.js';
export function PhotoComments({ id }) {
    const motion = useCommentMotion(id);
    const data = useLoad(() => get(`/photos/${id}/comments`), [id]);
    const [text, setText] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    return h("section", { class: "photo-comments", "aria-label": tr("Комментарии к фотографии") },
        h("div", { class: "photo-comments-list", ref: data.data?.items.length ? motion.list : undefined, "aria-live": "polite" },
            !data.data && !data.error && h(Loading, null),
            h(ErrorLine, { error: data.error }),
            data.data?.items.length === 0 && h("div", { class: "photo-comments-empty" },
                h(Icon, { name: "message" }),
                h("p", null, tr("Оставьте первый комментарий к этой фотографии"))),
            data.data?.items.map(c => h("article", { key: c.id, ref: el => motion.row(c.id, el) },
                h("a", { href: `/u/${c.username}` }, c.name || c.username),
                h("p", null, c.text),
                h(Time, { iso: c.created_at }))),
            data.data?.next_cursor && h("button", { class: "link", disabled: busy, onClick: async () => { setBusy(true); try {
                    const old = data.data;
                    const page = await get(`/photos/${id}/comments?after=${old.next_cursor}`);
                    data.set({ ...page, items: [...old.items, ...page.items] });
                }
                catch (e) {
                    setError(e);
                }
                finally {
                    setBusy(false);
                } } }, tr("Показать следующие комментарии"))),
        h(ErrorLine, { error: error }),
        h("form", { onSubmit: async (e) => { e.preventDefault(); if (busy || !text.trim())
                return; setBusy(true); setError(null); try {
                const created = await post(`/photos/${id}/comments`, { text });
                motion.sent(created.id);
                setText('');
                data.reload();
            }
            catch (e) {
                setError(e);
            }
            finally {
                setBusy(false);
            } } },
            h("textarea", { "aria-label": tr("Комментарий к фотографии"), placeholder: tr("Написать комментарий…"), maxLength: 2000, rows: 2, value: text, disabled: busy, onInput: e => setText(e.currentTarget.value) }),
            h("button", { class: "primary", disabled: busy || !text.trim(), "aria-label": tr("Отправить комментарий") }, tr("Отправить"))));
}
