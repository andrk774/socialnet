import { h, Fragment } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, fullName } from "./api.js";
import { Avatar, Empty, ErrorLine, Loading, useLoad } from "./ui.js";
function FriendCard({ user, open }) {
    const music = useLoad(() => get(`/users/${user.id}/music?limit=1`), [user.id]);
    return h("button", { class: "music-friend", onClick: open },
        h(Avatar, { user: user, size: 64 }),
        h("span", null,
            h("strong", null, fullName(user)),
            h("small", null, music.error ? "Музыка недоступна" : music.data ? `Треков: ${music.data.total}` : "Загрузка…")));
}
function FriendTracks({ user, rows }) {
    const [before, setBefore] = useState(null);
    const tracks = useLoad(() => get(`/users/${user.id}/music?limit=50${before ? `&before=${before}` : ""}`), [user.id, before]);
    return h(Fragment, null,
        h("h2", null,
            "\u041C\u0443\u0437\u044B\u043A\u0430: ",
            fullName(user)),
        h(ErrorLine, { error: tracks.error }),
        !tracks.data && !tracks.error ? h(Loading, null) : tracks.data?.items.length ? rows(tracks.data.items) : !tracks.error && h(Empty, null, "\u041F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B\u0445 \u0442\u0440\u0435\u043A\u043E\u0432."),
        h("div", { class: "music-friend-pages" },
            before && h("button", { class: "ghost", onClick: () => setBefore(null) }, "\u0412 \u043D\u0430\u0447\u0430\u043B\u043E"),
            tracks.data?.next_cursor != null && h("button", { class: "ghost", onClick: () => setBefore(tracks.data.next_cursor) }, "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0435 \u0442\u0440\u0435\u043A\u0438")));
}
export function MusicFriends({ userId, rows }) {
    const [expanded, setExpanded] = useState(false), [selected, setSelected] = useState(null);
    const [query, setQuery] = useState("");
    const friends = useLoad(async () => {
        const items = [];
        let after = null;
        do {
            const page = await get(`/users/${userId}/friends?limit=50${after ? `&after=${after}` : ""}`);
            items.push(...page.items);
            after = page.next_cursor;
        } while (after !== null);
        return items;
    }, [userId]);
    const [limit, setLimit] = useState(24);
    const filtered = (friends.data ?? []).filter(u => `${fullName(u)} ${u.username}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
    return h("div", { class: "music-panel music-friends" },
        h("div", { class: "music-section-head" },
            h("h2", null, "\u041C\u0443\u0437\u044B\u043A\u0430 \u0434\u0440\u0443\u0437\u0435\u0439"),
            h("button", { class: "link", onClick: () => { setExpanded(!expanded); setSelected(null); setQuery(""); } }, expanded ? "Свернуть" : "Показать всех ›")),
        h(ErrorLine, { error: friends.error }),
        !friends.data && !friends.error && h(Loading, null),
        selected ? h(Fragment, null,
            h("button", { class: "link", onClick: () => setSelected(null) }, "\u2039 \u0412\u0441\u0435 \u0434\u0440\u0443\u0437\u044C\u044F"),
            h(FriendTracks, { key: selected.id, user: selected, rows: rows })) : h(Fragment, null,
            expanded && h("input", { type: "search", placeholder: "\u041F\u043E\u0438\u0441\u043A \u0434\u0440\u0443\u0437\u0435\u0439", "aria-label": "\u041F\u043E\u0438\u0441\u043A \u0434\u0440\u0443\u0437\u0435\u0439 \u043F\u043E \u0438\u043C\u0435\u043D\u0438", value: query, onInput: e => { setQuery(e.currentTarget.value); setLimit(24); } }),
            h("div", { class: expanded ? "music-friends-grid" : "music-friends-strip" }, filtered.slice(0, expanded ? limit : 4).map(user => h(FriendCard, { key: user.id, user: user, open: () => { setSelected(user); setExpanded(true); } }))),
            friends.data && !filtered.length && h(Empty, null, query ? "Друзья не найдены." : "Здесь появится музыка ваших друзей."),
            expanded && filtered.length > limit && h("button", { class: "ghost", onClick: () => setLimit(limit + 24) }, "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0435\u0449\u0451")));
}
