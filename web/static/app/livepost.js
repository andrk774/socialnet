import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, get, post } from "./api.js";
import { ErrorLine, useLoad } from "./ui.js";
/** Only local stream links can become an embed. The server still checks visibility. */
export function livePostId(text, origin) {
    for (const match of text.matchAll(/(?:^|[\s(\[])(https?:\/\/[^\s<>"']+|\/live\/[^\s<>"']+)/g)) {
        try {
            const url = new URL(match[1].replace(/[).,;!\]]+$/, ""), origin);
            const id = /^\/live\/([1-9]\d*)\/?$/.exec(url.pathname)?.[1];
            if (url.origin === origin && !url.username && !url.password && id && Number.isSafeInteger(Number(id)))
                return Number(id);
        }
        catch { /* Ordinary text is not an attachment. */ }
    }
    return null;
}
export function countdownParts(startsAt, now) {
    const date = Date.parse(startsAt);
    if (!Number.isFinite(date))
        return null;
    const seconds = Math.max(0, Math.ceil((date - now) / 1000));
    return [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60];
}
function BroadcastIcon() {
    return h("svg", { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.7", strokeLinecap: "round", "aria-hidden": "true" },
        h("path", { d: "M8 8a6 6 0 0 0 0 8m8-8a6 6 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14M12 10v4" }));
}
export function LivePostCard({ id, poster }) {
    const root = useRef(null);
    const [preview, setPreview] = useState(null), [error, setError] = useState(null);
    const [now, setNow] = useState(Date.now()), [offset, setOffset] = useState(0), [attempt, setAttempt] = useState(0), [busy, setBusy] = useState(false);
    const [visible, setVisible] = useState(false);
    useEffect(() => {
        if (!window.IntersectionObserver) {
            setVisible(true);
            return;
        }
        const observer = new IntersectionObserver(entries => setVisible(entries.some(e => e.isIntersecting)), { rootMargin: "150px" });
        if (root.current)
            observer.observe(root.current);
        return () => observer.disconnect();
    }, []);
    useEffect(() => {
        if (!visible)
            return;
        let stopped = false, timer, loading = false, request;
        async function refresh() {
            if (stopped || loading || document.hidden)
                return;
            loading = true;
            const started = Date.now();
            request = new AbortController();
            const deadline = setTimeout(() => request?.abort(), 10000);
            try {
                const result = await get(`/live/${id}/preview`, request.signal);
                if (stopped)
                    return;
                const received = Date.now(), server = Date.parse(result.server_time);
                setOffset(Number.isFinite(server) ? server - (started + received) / 2 : 0);
                setNow(received);
                setPreview(result);
                setError(null);
            }
            catch (e) {
                if (!stopped) {
                    setError(e);
                    if (e instanceof ApiError && [401, 403, 404].includes(e.status))
                        setPreview(null);
                }
            }
            finally {
                clearTimeout(deadline);
                loading = false;
                if (!stopped)
                    timer = setTimeout(refresh, 15000);
            }
        }
        function resume() { if (!document.hidden) {
            clearTimeout(timer);
            void refresh();
        } }
        void refresh();
        document.addEventListener("visibilitychange", resume);
        return () => { stopped = true; clearTimeout(timer); request?.abort(); document.removeEventListener("visibilitychange", resume); };
    }, [id, visible, attempt]);
    useEffect(() => {
        if (!visible || preview?.stream.status !== "scheduled")
            return;
        const timer = setInterval(() => { if (!document.hidden)
            setNow(Date.now()); }, 1000);
        return () => clearInterval(timer);
    }, [visible, preview?.stream.status]);
    const stream = preview?.stream, parts = stream ? countdownParts(stream.starts_at, now + offset) : null;
    const waiting = parts?.every(n => n === 0), live = stream?.status === "live", ended = stream?.status === "ended";
    const unavailable = error instanceof ApiError && [401, 403, 404].includes(error.status);
    const date = stream && Number.isFinite(Date.parse(stream.starts_at)) ? new Date(stream.starts_at).toLocaleString("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZoneName: "short" }) : "Время уточняется";
    async function remind() {
        if (busy || preview?.reminded)
            return;
        setBusy(true);
        setError(null);
        try {
            await post(`/live/${id}/action`, { action: "remind" });
            setPreview(p => p && ({ ...p, reminded: true }));
        }
        catch (e) {
            setError(e);
            if (e instanceof ApiError && [401, 403, 404].includes(e.status))
                setPreview(null);
        }
        finally {
            setBusy(false);
        }
    }
    return h("section", { ref: root, class: "live-post-card", "aria-label": "\u0410\u043D\u043E\u043D\u0441 \u0442\u0440\u0430\u043D\u0441\u043B\u044F\u0446\u0438\u0438" },
        h("div", { class: `live-post-cover${live ? " is-live" : ""}` },
            poster && !unavailable && h("img", { class: "live-post-poster", src: poster, alt: "", loading: "lazy" }),
            h("span", { class: "live-post-kicker" },
                h(BroadcastIcon, null),
                live ? "В ПРЯМОМ ЭФИРЕ" : ended ? "ЭФИР ЗАВЕРШЁН" : "SOCIALNET LIVE"),
            h("div", { class: "live-post-center" },
                h("p", { class: "live-post-state", role: "status" }, unavailable ? "Трансляция недоступна" : !stream ? error ? "Не удалось загрузить анонс" : "Загружаем анонс…" : live ? "Присоединяйтесь к трансляции" : ended ? "Спасибо, что были с нами" : waiting ? "Ожидаем начала трансляции" : parts ? "До начала трансляции осталось" : "Скоро в эфире"),
                stream?.status === "scheduled" && parts && !waiting && h("div", { class: "live-post-countdown", role: "timer", "aria-live": "off", "aria-label": `${parts[0]} д. ${parts[1]} ч. ${parts[2]} мин. ${parts[3]} с.` }, parts.map((n, index) => h("div", { key: index },
                    h("strong", null, String(n).padStart(2, "0")),
                    h("span", null, ["дней", "часов", "минут", "секунд"][index])))),
                (live || ended) && h("a", { class: "live-post-play", href: `/live/${id}` },
                    h("span", { "aria-hidden": "true" }, "\u25B6"),
                    live ? "Смотреть эфир" : stream?.recording_id ? "Открыть запись" : "Страница эфира")),
            stream && h("span", { class: "live-post-date" }, date)),
        stream && h("div", { class: "live-post-info" },
            h("div", null,
                h("a", { class: "live-post-title", href: `/live/${id}` }, stream.title),
                h("p", null, ended ? "Трансляция завершена" : live ? "Эфир уже начался" : waiting ? "Ведущий скоро подключится" : "Встречаемся в SocialNet")),
            stream.status === "scheduled" ? h("button", { type: "button", disabled: busy || preview?.reminded, onClick: () => void remind() }, busy ? "Сохраняем…" : preview?.reminded ? "Напоминание включено" : "Напомнить") : h("a", { class: "live-post-open", href: `/live/${id}` }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u2192")),
        error && !unavailable && h("div", { class: "live-post-error" },
            h(ErrorLine, { error: error }),
            h("button", { type: "button", onClick: () => setAttempt(n => n + 1) }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0443")),
        unavailable && h("p", { class: "live-post-unavailable" }, "\u042D\u0444\u0438\u0440 \u0443\u0434\u0430\u043B\u0451\u043D \u0438\u043B\u0438 \u0434\u043E\u0441\u0442\u0443\u043F \u043A \u043D\u0435\u043C\u0443 \u043E\u0433\u0440\u0430\u043D\u0438\u0447\u0435\u043D."));
}
export function LivePostPicker({ choose, close }) {
    const list = useLoad(() => get("/live"), []);
    return h("section", { class: "live-post-picker", "aria-label": "\u041F\u0440\u0438\u043A\u0440\u0435\u043F\u0438\u0442\u044C \u0442\u0440\u0430\u043D\u0441\u043B\u044F\u0446\u0438\u044E" },
        h("header", null,
            h("strong", null, "\u0422\u0440\u0430\u043D\u0441\u043B\u044F\u0446\u0438\u044F \u0432 \u0437\u0430\u043F\u0438\u0441\u0438"),
            h("button", { type: "button", class: "link", onClick: close }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C")),
        h("p", { class: "muted" }, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u044D\u0444\u0438\u0440 \u2014 \u0441\u0441\u044B\u043B\u043A\u0430 \u043F\u0440\u0435\u0432\u0440\u0430\u0442\u0438\u0442\u0441\u044F \u0432 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0443 \u0441 \u043E\u0431\u0440\u0430\u0442\u043D\u044B\u043C \u043E\u0442\u0441\u0447\u0451\u0442\u043E\u043C. \u041C\u043E\u0436\u043D\u043E \u0442\u0430\u043A\u0436\u0435 \u0432\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u0441\u0441\u044B\u043B\u043A\u0443 \u043D\u0430 \u044D\u0444\u0438\u0440 \u0432 \u0442\u0435\u043A\u0441\u0442 \u0437\u0430\u043F\u0438\u0441\u0438."),
        h(ErrorLine, { error: list.error }),
        list.error && h("button", { type: "button", onClick: list.reload }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C"),
        !list.data && !list.error && h("p", { role: "status" }, "\u0417\u0430\u0433\u0440\u0443\u0436\u0430\u0435\u043C \u044D\u0444\u0438\u0440\u044B\u2026"),
        list.data && h("div", { class: "live-post-options" }, list.data.items.filter(s => s.status !== "ended").map(s => h("button", { type: "button", key: s.id, onClick: () => choose(s.id) },
            h(BroadcastIcon, null),
            h("span", null, s.title),
            h("small", null, s.status === "live" ? "В эфире" : "Скоро")))),
        list.data && !list.data.items.some(s => s.status !== "ended") && h("p", null, "\u041F\u043E\u043A\u0430 \u043D\u0435\u0442 \u043F\u0440\u0435\u0434\u0441\u0442\u043E\u044F\u0449\u0438\u0445 \u0442\u0440\u0430\u043D\u0441\u043B\u044F\u0446\u0438\u0439."),
        h("a", { href: "/live", target: "_blank", rel: "noopener" }, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u044D\u0444\u0438\u0440 \u2197"));
}
