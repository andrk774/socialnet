import { FamilyPlans } from "./plans.js";
import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, put, del } from "./api.js";
import { ErrorLine, Time, useLoad } from "./ui.js";
import { translate as t, useLocale } from "./i18n.js";
import { useMe } from "./session.js";
export function SharedAlbums({ photos }) {
    useLocale();
    const albums = useLoad(() => get("/shared-albums"), []);
    const [id, setID] = useState(0);
    return h("section", { class: "library-panel" },
        h("h2", null, t("album.shared")),
        h(ErrorLine, { error: albums.error }),
        h("select", { "aria-label": t("album.shared"), value: id, onChange: e => setID(Number(e.currentTarget.value)) },
            h("option", { value: "0" }, t("album.choose")),
            albums.data?.items.map(a => h("option", { value: a.id },
                a.title,
                " \u00B7 #",
                a.owner_id))),
        id > 0 && h(Contributions, { key: id, id: id, photos: photos }));
}
function Contributions({ id, photos }) {
    const me = useMe();
    const path = "/shared-albums/" + id;
    const album = useLoad(() => get(path), [path]);
    const [user, setUser] = useState(""), [photo, setPhoto] = useState(""), [caption, setCaption] = useState("");
    const [busy, setBusy] = useState(false), [error, setError] = useState(null);
    async function change(part, remove = false) {
        if (busy)
            return;
        setBusy(true);
        setError(null);
        try {
            if (remove)
                await del(path + part);
            else if (part.startsWith("/members/"))
                await put(path + part);
            else
                await put(path + part, { caption });
            setUser("");
            setPhoto("");
            setCaption("");
            album.reload();
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    if (album.error)
        return h("div", null,
            h(ErrorLine, { error: album.error }),
            h("button", { type: "button", onClick: album.reload }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C \u0430\u043B\u044C\u0431\u043E\u043C"));
    if (!album.data)
        return h(ErrorLine, { error: album.error });
    const owner = album.data.owner_id === me?.id;
    return h("fieldset", { disabled: busy },
        h(ErrorLine, { error: error || album.error }),
        h("p", null, t("album.notice")),
        h(FamilyPlans, { path: path, plans: album.data.plans || [], reload: album.reload }),
        owner && h("small", null, "\u041D\u043E\u0432\u044B\u0435 \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0438 \u0443\u0432\u0438\u0434\u044F\u0442 \u0441\u0435\u043C\u0435\u0439\u043D\u044B\u0439 \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044C \u0438 \u0441\u043F\u0438\u0441\u043E\u043A \u043F\u043E\u043A\u0443\u043F\u043E\u043A \u044D\u0442\u043E\u0433\u043E \u0430\u043B\u044C\u0431\u043E\u043C\u0430."),
        owner && h("form", { onSubmit: e => { e.preventDefault(); void change("/members/" + user); } },
            h("input", { type: "number", min: "1", required: true, placeholder: t("album.user"), value: user, onInput: e => setUser(e.currentTarget.value) }),
            h("button", null, t("album.invite"))),
        album.data.members.map(uid => h("span", { class: "chip" },
            "#",
            uid,
            " ",
            owner && h("button", { onClick: () => { if (confirm(t("album.confirm")))
                    void change("/members/" + uid, true); } }, t("album.revoke")))),
        h("div", { class: "row" }, photos.map(p => h("button", { key: p.id, "aria-pressed": photo === p.id, onClick: () => { setPhoto(p.id); setCaption(album.data?.items.find(x => x.media_id === p.id)?.caption ?? ""); } },
            h("img", { width: "60", height: "60", src: p.thumb_url, alt: t("album.choosePhoto") })))),
        photo && h("form", { onSubmit: e => { e.preventDefault(); void change("/photos/" + photo); } },
            h("img", { width: "100", src: photos.find(x => x.id === photo)?.thumb_url || album.data.items.find(x => x.media_id === photo)?.url, alt: "" }),
            h("input", { maxLength: 500, placeholder: t("album.caption"), value: caption, onInput: e => setCaption(e.currentTarget.value) }),
            h("button", null, t("album.save"))),
        album.data.items.map(p => h("figure", { key: p.media_id },
            h("img", { src: p.url, style: { maxWidth: "100%" }, alt: p.caption }),
            h("figcaption", null,
                "#",
                p.author_id,
                " \u00B7 ",
                p.caption),
            p.can_edit && h("div", null,
                h("button", { onClick: () => { setPhoto(p.media_id); setCaption(p.caption); } }, t("album.caption")),
                h("button", { onClick: () => void change("/photos/" + p.media_id, true) }, t("album.remove"))))),
        h("details", null,
            h("summary", null, t("album.history")),
            album.data.history.map(a => h("p", { key: a.id },
                "#",
                a.actor_id,
                " \u00B7 ",
                t("album." + a.action),
                " \u00B7 ",
                h(Time, { iso: a.created_at })))));
}
