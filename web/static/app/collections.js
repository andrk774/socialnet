import { h } from "../vendor/preact/index.js";
import { useState, useEffect } from "../vendor/preact/hooks.js";
import { get, post, patch, del } from "./api.js";
import { useMe } from "./session.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
import { PostView, Video } from "./posts.js";
export function CollectionsPage({ id }) {
    const me = useMe();
    const mine = useLoad(() => get("/collections"), []);
    const detail = useLoad(() => id ? get(`/collections/${id}`) : Promise.resolve(null), [id]);
    const [title, setTitle] = useState("");
    const [visibility, setVisibility] = useState("private");
    const [kind, setKind] = useState("post");
    const [target, setTarget] = useState("");
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    async function act(fn) { setBusy(true); setError(null); try {
        await fn();
        mine.reload();
        detail.reload();
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    useEffect(() => {
        if (!id)
            return;
        const recheck = () => {
            if (document.visibilityState === "visible") {
                detail.set(null);
                detail.reload();
            }
        };
        window.addEventListener("focus", recheck);
        document.addEventListener("visibilitychange", recheck);
        return () => {
            window.removeEventListener("focus", recheck);
            document.removeEventListener("visibilitychange", recheck);
        };
    }, [id]);
    const c = detail.error ? undefined : detail.data?.collection;
    const owner = c?.owner_id === me?.id;
    return h("section", { style: { overflowWrap: "anywhere", minWidth: 0 } },
        h("h1", null, c?.title ?? "Коллекции"),
        !id && h("p", null,
            h("a", { href: "/profile-preview" }, "\u041F\u0440\u043E\u0432\u0435\u0440\u0438\u0442\u044C \u0432\u0438\u0434\u0438\u043C\u043E\u0441\u0442\u044C \u043A\u043E\u043B\u043B\u0435\u043A\u0446\u0438\u0439")),
        h(ErrorLine, { error: error ?? mine.error ?? detail.error }),
        !id && h("form", { class: "stack", onSubmit: e => { e.preventDefault(); void act(async () => { await post("/collections", { title, visibility }); setTitle(""); }); } },
            h("label", null,
                "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435",
                h("input", { required: true, maxLength: 100, value: title, onInput: e => setTitle(e.currentTarget.value) })),
            h("label", null,
                "\u0414\u043E\u0441\u0442\u0443\u043F",
                h("select", { value: visibility, onChange: e => setVisibility(e.currentTarget.value) },
                    h("option", { value: "private" }, "\u0422\u043E\u043B\u044C\u043A\u043E \u044F"),
                    h("option", { value: "public" }, "\u041F\u043E \u0441\u0441\u044B\u043B\u043A\u0435 \u0434\u043B\u044F \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u0435\u0439 \u0441\u0430\u0439\u0442\u0430"))),
            h("button", { disabled: busy }, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u043A\u043E\u043B\u043B\u0435\u043A\u0446\u0438\u044E")),
        !id && mine.data?.items.map(x => h("p", { key: x.id },
            h("a", { href: `/collections/${x.id}` }, x.title),
            " \u00B7 ",
            x.visibility === "private" ? "Личная" : "Публичная")),
        id && !detail.data && !detail.error && h(Loading, null),
        c && h("div", null,
            h("p", null,
                h("a", { href: "/collections" }, "\u0412\u0441\u0435 \u043A\u043E\u043B\u043B\u0435\u043A\u0446\u0438\u0438")),
            h("p", null, c.visibility === "public" ? "Можно поделиться ссылкой. Закрытые материалы доступны только тем, у кого уже есть к ним доступ." : "Личная коллекция"),
            c.visibility === "public" && h("input", { "aria-label": "\u0421\u0441\u044B\u043B\u043A\u0430 \u043D\u0430 \u043A\u043E\u043B\u043B\u0435\u043A\u0446\u0438\u044E", readOnly: true, value: `${location.origin}/collections/${c.id}`, onFocus: e => e.currentTarget.select() }),
            owner && h("div", { class: "stack" },
                h("button", { disabled: busy, onClick: () => act(() => patch(`/collections/${id}`, { title: c.title, visibility: c.visibility === "public" ? "private" : "public" })) }, c.visibility === "public" ? "Сделать личной" : "Разрешить просмотр по ссылке"),
                h("form", { class: "stack", onSubmit: e => { e.preventDefault(); void act(async () => { let value = target.trim(); if (kind === "post") {
                        const m = value.match(/\/p\/(\d+)/);
                        if (m)
                            value = m[1];
                    } await post(`/collections/${id}/items`, { kind, target: value }); setTarget(""); }); } },
                    h("select", { "aria-label": "\u0422\u0438\u043F \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u0430", value: kind, onChange: e => setKind(e.currentTarget.value) },
                        h("option", { value: "post" }, "\u0417\u0430\u043F\u0438\u0441\u044C"),
                        h("option", { value: "photo" }, "\u0424\u043E\u0442\u043E"),
                        h("option", { value: "video" }, "\u0412\u0438\u0434\u0435\u043E"),
                        h("option", { value: "link" }, "\u0421\u0441\u044B\u043B\u043A\u0430")),
                    h("input", { "aria-label": "\u041C\u0430\u0442\u0435\u0440\u0438\u0430\u043B", required: true, value: target, onInput: e => setTarget(e.currentTarget.value), placeholder: kind === "link" ? "https://…" : kind === "post" ? "Ссылка на запись или ID" : "ID материала" }),
                    h("button", { disabled: busy }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C")),
                h("button", { disabled: busy, onClick: () => { if (confirm("Удалить коллекцию?"))
                        void act(async () => { await del(`/collections/${id}`); location.assign("/collections"); }); } }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u043A\u043E\u043B\u043B\u0435\u043A\u0446\u0438\u044E")),
            detail.data?.items.length === 0 && h("p", null, "\u041D\u0435\u0442 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B\u0445 \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u043E\u0432."),
            detail.data?.items.map(i => h("article", { class: "post", key: i.id },
                i.kind === "post" ? h(PostView, { initial: i.content }) : i.kind === "photo" ? h("a", { href: i.content.url },
                    h("img", { src: i.content.thumb_url, alt: "\u0424\u043E\u0442\u043E \u0438\u0437 \u043A\u043E\u043B\u043B\u0435\u043A\u0446\u0438\u0438" })) : i.kind === "video" ? h(Video, { src: i.content.hls_url ?? "", mp4: i.content.mp4_url, poster: i.content.poster_url ?? "", title: i.content.title }) : h("a", { href: i.content.url, rel: "noopener noreferrer", target: "_blank" }, i.target),
                owner && h("button", { disabled: busy, onClick: () => act(() => del(`/collections/${id}/items/${i.id}`)) }, "\u0423\u0431\u0440\u0430\u0442\u044C")))));
}
