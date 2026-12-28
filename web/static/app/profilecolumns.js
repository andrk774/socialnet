import { AnimatedGift } from "./live-chat.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, fullName } from "./api.js";
import { Avatar, useLoad, ErrorLine, Loading } from "./ui.js";
import { Composer, PostList } from "./posts.js";
import { Icon } from "./shellparts.js";
import { Gifts } from "./supportcoins.js";
function FriendPreviews({ id }) {
    const friends = useLoad(() => get(`/users/${id}/friends?preview=1`), [id]);
    const refresh = useRef(friends.reload);
    refresh.current = friends.reload;
    useEffect(() => {
        const update = () => { if (!document.hidden)
            refresh.current(); };
        const timer = setInterval(update, 60000);
        document.addEventListener("visibilitychange", update);
        return () => { clearInterval(timer); document.removeEventListener("visibilitychange", update); };
    }, [id]);
    function group(label, people, total, active) {
        return h("section", null,
            h("a", { class: "profile-side-title", href: active ? "/friends?tab=online" : "/friends" },
                label,
                h("span", null, total)),
            people.length ? h("div", { class: "profile-faces" }, people.slice(0, 4).map(user => h("a", { key: user.id, href: `/u/${user.username}`, title: fullName(user) },
                h("span", { class: "profile-face" },
                    h(Avatar, { user: user, size: 60 }),
                    active && h("i", { "aria-label": "\u041E\u043D\u043B\u0430\u0439\u043D" })),
                h("span", null, user.first_name || user.username)))) : h("a", { class: "profile-side-empty", href: "/search?type=users" }, "\u041D\u0430\u0439\u0442\u0438 \u0434\u0440\u0443\u0437\u0435\u0439"));
    }
    return h("div", { class: "profile-side-panel" },
        h(ErrorLine, { error: friends.error }),
        friends.error ? h("button", { class: "link", onClick: friends.reload }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C") : !friends.data ? h(Loading, null) : h(Fragment, null,
            !!friends.data.online_total && group("Друзья онлайн", friends.data.online, friends.data.online_total, true),
            group("Друзья", friends.data.items, friends.data.total, false)));
}
function GiftBox({ gift }) {
    if (window.MangoLive)
        return h(AnimatedGift, { name: gift.name, size: 68 });
    const colors = [["#d5325c", "#ffafc4"], ["#a84fb4", "#ffba4a"], ["#ed7047", "#f5cf68"], ["#337ac6", "#5cb9e3"], ["#f4a21c", "#f96255"]];
    const [box, lid] = colors[(gift.id - 1) % colors.length] || colors[0];
    return h("svg", { role: "img", "aria-label": gift.name, viewBox: "0 0 80 80" },
        h("title", null, gift.name),
        h("ellipse", { cx: "40", cy: "70", rx: "29", ry: "5", fill: "#1d3557", opacity: ".09" }),
        h("path", { d: "M13 32 40 39 67 32V61L40 70 13 61Z", fill: box }),
        h("path", { d: "M40 39 67 32V61L40 70Z", fill: "#1d3557", opacity: ".2" }),
        h("path", { d: "M9 23 40 16 71 23V34L40 43 9 34Z", fill: lid }),
        h("path", { d: "M9 23 40 31 71 23V34L40 43 9 34Z", fill: box }),
        h("path", { d: "M40 31 71 23V34L40 43Z", fill: "#1d3557", opacity: ".14" }),
        h("path", { d: "m21 26 29-8 8 2-30 8v38l-7-2z M58 26 30 18 22 20 51 28V66L58 64Z", fill: "#ffdf7e" }),
        h("path", { d: "M40 22C7 24 21-8 40 22 62-7 74 23 40 22Z", fill: "none", stroke: "#f7a91e", strokeWidth: "6", strokeLinejoin: "round" }),
        h("circle", { cx: "40", cy: "21", r: "5", fill: "#ffe692" }));
}
function ProfileGifts({ id }) {
    const list = useLoad(() => get(`/users/${id}/gifts?limit=3&with_total=1`), [id]);
    const modal = useRef(null);
    const [open, setOpen] = useState(false);
    return h("section", { class: "profile-side-panel" },
        h("button", { type: "button", class: "profile-gift-button", "aria-haspopup": "dialog", onClick: () => { setOpen(true); modal.current?.showModal(); } },
            h("span", { class: "profile-side-title" },
                "\u041F\u043E\u0434\u0430\u0440\u043A\u0438",
                h("span", null, list.data?.total)),
            !!list.data?.items.length && h("span", { class: "profile-gift-row" }, list.data.items.map(item => h(GiftBox, { key: item.id, gift: item.gift }))),
            list.data?.total === 0 && h("span", { class: "profile-side-empty" }, "\u0417\u0434\u0435\u0441\u044C \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F \u0432\u0430\u0448\u0438 \u043F\u043E\u0434\u0430\u0440\u043A\u0438")),
        h(ErrorLine, { error: list.error }),
        h("dialog", { ref: modal, class: "music-dialog profile-gifts-dialog", "aria-label": "\u041C\u043E\u0438 \u043F\u043E\u0434\u0430\u0440\u043A\u0438", onClose: () => setOpen(false) },
            h("button", { class: "music-dialog-close", type: "button", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C", onClick: () => modal.current?.close() }, "\u00D7"),
            h("h2", null, "\u041C\u043E\u0438 \u043F\u043E\u0434\u0430\u0440\u043A\u0438"),
            open && h(Gifts, { recipient: id })));
}
function Subscriptions() {
    const groups = useLoad(() => get("/communities?limit=5&with_total=1"), []);
    return h("section", { class: "profile-side-panel" },
        h("a", { class: "profile-side-title", href: "/communities" },
            "\u041F\u043E\u0434\u043F\u0438\u0441\u043A\u0438",
            h("span", null, groups.data?.total)),
        h(ErrorLine, { error: groups.error }),
        groups.data?.items.map(group => h("a", { key: group.id, class: "profile-subscription", href: `/c/${group.slug}` },
            group.avatar_url ? h("img", { alt: "", loading: "lazy", src: group.avatar_url }) : h("span", { class: "profile-group-letter" }, group.name.slice(0, 1)),
            h("span", null,
                h("strong", { title: group.name }, group.name),
                group.description && h("small", { title: group.description }, group.description)))),
        groups.data?.total === 0 && h("a", { href: "/communities", class: "profile-side-empty" }, "\u041D\u0430\u0439\u0442\u0438 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430"));
}
export function ProfileSidebar({ id }) {
    const [open, setOpen] = useState(false);
    return h("aside", { class: "profile-sidebar", "aria-label": "\u0421\u0432\u044F\u0437\u0438 \u0438 \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0438" },
        h("button", { type: "button", class: "profile-sidebar-toggle", "aria-expanded": open, "aria-controls": "profile-side-links", onClick: () => setOpen(!open) },
            "\u0414\u0440\u0443\u0437\u044C\u044F, \u043F\u043E\u0434\u0430\u0440\u043A\u0438 \u0438 \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0438",
            h(Icon, { name: "chevron" })),
        h("div", { id: "profile-side-links", class: open ? "profile-side-links expanded" : "profile-side-links" },
            h("a", { href: "/music?section=year", class: "profile-year-link" },
                h("svg", { width: "26", height: "26", viewBox: "0 0 28 28", "aria-hidden": "true", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinejoin: "round" },
                    h("path", { d: "m16 5 3 8 7 3-7 3-3 7-3-7-7-3 7-3Z" }),
                    h("path", { fill: "currentColor", stroke: "none", d: "m5 0 1.8 4L11 6 7 7.5 5 12 3.5 8 0 6l3.5-2Z" })),
                "\u041C\u043E\u0439 \u0433\u043E\u0434 \u0432 \u043C\u0443\u0437\u044B\u043A\u0435",
                h(Icon, { name: "chevron" })),
            h(FriendPreviews, { id: id }),
            h(ProfileGifts, { id: id }),
            h(Subscriptions, null),
            h("a", { class: "profile-digital", href: `/digital?author=${id}` }, "\u041C\u043E\u0438 \u0442\u043E\u0432\u0430\u0440\u044B \u0438 \u043F\u043B\u0430\u0442\u043D\u044B\u0435 \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0438")));
}
export function ProfileWall({ id }) {
    const [editor, edit] = useState(false), [mounted, mount] = useState(false), [mine, filter] = useState(false);
    const [searching, showSearch] = useState(false), [input, type] = useState(""), [query, find] = useState("");
    const append = useRef(undefined);
    const params = new URLSearchParams();
    if (mine)
        params.set("authored", "1");
    if (query)
        params.set("q", query);
    const path = `/users/${id}/posts` + (params.size ? "?" + params : "");
    useEffect(() => {
        const timer = setTimeout(() => find(input.trim()), 250);
        return () => clearTimeout(timer);
    }, [input]);
    useEffect(() => { if (editor)
        document.getElementById("composer-text")?.focus(); }, [editor]);
    function dismiss() { type(""); find(""); showSearch(false); }
    return h("section", { class: "profile-wall" },
        h("div", { class: "profile-create" },
            h("button", { type: "button", class: "profile-new-post", "aria-expanded": editor, onClick: () => { mount(true); edit(!editor); } },
                h(Icon, { name: editor ? "close" : "plus" }),
                editor ? "Свернуть редактор" : "Создать пост"),
            h("a", { href: "/videos?tab=mine&create=clip", title: "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u043A\u043B\u0438\u043F", "aria-label": "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u043A\u043B\u0438\u043F" },
                h(Icon, { name: "clips" })),
            h("a", { href: "/articles/new", title: "\u041D\u0430\u043F\u0438\u0441\u0430\u0442\u044C \u0441\u0442\u0430\u0442\u044C\u044E", "aria-label": "\u041D\u0430\u043F\u0438\u0441\u0430\u0442\u044C \u0441\u0442\u0430\u0442\u044C\u044E" },
                h(Icon, { name: "file" }))),
        mounted && h("div", { hidden: !editor },
            h(Composer, { onPosted: p => { append.current?.(p); dismiss(); edit(false); } })),
        h("div", { class: "profile-wall-tools" },
            h("button", { class: "profile-wall-tab", "aria-pressed": !mine, onClick: () => filter(false) }, "\u0413\u043B\u0430\u0432\u043D\u0430\u044F"),
            h("button", { class: "profile-wall-tab", "aria-pressed": mine, onClick: () => filter(true) }, "\u041C\u043E\u0438 \u043F\u043E\u0441\u0442\u044B"),
            h("button", { class: "profile-wall-search", "aria-label": "\u041F\u043E\u0438\u0441\u043A \u043F\u043E \u0437\u0430\u043F\u0438\u0441\u044F\u043C", "aria-expanded": searching, onClick: () => searching ? dismiss() : showSearch(true) },
                h(Icon, { name: "search" })),
            searching && h("input", { autoFocus: true, type: "search", maxLength: 100, "aria-label": "\u041D\u0430\u0439\u0442\u0438 \u0437\u0430\u043F\u0438\u0441\u044C", placeholder: "\u041F\u043E\u0438\u0441\u043A \u043F\u043E \u0437\u0430\u043F\u0438\u0441\u044F\u043C", value: input, onInput: e => type(e.currentTarget.value), onKeyDown: e => { if (e.key === "Escape")
                    dismiss(); } })),
        h(PostList, { profileWall: true, key: path, path: path, appendRef: append, empty: query ? "Записи не найдены" : "Здесь появятся ваши записи." }));
}
