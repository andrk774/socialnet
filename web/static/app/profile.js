import { celebrate } from "./socialmotion.js";
import { ProfileBadges, MusicStatus, ShowcaseActions } from "./profileshowcase.js";
import { ProfileSupport } from "./supportcoins.js";
import { ProfileMedia } from "./profilemedia.js";
import { ProfileDetails, ProfileActions } from "./profiledetails.js";
import { ProfileCover, ProfileMotion } from "./profilecover.js";
import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { api, fullName, get, post } from "./api.js";
import { ProfileSidebar, ProfileWall } from "./profilecolumns.js";
import { PostList } from "./posts.js";
import { navigate } from "./router.js";
import { Avatar, ErrorLine, Loading, useLoad } from "./ui.js";
import { ReportButton } from "./report.js";
import { OrganizerReviews } from "./reviews.js";
import { AvatarUpload } from "./uploads.js";
import { startCall } from "./calls.js";
const friendLabel = {
    none: "Добавить в друзья", request_sent: "Отменить заявку", request_received: "Принять заявку", friends: "Удалить из друзей",
};
export function ProfilePage({ username }) {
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
        setError(null);
        try {
            if (rel === "none" || rel === "request_received") {
                await post(`/users/${u.id}/friend`);
                celebrate("friends");
            }
            else
                await api("DELETE", `/users/${u.id}/friend`);
            prof.reload();
        }
        catch (e) {
            setError(e);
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
            rel !== "self" && (h("div", { class: "profile-actions" },
                h("button", { class: rel === "none" || rel === "request_received" ? "primary" : "ghost", onClick: friend }, friendLabel[rel]),
                u.relationship.can_write && h("button", { class: "ghost", onClick: () => navigate(`/im/u/${u.id}`) }, "\u041D\u0430\u043F\u0438\u0441\u0430\u0442\u044C"),
                u.relationship.can_write && h("button", { class: "ghost", onClick: () => startCall(u) }, "\u041F\u043E\u0437\u0432\u043E\u043D\u0438\u0442\u044C"),
                h(ReportButton, { target: { type: "user", id: u.id }, cls: "ghost" })))),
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
