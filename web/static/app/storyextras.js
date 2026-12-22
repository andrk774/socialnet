import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";
import { ErrorLine } from "./ui.js";
export function StorySoundPicker({ value, change }) {
    const [items, setItems] = useState();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState();
    async function load() {
        if (busy)
            return;
        setBusy(true);
        setError(undefined);
        try {
            const result = await get("/music/catalog");
            setItems(result.items || []);
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    if (!items?.length)
        return h("div", null,
            h("button", { type: "button", class: "ghost", disabled: busy, onClick: load }, busy ? "Загружаем музыку…" : items ? "Обновить список треков" : "Добавить музыку"),
            items && h("small", null, "\u0412 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0435 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0442\u0440\u0435\u043A\u043E\u0432"),
            h(ErrorLine, { error: error }));
    return h("label", null,
        "\u041C\u0443\u0437\u044B\u043A\u0430 \u043A \u0444\u043E\u0442\u043E",
        h("select", { value: value, onChange: e => change(e.currentTarget.value) },
            h("option", { value: "" }, "\u0411\u0435\u0437 \u043C\u0443\u0437\u044B\u043A\u0438"),
            items.map(track => h("option", { key: track.id, value: track.id },
                track.artist,
                " \u2014 ",
                track.title))));
}
export function StoryExtras({ story, mine, pause, saved }) {
    const { music, options, choice, tallies } = story;
    const player = useRef(null);
    const [busy, setBusy] = useState(false);
    const [unavailable, setUnavailable] = useState(false);
    const [error, setError] = useState();
    useEffect(() => {
        const audio = player.current;
        if (!audio)
            return;
        const hide = () => { if (document.hidden)
            audio.pause(); };
        document.addEventListener("visibilitychange", hide);
        return () => { document.removeEventListener("visibilitychange", hide); audio.pause(); };
    }, [music?.url]);
    if (!music && !options?.length)
        return null;
    async function vote(next) {
        if (mine || busy || next === choice)
            return;
        pause();
        setBusy(true);
        setError(undefined);
        try {
            saved(await put(`/stories/${story.id}/vote`, { choice: next }));
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    const total = tallies?.reduce((sum, n) => sum + n, 0) || 0;
    return h("section", { class: "story-extras", onFocusIn: pause, onPointerDown: pause },
        music && h("div", null,
            h("strong", null,
                music.artist,
                " \u2014 ",
                music.title),
            h("audio", { controls: true, ref: player, preload: "none", src: music.url, "aria-label": music.title, onPlay: pause, onError: () => setUnavailable(true) }),
            unavailable && h("small", { role: "alert" }, "\u0422\u0440\u0435\u043A \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D")),
        !!options?.length && h("div", { role: "group", "aria-label": story.caption },
            h("strong", null, story.caption),
            options.map((option, i) => h("button", { key: i, type: "button", "aria-pressed": choice === i + 1, disabled: mine || busy, onClick: () => vote(i + 1) },
                h("span", null, option),
                h("b", null, tallies?.[i] || 0))),
            h("small", { role: "status" },
                "\u0413\u043E\u043B\u043E\u0441\u043E\u0432 \u00B7 ",
                total,
                choice ? " · Выбор можно изменить" : "")),
        h(ErrorLine, { error: error }));
}
