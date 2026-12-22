import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, put, del } from "./api.js";
import { on } from "./realtime.js";
import { translate as t, useLocale } from "./i18n.js";
import { animateSocial } from "./socialmotion.js";
import { ChatDialog } from "./chatdialog.js";
const fallback = ["👍", "❤️", "😂", "😮", "😢", "🔥", "💩"];
function readPalette(value) {
    if (!Array.isArray(value))
        return fallback;
    const list = [...new Set(value.filter((item) => typeof item === "string" && item.trim() !== "" && item.length <= 32))];
    return list.length ? list : fallback;
}
export function useReactions(cid, ids) {
    const [items, setItems] = useState([]);
    const [choices, setChoices] = useState(fallback);
    const [failed, setFailed] = useState(false);
    const revision = useRef(0);
    const key = ids.join(",");
    async function refresh() {
        const request = ++revision.current;
        try {
            const result = [];
            let palette = fallback;
            for (let i = 0; i < ids.length; i += 100) {
                const page = await get(`/conversations/${cid}/reactions?ids=${ids.slice(i, i + 100).join(",")}`);
                if (request !== revision.current)
                    return;
                if (i === 0)
                    palette = readPalette(page.palette);
                result.push(...page.items);
            }
            setChoices(palette);
            setItems(result);
            setFailed(false);
        }
        catch {
            if (request === revision.current)
                setFailed(true);
        }
    }
    const latest = useRef(refresh);
    latest.current = refresh;
    useEffect(() => {
        void refresh();
        const reload = () => void refresh();
        const off = on("message_reaction", e => {
            if (e.conversation_id === cid && ids.includes(e.message_id))
                reload();
        });
        const connected = on("realtime_connected", reload);
        window.addEventListener("focus", reload);
        return () => { revision.current++; off(); connected(); window.removeEventListener("focus", reload); };
    }, [cid, key]);
    async function change(mid, emoji) {
        const path = `/conversations/${cid}/messages/${mid}/reaction`;
        if (emoji)
            await put(path, { emoji });
        else
            await del(path);
        await latest.current();
    }
    return { items, choices, change, failed, refresh };
}
export function ReactionBar({ mid, self, state }) {
    useLocale();
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);
    const people = state.items.filter(item => item.message_id === mid);
    const choices = state.choices ?? fallback;
    const counts = new Map();
    for (const { emoji } of people)
        counts.set(emoji, (counts.get(emoji) ?? 0) + 1);
    const mine = people.find(item => item.user_id === self)?.emoji;
    const mineButton = useRef(null);
    const last = useRef({ mid, mine });
    useEffect(() => {
        if (mine && last.current.mid === mid && last.current.mine !== mine)
            animateSocial(mineButton.current, "messages");
        last.current = { mid, mine };
    }, [mid, mine]);
    async function choose(emoji) {
        setBusy(true);
        setError(false);
        try {
            await state.change(mid, mine === emoji ? "" : emoji);
            setOpen(false);
        }
        catch {
            setError(true);
        }
        finally {
            setBusy(false);
        }
    }
    return h("div", { class: "reaction-bar" },
        h("button", { class: "chip", "aria-label": t("chat.react"), onClick: () => setOpen(true) }, "\u263A +"),
        [...counts].map(([emoji, count]) => h("button", { key: emoji, ref: mine === emoji ? mineButton : undefined, class: "chip", "aria-pressed": mine === emoji, onClick: () => setOpen(true) },
            emoji,
            " ",
            count)),
        open && h(ChatDialog, { title: t("chat.reactions"), close: () => setOpen(false) },
            h("div", { class: "reaction-bar reaction-picker" }, choices.map(emoji => h("button", { key: emoji, class: "chip", disabled: busy, "aria-pressed": mine === emoji, onClick: () => void choose(emoji) }, emoji))),
            mine && h("button", { class: "link", disabled: busy, onClick: () => void choose(mine) }, t("chat.unreact")),
            error && h("p", { role: "alert" }, t("chat.reactionError")),
            h("ul", null, people.map(p => h("li", { key: p.user_id },
                p.emoji,
                " ",
                p.name,
                " (#",
                p.user_id,
                ")")))));
}
