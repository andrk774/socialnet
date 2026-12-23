import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { fullName, get } from "./api.js";
import { useLocale } from "./i18n.js";
import { Avatar } from "./ui.js";
import { Icon } from "./shellparts.js";
export function CallPicker({ owner, call }) {
    const en = useLocale() === "en";
    const root = useRef(null);
    const input = useRef(null);
    const [open, setOpen] = useState(false);
    const [text, setText] = useState("");
    const [selected, select] = useState(null);
    const [friends, setFriends] = useState([]);
    const [results, setResults] = useState([]);
    const [loading, busy] = useState(false);
    const [searching, wait] = useState(false);
    const [failed, fail] = useState(false);
    const [searchFailed, failSearch] = useState(false);
    const [retry, reload] = useState(0);
    const query = text.trim().replace(/^@/, "").toLocaleLowerCase();
    const search = Array.from(query).length >= 2;
    useEffect(() => {
        if (!open)
            return;
        const controller = new AbortController();
        const { signal } = controller;
        const close = (e) => { if (!root.current?.contains(e.target))
            setOpen(false); };
        document.addEventListener("pointerdown", close);
        document.addEventListener("focusin", close);
        async function load() {
            const users = new Map();
            const seen = new Set();
            let cursor = 0;
            busy(true);
            fail(false);
            setFriends([]);
            try {
                do {
                    const page = await get(`/users/${owner}/friends?limit=100&after=${cursor}`, signal);
                    if (signal.aborted)
                        return;
                    for (const u of page.items ?? [])
                        if (u.id !== owner)
                            users.set(u.id, u);
                    setFriends([...users.values()]);
                    cursor = page.next_cursor ?? 0;
                    if (cursor && seen.has(cursor))
                        throw Error("Repeated cursor");
                    seen.add(cursor);
                } while (cursor);
            }
            catch {
                if (!signal.aborted)
                    fail(true);
            }
            finally {
                if (!signal.aborted)
                    busy(false);
            }
        }
        void load();
        return () => {
            controller.abort();
            document.removeEventListener("pointerdown", close);
            document.removeEventListener("focusin", close);
        };
    }, [open, owner, retry]);
    useEffect(() => {
        setResults([]);
        failSearch(false);
        wait(search && open);
        if (!open || !search)
            return;
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            try {
                const r = await get("/search?type=users&q=" + encodeURIComponent(query), controller.signal);
                if (!controller.signal.aborted)
                    setResults(r.items.filter(u => u.id !== owner));
            }
            catch {
                if (!controller.signal.aborted)
                    failSearch(true);
            }
            finally {
                if (!controller.signal.aborted)
                    wait(false);
            }
        }, 300);
        return () => { clearTimeout(timer); controller.abort(); };
    }, [open, owner, query, retry]);
    const matches = friends.filter(u => !query || [fullName(u), u.username].some(s => s.toLocaleLowerCase().includes(query)));
    const ids = new Set(matches.map(u => u.id));
    const others = results.filter(u => !ids.has(u.id));
    function choose(user) {
        select(user);
        setText("");
        setOpen(false);
    }
    function row(user, chosen = false) {
        const name = fullName(user);
        const audio = en ? "Call" : "Позвонить", video = en ? "Video" : "Видео";
        function dial(withVideo) { choose(user); call(user, withVideo); }
        return h("div", { key: user.id, class: "call-history-row call-candidate", role: "group", "aria-label": name },
            h("button", { type: "button", class: "call-person", onClick: () => { if (chosen)
                    input.current?.focus();
                else
                    choose(user); } },
                h(Avatar, { user: user, size: 38 }),
                h("span", null,
                    h("strong", null, name),
                    h("small", null,
                        "@",
                        user.username))),
            h("button", { type: "button", class: "call-quick", "aria-label": audio, title: audio + " · " + name, onClick: () => dial(false) },
                h(Icon, { name: "phone" })),
            h("button", { type: "button", class: "call-quick", "aria-label": video, title: video + " · " + name, onClick: () => dial(true) },
                h("svg", { width: "21", height: "21", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linejoin": "round", "aria-hidden": "true" },
                    h("rect", { x: "2", y: "5", width: "14", height: "14", rx: "3" }),
                    h("path", { d: "m16 10 6-4v12l-6-4" }))));
    }
    function keydown(e) {
        if (e.key === "Escape" && open) {
            e.preventDefault();
            input.current?.focus();
            setOpen(false);
            return;
        }
        if (!["ArrowDown", "ArrowUp"].includes(e.key))
            return;
        e.preventDefault();
        if (!open) {
            setOpen(true);
            return;
        }
        const rows = [...root.current.querySelectorAll(".call-results .call-person")];
        const n = rows.indexOf(document.activeElement);
        const index = e.key === "ArrowDown" ? n + 1 : n < 0 ? rows.length - 1 : n - 1;
        (rows[index] ?? input.current)?.focus();
    }
    return h("div", { ref: root, class: "call-picker", onKeyDown: keydown },
        h("label", { for: "call-query" }, en ? "Who would you like to call?" : "Кому позвонить?"),
        h("div", { class: "call-query", "data-open": open },
            h(Icon, { name: "search" }),
            h("input", { id: "call-query", type: "search", autoComplete: "off", maxLength: 64, "aria-label": en ? "Find a person" : "Поиск собеседника", "aria-controls": open ? "call-results" : undefined, value: text, placeholder: en ? "Name or username" : "Имя или логин", onFocus: () => setOpen(true), onClick: () => setOpen(true), onInput: e => { select(null); setText(e.currentTarget.value); setResults([]); setOpen(true); } }),
            h("button", { type: "button", "aria-expanded": open, "aria-controls": open ? "call-results" : undefined, "aria-label": en ? "Friends list" : "Список друзей", onClick: () => setOpen(!open) },
                h(Icon, { name: "chevron" }))),
        open ? h("div", { id: "call-results", class: "call-results", role: "region", "aria-label": en ? "People" : "Собеседники" },
            matches.length > 0 && h("div", { class: "call-caption" }, en ? "Friends" : "Друзья"),
            matches.map(u => row(u)),
            others.length > 0 && h("div", { class: "call-caption" }, en ? "Other people" : "Другие пользователи"),
            others.map(u => row(u)),
            (failed || searchFailed) ? h("div", { class: "call-hint", role: "alert" },
                en ? "Couldn’t load the list." : "Не удалось загрузить список.",
                " ",
                h("button", { type: "button", class: "link", onClick: () => reload(n => n + 1) }, en ? "Try again" : "Повторить"))
                : loading || searching ? h("div", { class: "call-hint", role: "status" }, en ? "Searching…" : "Поиск…")
                    : !matches.length && !others.length && h("div", { class: "call-hint", role: "status" }, search ? (en ? "No matches" : "Никого не нашли") :
                        (en ? "Type at least two characters to search all users." : "Введите от двух символов для поиска по всем пользователям."))) : selected && row(selected, true));
}
