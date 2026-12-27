import { celebrate } from "./socialmotion.js";
import { ProfileBadges, MusicStatus, ShowcaseActions } from "./profileshowcase.js";
import { ProfileSupport } from "./supportcoins.js";
import { ProfileMedia } from "./profilemedia.js";
import { ProfileDetails, ProfileActions } from "./profiledetails.js";
import { ProfileCover, ProfileMotion } from "./profilecover.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { api, fullName, get, post } from "./api.js";
import { ProfileSidebar, ProfileWall } from "./profilecolumns.js";
import { PostList } from "./posts.js";
import { navigate } from "./router.js";
import { Avatar, ErrorLine, Loading, useLoad } from "./ui.js";
import { ReportButton } from "./report.js";
import { OrganizerReviews } from "./reviews.js";
import { AvatarUpload } from "./uploads.js";
import { startCall } from "./calls.js";
import { Icon } from "./shellparts.js";
const friendLabel = {
    none: "Добавить в друзья", request_sent: "Отменить заявку", request_received: "Принять заявку", friends: "Удалить из друзей",
};
export function ProfilePage({ username }) {
    return h(ProfileContent, { key: username, username: username });
}
function VisitorActions({ user, changing, friend }) {
    const more = useRef(null);
    const { status, can_write: canWrite } = user.relationship;
    const isFriend = status === "friends";
    function closeMore() {
        const menu = more.current;
        if (!menu?.open)
            return;
        menu.open = false;
        menu.querySelector("summary")?.focus();
    }
    useEffect(() => {
        const dismiss = (event) => {
            const menu = more.current;
            if (menu?.open && !menu.contains(event.target))
                menu.open = false;
        };
        const escape = (event) => {
            if (event.key === "Escape" && !event.defaultPrevented)
                closeMore();
        };
        document.addEventListener("pointerdown", dismiss);
        document.addEventListener("focusin", dismiss);
        document.addEventListener("keydown", escape);
        return () => {
            document.removeEventListener("pointerdown", dismiss);
            document.removeEventListener("focusin", dismiss);
            document.removeEventListener("keydown", escape);
        };
    }, []);
    const call = () => { closeMore(); startCall(user); };
    return (h("div", { class: "profile-actions visitor-profile-actions" },
        !isFriend && h("button", { class: status === "request_sent" ? "ghost" : "primary", disabled: changing, onClick: friend }, friendLabel[status]),
        isFriend && !canWrite && h("span", { class: "muted" }, "\u0412 \u0434\u0440\u0443\u0437\u044C\u044F\u0445"),
        canWrite && h("button", { class: isFriend ? "primary" : "ghost", onClick: () => navigate(`/im/u/${user.id}`) }, "\u041D\u0430\u043F\u0438\u0441\u0430\u0442\u044C"),
        isFriend && canWrite && h("button", { class: "ghost", onClick: call }, "\u041F\u043E\u0437\u0432\u043E\u043D\u0438\u0442\u044C"),
        h("details", { class: "profile-more", ref: more },
            h("summary", null,
                "\u0415\u0449\u0451 ",
                h(Icon, { name: "chevron" })),
            h("div", { class: "profile-action-panel" },
                !isFriend && canWrite && h("button", { class: "ghost", onClick: call }, "\u041F\u043E\u0437\u0432\u043E\u043D\u0438\u0442\u044C"),
                isFriend && h("button", { class: "ghost danger", disabled: changing, onClick: () => { closeMore(); friend(); } }, friendLabel.friends),
                h(ReportButton, { target: { type: "user", id: user.id }, cls: "ghost" })))));
}
function ProfileContent({ username }) {
    const [changing, setChanging] = useState(false);
    const prof = useLoad(() => get(`/users/by-username/${encodeURIComponent(username)}`), [username]);
    const showcase = useLoad(async () => {
        const person = prof.data;
        if (!person || person.closed || person.username.toLowerCase() !== username.toLowerCase())
            return null;
        return { id: person.id, view: await get(`/users/${person.id}/showcase`) };
    }, [username, prof.data]);
    const [error, setError] = useState(null);
    if (prof.error)
        return h(ErrorLine, { error: prof.error });
    const u = prof.data;
    if (!u || u.username.toLowerCase() !== username.toLowerCase())
        return h(Loading, null);
    const view = !u.closed && showcase.data?.id === u.id ? showcase.data.view : undefined;
    const rel = u.relationship.status;
    async function friend() {
        if (changing || (rel === "friends" && !confirm("Удалить этого человека из друзей?")))
            return;
        setChanging(true);
        setError(null);
        try {
            if (rel === "none" || rel === "request_received") {
                await post(`/users/${u.id}/friend`);
                celebrate("friends");
            }
            else
                await api("DELETE", `/users/${u.id}/friend`);
        }
        catch (e) {
            setError(e);
        }
        finally {
            prof.reload();
            setChanging(false);
        }
    }
    return (h("div", { class: "profile", "data-showcase": view?.settings.theme },
        !u.closed && h(ProfileCover, { key: u.id, id: u.id, self: rel === "self", video: view?.cover_url }),
        h("header", { class: u.closed ? "profile-head" : "profile-head profile-head-covered" },
            view?.avatar_url ? h("div", { class: "showcase-face" },
                h(Avatar, { user: u, size: 144 }),
                h(ProfileMotion, { key: view.avatar_url, url: view.avatar_url, portrait: true })) : rel === "self" ? h(AvatarUpload, { user: u, onSaved: prof.reload }) : h(Avatar, { user: u, size: 144 }),
            h("div", null,
                h("h1", null,
                    fullName(u),
                    h(AccountBadge, { id: u.id }),
                    u.plus && h("span", { class: "plus-badge", title: "SocialNet Premium \u00B7 \u041F\u043E\u0434\u043F\u0438\u0441\u043A\u0430 \u00AB\u041F\u043B\u044E\u0441\u00BB" }, "\u041F\u043B\u044E\u0441")),
                h("p", { class: "muted" },
                    "@",
                    u.username,
                    u.presence?.online ? " · в сети" : ""),
                u.status_text && h("p", { class: "status" }, u.status_text),
                u.city && h("p", { class: "muted" }, u.city),
                view?.music && h(MusicStatus, { track: view.music }),
                !u.closed && h(ProfileDetails, { user: u }),
                rel === "self" && h("a", { href: "/profile-preview" }, "\u041A\u0430\u043A \u0432\u0438\u0434\u044F\u0442 \u043C\u043E\u0439 \u043F\u0440\u043E\u0444\u0438\u043B\u044C")),
            rel === "self" && h(ProfileActions, { user: u, reload: prof.reload }),
            rel !== "self" && h(VisitorActions, { user: u, changing: changing, friend: friend })),
        h(ErrorLine, { error: error || showcase.error }),
        !u.closed && rel !== "self" && h(ProfileSupport, { key: u.id, person: u, self: false }),
        rel === "self" && view && h(ShowcaseActions, { id: u.id, plus: !!u.plus, view: view, reload: showcase.reload }),
        h("div", { class: rel === "self" ? "profile-columns" : "" },
            h("div", { class: rel === "self" ? "profile-primary" : "" },
                (view?.settings.blocks ?? ["about", "media", "reviews"]).map(block => {
                    switch (block) {
                        case "about": return u.about && h("p", { class: "about" }, u.about);
                        case "media": return rel === "self" && h(ProfileMedia, { key: u.id, id: u.id });
                        case "reviews": return !u.closed && h(OrganizerReviews, { userId: u.id });
                        case "badges": return view && h(ProfileBadges, { view: view });
                        case "interests": return view?.common?.length ? h("p", { class: "showcase-common" },
                            "\u041E\u0431\u0449\u0438\u0435 \u0438\u043D\u0442\u0435\u0440\u0435\u0441\u044B \u00B7 ",
                            view.common.join(" · ")) : null;
                        default: return null;
                    }
                }),
                u.closed ? h("p", { class: "empty" }, "\u041F\u0440\u043E\u0444\u0438\u043B\u044C \u0437\u0430\u043A\u0440\u044B\u0442. \u0417\u0430\u043F\u0438\u0441\u0438 \u0432\u0438\u0434\u044F\u0442 \u0442\u043E\u043B\u044C\u043A\u043E \u0434\u0440\u0443\u0437\u044C\u044F.") : (rel === "self" ? h(ProfileWall, { key: u.id, id: u.id }) : h(PostList, { path: `/users/${u.id}/posts`, empty: "\u0417\u0430\u043F\u0438\u0441\u0435\u0439 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442." }))),
            rel === "self" && !u.closed && h(ProfileSidebar, { key: u.id, id: u.id }))));
}
import { AccountBadge } from "./account-labels.js";
