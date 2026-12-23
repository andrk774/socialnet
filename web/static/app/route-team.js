import { Travel } from "./travel.js";
import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, put, del, post, saveFile, upload } from "./api.js";
import { ErrorLine, useLoad } from "./ui.js";
import { translate as t, useLocale } from "./i18n.js";
import { RouteCard } from "./routes.js";
export function TeamLinks() {
    useLocale();
    const list = useLoad(() => get("/route-teams"), []);
    return h("details", null,
        h("summary", null, t("team.title")),
        h(ErrorLine, { error: list.error }),
        list.data?.items.map(r => h("p", { key: r.id },
            h("a", { href: "/routes/" + r.id + "/team" }, r.title))));
}
export function RouteTeam({ id }) {
    useLocale();
    const path = "/routes/" + encodeURIComponent(id);
    const route = useLoad(() => get(path), [path]);
    const data = useLoad(() => get(path + "/team"), [path]);
    const [user, setUser] = useState(""), [role, setRole] = useState("viewer");
    const [body, setBody] = useState(""), [kind, setKind] = useState("report");
    const [file, setFile] = useState(null);
    const [busy, setBusy] = useState(false), [error, setError] = useState(null);
    async function act(fn) {
        if (busy)
            return;
        setBusy(true);
        setError(null);
        try {
            await fn();
            data.reload();
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    const team = data.data;
    if (!team || data.error)
        return h(ErrorLine, { error: data.error });
    const owner = team.role === "owner";
    return h("section", { class: "card" },
        h("h1", null, t("team.title")),
        route.data && h(RouteCard, { route: route.data }),
        h(ErrorLine, { error: error || route.error }),
        h("button", { onClick: () => void saveFile(team.gpx_url, "route.gpx").catch(setError) }, "GPX"),
        h(Travel, { key: path, path: path, items: team.items, edit: team.role !== "viewer", reload: data.reload }),
        h("fieldset", { disabled: busy },
            owner && h("form", { onSubmit: e => { e.preventDefault(); void act(() => put(path + "/team/members/" + user, { role })); } },
                h("input", { type: "number", min: "1", required: true, placeholder: t("album.user"), value: user, onInput: e => setUser(e.currentTarget.value) }),
                h("select", { value: role, onChange: e => setRole(e.currentTarget.value) },
                    h("option", { value: "viewer" }, t("team.viewer")),
                    h("option", { value: "editor" }, t("team.editor"))),
                h("button", null, t("team.assign"))),
            team.members.map(m => h("p", { key: m.user_id },
                "#",
                m.user_id,
                " \u00B7 ",
                t("team." + m.role),
                " ",
                owner && h("button", { onClick: () => void act(() => del(path + "/team/members/" + m.user_id)) }, t("album.revoke")))),
            team.role !== "viewer" && h("form", { onSubmit: e => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    void act(async () => {
                        const photo = kind === "report" && file ? await upload("/media", file) : null;
                        await post(path + "/team", { kind, body, photo_id: photo?.id ?? null });
                        setBody("");
                        setFile(null);
                        form.reset();
                    });
                } },
                h("select", { value: kind, onChange: e => { setKind(e.currentTarget.value); setFile(null); } },
                    h("option", { value: "report" }, t("team.report")),
                    h("option", { value: "proposal" }, t("team.proposal"))),
                h("textarea", { required: true, maxLength: 10000, value: body, "aria-label": t("team." + kind), onInput: e => setBody(e.currentTarget.value) }),
                kind === "report" && h("input", { type: "file", accept: "image/jpeg,image/png", onChange: e => setFile(e.currentTarget.files?.[0] ?? null) }),
                h("button", null, t("team.submit"))),
            ["proposal", "report"].map(type => h("section", { key: type },
                h("h2", null, t("team." + type)),
                team.items.filter(x => x.kind === type).map(x => h("article", { key: x.id },
                    h("small", null,
                        "#",
                        x.author_id,
                        " \u00B7 ",
                        t("team." + x.state)),
                    h("p", { style: { whiteSpace: "pre-wrap" } }, x.body),
                    x.photo_id && h("img", { style: { maxWidth: "100%" }, src: "/media/" + x.photo_id + "/full?acl=2", alt: "" }),
                    owner && ["approved", "rejected", "draft"].filter(v => v !== x.state).map(state => h("button", { onClick: () => void act(() => put(path + "/team/entries/" + x.id, { state })) }, t("team.to" + state)))))))));
}
