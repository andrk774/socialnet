import { confirmTransfer } from "./wallet-guard.js";
import { celebrate } from "./socialmotion.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, get, post } from "./api.js";
import { me as currentUser, useMe } from "./session.js";
import { ErrorLine } from "./ui.js";
// Only supported video IDs are embedded; arbitrary external URLs never become frames.
export function youtubeID(value) {
    try {
        const u = new URL(value);
        if (u.protocol !== "https:" || u.username || u.password || u.port)
            return null;
        const parts = u.pathname.split("/").filter(Boolean);
        let id = null;
        if (u.hostname === "youtu.be" && parts.length === 1)
            id = parts[0];
        if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(u.hostname)) {
            if (u.pathname === "/watch")
                id = u.searchParams.get("v");
            else if (parts.length === 2 && ["live", "embed", "shorts"].includes(parts[0]))
                id = parts[1];
        }
        return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }
    catch {
        return null;
    }
}
export function ExternalLive({ url, title }) {
    const id = youtubeID(url);
    const [loaded, setLoaded] = useState(false);
    useEffect(() => setLoaded(false), [url]);
    return h("div", { class: "live-external-player" },
        id ? h("div", { class: "live-youtube-stage" }, loaded ? h("iframe", { src: `https://www.youtube-nocookie.com/embed/${id}?playsinline=1`, title: `YouTube: ${title}`, allow: "autoplay; encrypted-media; picture-in-picture; fullscreen", allowFullScreen: true, referrerPolicy: "strict-origin-when-cross-origin" }) : h("div", { class: "live-embed-prompt" },
            h("span", { class: "live-source-label" }, "YOUTUBE"),
            h("h2", null, "\u0421\u043C\u043E\u0442\u0440\u0438\u0442\u0435 \u044D\u0444\u0438\u0440 \u0437\u0434\u0435\u0441\u044C"),
            h("p", null, "\u041F\u0440\u0438 \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0435 \u043F\u043B\u0435\u0435\u0440\u0430 \u0431\u0440\u0430\u0443\u0437\u0435\u0440 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0438\u0442\u0441\u044F \u043A YouTube."),
            h("button", { class: "live-primary", onClick: () => setLoaded(true) }, "\u0417\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u043F\u043B\u0435\u0435\u0440 YouTube"))) : h("div", { class: "live-external" },
            h("h2", null, "\u042D\u0444\u0438\u0440 \u043D\u0430 \u0432\u043D\u0435\u0448\u043D\u0435\u0439 \u043F\u043B\u043E\u0449\u0430\u0434\u043A\u0435"),
            h("p", null, "\u0414\u043B\u044F \u044D\u0442\u043E\u0439 \u043F\u043B\u043E\u0449\u0430\u0434\u043A\u0438 \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440 \u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D \u043D\u0430 \u0435\u0451 \u0441\u0430\u0439\u0442\u0435. \u041E\u0431\u0441\u0443\u0436\u0434\u0435\u043D\u0438\u0435 \u2014 \u0437\u0434\u0435\u0441\u044C.")),
        h("div", { class: "live-external-footer" },
            h("a", { href: url, target: "_blank", rel: "noopener noreferrer" },
                "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043D\u0430 ",
                id ? "YouTube" : "сайте трансляции",
                " \u2197"),
            id && h("small", null, "\u0415\u0441\u043B\u0438 \u043F\u043B\u0435\u0435\u0440 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D \u0438\u043B\u0438 \u0430\u0432\u0442\u043E\u0440 \u0437\u0430\u043F\u0440\u0435\u0442\u0438\u043B \u0432\u0441\u0442\u0440\u0430\u0438\u0432\u0430\u043D\u0438\u0435, \u043E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 \u0432\u0438\u0434\u0435\u043E \u043F\u043E \u0441\u0441\u044B\u043B\u043A\u0435.")));
}
export function LiveRecommendations({ id, owner }) {
    const [items, setItems] = useState(null), [error, setError] = useState(null), [attempt, setAttempt] = useState(0);
    useEffect(() => { let stopped = false; setError(null); setItems(null); get("/live").then(r => { if (!stopped)
        setItems((r.items || []).filter(x => x.id !== id && (x.status !== "ended" || x.recording_id || x.external_url)).sort((a, b) => { const score = (x) => (x.status === "live" ? 4 : x.status === "scheduled" ? 2 : 0) + (x.owner_id === owner ? 1 : 0); return score(b) - score(a) || b.id - a.id; }).slice(0, 5)); }, e => { if (!stopped)
        setError(e); }); return () => { stopped = true; }; }, [id, owner, attempt]);
    return h("section", { class: "live-recommendations", "aria-labelledby": "live-recommendations-title" },
        h("h2", { id: "live-recommendations-title" }, "\u0415\u0449\u0451 \u043F\u043E\u0441\u043C\u043E\u0442\u0440\u0435\u0442\u044C"),
        h("p", { class: "live-muted" }, "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u043F\u0440\u044F\u043C\u044B\u0435 \u044D\u0444\u0438\u0440\u044B \u0438 \u0432\u0441\u0442\u0440\u0435\u0447\u0438 \u044D\u0442\u043E\u0433\u043E \u0430\u0432\u0442\u043E\u0440\u0430"),
        error ? h("div", null,
            h(ErrorLine, { error: error }),
            h("button", { class: "live-secondary", onClick: () => setAttempt(n => n + 1) }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0443")) : items === null ? h("p", { role: "status" }, "\u041F\u043E\u0434\u0431\u0438\u0440\u0430\u0435\u043C \u044D\u0444\u0438\u0440\u044B\u2026") : items.length === 0 ? h("p", { class: "live-muted" }, "\u0414\u0440\u0443\u0433\u0438\u0445 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B\u0445 \u044D\u0444\u0438\u0440\u043E\u0432 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442.") : h("ul", null, items.map(x => h("li", { key: x.id },
            h("a", { href: `/live/${x.id}` },
                h("span", { class: `live-recommendation-art ${x.status === "live" ? "is-live" : ""}`, "aria-hidden": "true" }, x.status === "live" ? "LIVE" : "▶"),
                h("span", null,
                    h("strong", null, x.title),
                    h("small", null,
                        x.status === "live" ? "В эфире" : x.status === "scheduled" ? "Запланирован" : "Завершён",
                        x.owner_id === owner ? " · Этот автор" : "")))))));
}
export function LiveSupport({ id, owner }) {
    const me = useMe(), [open, setOpen] = useState(false), [amount, setAmount] = useState("10"), [balance, setBalance] = useState(null), [error, setError] = useState(null), [busy, setBusy] = useState(false), [pending, setPending] = useState(null), [receipt, setReceipt] = useState(null);
    const lock = useRef(false), mounted = useRef(true);
    const storageKey = `live-support:${me?.id}:${owner}:${id}`;
    useEffect(() => { mounted.current = true; try {
        const v = JSON.parse(sessionStorage.getItem(storageKey) || "null");
        if (v && typeof v.key === "string" && Number.isInteger(v.amount) && v.amount > 0 && v.amount <= 1000000) {
            setPending(v);
            setAmount(String(v.amount));
            setOpen(true);
        }
    }
    catch { } return () => { mounted.current = false; }; }, [storageKey]);
    useEffect(() => { if (!open || !me || me.id === owner)
        return; let stopped = false; get("/wallet").then(r => { if (!stopped)
        setBalance(r.balance); }, e => { if (!stopped)
        setError(e); }); return () => { stopped = true; }; }, [open, me?.id, owner]);
    async function send() {
        if (lock.current)
            return;
        const n = Number(amount);
        if (!Number.isSafeInteger(n) || n < 1 || n > 1000000)
            return;
        lock.current = true;
        setBusy(true);
        setError(null);
        try {
            const attempt = pending || { key: crypto.randomUUID(), amount: n };
            if (!await confirmTransfer({ amount: attempt.amount, recipient: `Автор эфира №${id} (ID ${owner})`, kind: "live" }))
                return;
            if (!mounted.current || currentUser()?.id !== me?.id)
                return;
            // Persist before sending; retries after a lost response reuse exactly the same operation.
            sessionStorage.setItem(storageKey, JSON.stringify(attempt));
            setPending(attempt);
            const r = await post("/wallet/transfer", { to_user_id: owner, amount: attempt.amount, memo: `Поддержка эфира #${id}`, idempotency_key: attempt.key });
            celebrate("coins");
            sessionStorage.removeItem(storageKey);
            if (mounted.current) {
                setPending(null);
                setReceipt(r.transaction_id);
                setBalance(r.balance);
            }
        }
        catch (e) {
            if (mounted.current) {
                setError(e instanceof ApiError && e.code === "insufficient_funds" ? new Error("Недостаточно монет. Пополните кошелёк или уменьшите сумму.") : e instanceof ApiError && e.code === "wallet_debt" ? new Error("Переводы недоступны до погашения долга в кошельке.") : e);
                if (e instanceof ApiError && ["insufficient_funds", "wallet_debt", "email_not_verified", "blocked", "not_found", "validation_failed", "rate_limited"].includes(e.code)) {
                    sessionStorage.removeItem(storageKey);
                    setPending(null);
                }
            }
        }
        finally {
            lock.current = false;
            if (mounted.current)
                setBusy(false);
        }
    }
    return h("section", { class: "live-support", "aria-labelledby": "live-support-title" },
        h("div", null,
            h("span", { class: "live-support-heart", "aria-hidden": "true" }, "\u2661"),
            h("h2", { id: "live-support-title" }, "\u041F\u043E\u0434\u0434\u0435\u0440\u0436\u0430\u0442\u044C \u0430\u0432\u0442\u043E\u0440\u0430"),
            h("p", null, "\u0420\u0430\u0437\u043E\u0432\u044B\u0439 \u043F\u0435\u0440\u0435\u0432\u043E\u0434 \u043C\u043E\u043D\u0435\u0442 SocialNet \u0431\u0435\u0437 \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0438. \u0410\u0432\u0442\u043E\u0440 \u0443\u0432\u0438\u0434\u0438\u0442 \u0432\u0430\u0448\u0435 \u0438\u043C\u044F \u0432 \u043A\u043E\u0448\u0435\u043B\u044C\u043A\u0435 \u0438 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u0438. \u0412 \u0447\u0430\u0442\u0435 \u044D\u0444\u0438\u0440\u0430 \u043F\u0435\u0440\u0435\u0432\u043E\u0434 \u043D\u0435 \u043F\u043E\u044F\u0432\u0438\u0442\u0441\u044F.")),
        me?.id === owner ? h("a", { class: "live-secondary", href: "/wallet" }, "\u041C\u043E\u0439 \u043A\u043E\u0448\u0435\u043B\u0451\u043A") : !me?.email_verified ? h("p", null,
            "\u0414\u043B\u044F \u043F\u0435\u0440\u0435\u0432\u043E\u0434\u043E\u0432 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u0435 \u043F\u043E\u0447\u0442\u0443 \u0432 ",
            h("a", { href: "/settings" }, "\u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0430\u0445"),
            ".") : receipt !== null ? h("p", { role: "status" },
            "\u0421\u043F\u0430\u0441\u0438\u0431\u043E \u0437\u0430 \u043F\u043E\u0434\u0434\u0435\u0440\u0436\u043A\u0443! \u041F\u0435\u0440\u0435\u0432\u043E\u0434 \u2116",
            receipt,
            " \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D \u0432 ",
            h("a", { href: "/wallet" }, "\u043A\u043E\u0448\u0435\u043B\u044C\u043A\u0435"),
            ".") : !open ? h("button", { class: "live-secondary", onClick: () => setOpen(true) }, "\u041F\u043E\u0434\u0434\u0435\u0440\u0436\u0430\u0442\u044C \u043C\u043E\u043D\u0435\u0442\u0430\u043C\u0438") : h("form", { onSubmit: e => { e.preventDefault(); void send(); } },
            h("p", null,
                "\u041F\u043E\u043B\u0443\u0447\u0430\u0442\u0435\u043B\u044C: \u0430\u0432\u0442\u043E\u0440 \u044D\u0442\u043E\u0433\u043E \u044D\u0444\u0438\u0440\u0430, ID ",
                owner,
                ". ",
                balance !== null && `Ваш баланс: ${balance} монет.`),
            h("label", null,
                "\u0421\u0443\u043C\u043C\u0430, \u043C\u043E\u043D\u0435\u0442",
                h("input", { type: "number", min: "1", max: "1000000", step: "1", required: true, value: amount, disabled: busy || !!pending, onInput: e => setAmount(e.currentTarget.value) })),
            h(ErrorLine, { error: error }),
            pending && !busy && h("p", { role: "status" }, "\u041F\u043E\u0432\u0442\u043E\u0440\u043D\u0430\u044F \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442 \u0442\u043E\u0442 \u0436\u0435 \u043D\u043E\u043C\u0435\u0440 \u043F\u0435\u0440\u0435\u0432\u043E\u0434\u0430 \u0438 \u043D\u0435 \u0441\u043F\u0438\u0441\u044B\u0432\u0430\u0435\u0442 \u043C\u043E\u043D\u0435\u0442\u044B \u0434\u0432\u0430\u0436\u0434\u044B."),
            !pending && balance !== null && Number(amount) > balance && h("p", null,
                "\u041D\u0435\u0434\u043E\u0441\u0442\u0430\u0442\u043E\u0447\u043D\u043E \u043C\u043E\u043D\u0435\u0442. ",
                h("a", { href: "/wallet" }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043A\u043E\u0448\u0435\u043B\u0451\u043A")),
            h("button", { class: "live-primary", disabled: busy || (!pending && (balance === null || Number(amount) > balance)) }, busy ? "Проверяем перевод…" : pending ? "Проверить / повторить перевод" : `Подтвердить перевод ${amount || "0"} монет`),
            !pending && h("button", { type: "button", class: "live-secondary", disabled: busy, onClick: () => setOpen(false) }, "\u041E\u0442\u043C\u0435\u043D\u0430")));
}
