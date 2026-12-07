import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, post, del } from "./api.js";
import { ErrorLine } from "./ui.js";
export function AndroidRuntime({ id, name }) {
    const [available, setAvailable] = useState(false), [session, setSession] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const [rootAvailable, setRootAvailable] = useState(false), [root, setRoot] = useState(false);
    const current = useRef(null), mounted = useRef(true);
    const endpoint = `/app-directory/${id}/android`;
    useEffect(() => {
        mounted.current = true;
        let active = true;
        get(endpoint).then(x => { if (active) {
            setAvailable(x.available);
            setRootAvailable(!!x.root_available);
            setRoot(false);
        } }, () => { });
        return () => { active = false; mounted.current = false; const sid = current.current; current.current = null; if (sid)
            void del(`${endpoint}/${sid}`).catch(() => { }); };
    }, [id]);
    useEffect(() => {
        if (!session?.id)
            return;
        let active = true, timer;
        const refresh = async () => { try {
            const next = await post(`${endpoint}/${session.id}`, {});
            if (!active)
                return;
            setSession(next);
            if (next.state === "failed") {
                setError(new Error("Android не запустился. Завершите сессию и попробуйте позже."));
                return;
            }
        }
        catch (e) {
            if (active) {
                setError(e);
                setSession(null);
                const sid = current.current;
                current.current = null;
                if (sid)
                    void del(`${endpoint}/${sid}`).catch(() => { });
            }
            return;
        } if (active)
            timer = setTimeout(refresh, 5000); };
        timer = setTimeout(refresh, 3000);
        return () => { active = false; clearTimeout(timer); };
    }, [session?.id]);
    async function start() { if (busy)
        return; setBusy(true); setError(null); try {
        const next = await post(endpoint, { root: rootAvailable && root });
        if (!mounted.current) {
            void del(`${endpoint}/${next.id}`).catch(() => { });
            return;
        }
        current.current = next.id;
        setSession(next);
    }
    catch (e) {
        if (mounted.current)
            setError(e);
    }
    finally {
        if (mounted.current)
            setBusy(false);
    } }
    async function stop() { if (busy)
        return; setBusy(true); try {
        const sid = current.current;
        if (sid)
            await del(`${endpoint}/${sid}`);
        current.current = null;
        setSession(null);
        setError(null);
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    if (!available)
        return null;
    return h("section", { class: "android-runtime", "aria-label": "Android-\u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435" },
        h("div", { class: "android-runtime-heading" },
            h("div", null,
                h("span", { class: "store-eyebrow" }, "ANDROID \u0412 SOCIALNET"),
                h("h3", null, name)),
            h("span", { class: "android-runtime-badge" }, session?.state === "ready" ? "Сессия активна" : session ? "Запуск Android" : "Готов к запуску")),
        h(ErrorLine, { error: error }),
        !session ? h(Fragment, null,
            h("p", null, "\u041F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u043E\u0442\u043A\u0440\u043E\u0435\u0442\u0441\u044F \u0437\u0434\u0435\u0441\u044C. \u0423\u043F\u0440\u0430\u0432\u043B\u044F\u0439\u0442\u0435 \u043A\u0430\u0441\u0430\u043D\u0438\u044F\u043C\u0438 \u0438\u043B\u0438 \u043C\u044B\u0448\u044C\u044E. \u041F\u043E\u0441\u043B\u0435 \u0437\u0430\u0432\u0435\u0440\u0448\u0435\u043D\u0438\u044F \u0441\u0435\u0441\u0441\u0438\u0438 \u0435\u0451 \u0434\u0430\u043D\u043D\u044B\u0435 \u0443\u0434\u0430\u043B\u044F\u044E\u0442\u0441\u044F."),
            rootAvailable && h("label", { class: "android-root-option" },
                h("input", { type: "checkbox", checked: root, disabled: busy, onChange: e => setRoot(e.currentTarget.checked) }),
                " Root \u0432\u043D\u0443\u0442\u0440\u0438 \u043C\u043E\u0435\u0439 Android-\u0441\u0435\u0441\u0441\u0438\u0438"),
            h("button", { class: "store-primary", disabled: busy, onClick: start }, busy ? "Создаём сессию…" : "Запустить Android-приложение")) : h(Fragment, null,
            session.state === "ready" && session.view_url ? h("iframe", { class: "android-runtime-screen", src: session.view_url, title: `${name} — Android`, referrerPolicy: "no-referrer", sandbox: "allow-scripts allow-same-origin", allow: "fullscreen" }) : h("div", { class: "android-runtime-loading", role: "status" }, session.state === "failed" ? "Не удалось запустить приложение" : "Подготавливаем ваше Android-приложение. Первый запуск может занять несколько минут."),
            h("div", { class: "android-runtime-footer" },
                h("span", null, "\u041D\u0435 \u0437\u0430\u043A\u0440\u044B\u0432\u0430\u0439\u0442\u0435 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0443, \u043F\u043E\u043A\u0430 \u0440\u0430\u0431\u043E\u0442\u0430\u0435\u0442\u0435. \u0421\u0435\u0441\u0441\u0438\u044F \u043E\u0433\u0440\u0430\u043D\u0438\u0447\u0435\u043D\u0430 15 \u043C\u0438\u043D\u0443\u0442\u0430\u043C\u0438."),
                h("button", { class: "store-secondary", disabled: busy, onClick: stop }, "\u0417\u0430\u0432\u0435\u0440\u0448\u0438\u0442\u044C \u0441\u0435\u0441\u0441\u0438\u044E"))));
}
