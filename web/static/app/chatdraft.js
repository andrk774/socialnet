import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, get, put, signedIn } from "./api.js";
import { on } from "./realtime.js";
import { me } from "./session.js";
// The editor is keyed by account and conversation. Only ordinary text goes
// into this queue. Reply metadata, edits, files and recordings stay local.
export function useChatDraft(id) {
    const uid = me()?.id;
    const path = `/conversations/${id}/draft`;
    const [text, display] = useState(""), [saved, setSaved] = useState();
    const [failed, setFailed] = useState(false), [busy, setBusy] = useState(false);
    const [conflict, setConflict] = useState();
    const base = useRef(), local = useRef(""), blocked = useRef();
    const timer = useRef(), active = useRef(false), queue = useRef(Promise.resolve());
    const sameAccount = () => uid !== undefined && me()?.id === uid && signedIn();
    function show(value) { local.current = value; if (active.current)
        display(value); }
    function accept(d) {
        base.current = d;
        blocked.current = undefined;
        if (active.current) {
            setSaved(d);
            setConflict(undefined);
            setFailed(false);
        }
    }
    async function read() {
        if (!active.current || !sameAccount())
            return;
        const d = await get(path);
        if (!active.current || !sameAccount() || d.user_id !== uid)
            return;
        const old = base.current;
        const dirty = local.current !== (old?.body ?? "");
        if (!d.enabled || d.encrypted) {
            // Opt-out on another device stops future uploads immediately.
            if (old?.enabled && !dirty)
                show("");
            accept(d);
        }
        else if (!dirty || local.current === d.body) {
            show(d.body);
            accept(d);
        }
        else if ((!old && d.body !== "") || (old && d.revision !== old.revision)) {
            blocked.current = d;
            setConflict(d);
            setFailed(false);
        }
        else {
            accept(d);
            debounce();
        }
    }
    function enqueue(task) {
        queue.current = queue.current.then(task).catch(() => { if (active.current)
            setFailed(true); });
    }
    function reload() { enqueue(read); }
    function flush(enable) {
        clearTimeout(timer.current);
        enqueue(async () => {
            const d = base.current;
            if (!sameAccount() || !d || blocked.current || d.encrypted)
                return;
            const enabled = enable ?? d.enabled;
            const body = enabled ? local.current : "";
            if (enabled === d.enabled && d.body === body)
                return;
            if (active.current)
                setBusy(true);
            try {
                const next = await put(path, { user_id: uid, revision: d.revision, enabled, body });
                if (next.user_id !== uid || !sameAccount())
                    return;
                accept(next);
                if (enabled && body !== local.current)
                    debounce();
            }
            catch (e) {
                if (e instanceof ApiError && e.status === 409)
                    await read();
                else
                    throw e;
            }
            finally {
                if (active.current)
                    setBusy(false);
            }
        });
    }
    function debounce() {
        clearTimeout(timer.current);
        if (!active.current)
            flush();
        else
            timer.current = window.setTimeout(() => flush(), 500);
    }
    function setText(value) {
        show(typeof value === "string" ? value : value(local.current));
        if (base.current?.enabled && !blocked.current)
            debounce();
    }
    function clearSent(body) {
        // Never clear text received from another device while delivery was pending.
        if (local.current === body) {
            show("");
            flush();
        }
    }
    useEffect(() => {
        active.current = true;
        reload();
        const changed = (e) => {
            if (e.conversation_id === id && (!e.revision || e.revision > (base.current?.revision ?? 0)))
                reload();
        };
        const cleanups = [on("chat_draft", changed), on("chat_channel", changed), on("realtime_connected", reload),
            on("message", (m) => { if (m.encrypted || m.kind === "service")
                changed(m); })];
        const visibility = () => document.hidden ? flush() : reload();
        document.addEventListener("visibilitychange", visibility);
        window.addEventListener("online", reload);
        return () => {
            active.current = false;
            cleanups.forEach(fn => fn());
            document.removeEventListener("visibilitychange", visibility);
            window.removeEventListener("online", reload);
            flush();
        };
    }, [id, uid]);
    function toggle() {
        if (!saved || busy || blocked.current)
            return;
        const description = saved.enabled
            ? "Выключить синхронизацию и удалить облачный черновик? Текст останется в поле ввода на этом устройстве."
            : "Синхронизировать текст черновика этого чата между устройствами? Сервер получит текст и сохранит его в зашифрованном виде. Вложения останутся на устройстве.";
        if (confirm(description))
            flush(!saved.enabled);
    }
    const label = saved?.enabled ? (busy || saved.body !== text ? "Сохраняем черновик…" : text ? "Черновик сохранён" : "Синхронизация включена") : "Облачный черновик";
    const compact = saved?.enabled ? (busy || saved.body !== text ? "Сохраняем…" : text ? "Сохранено" : "Синхронизация") : "Черновик";
    const controls = h("div", { class: "chat-sync" }, failed ? h("button", { type: "button", onClick: reload }, "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0441\u0438\u043D\u0445\u0440\u043E\u043D\u0438\u0437\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u00B7 \u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C") :
        conflict ? h("div", { class: "chat-sync-conflict", role: "alert" },
            h("strong", null, "\u041D\u0430 \u0434\u0440\u0443\u0433\u043E\u043C \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435 \u0435\u0441\u0442\u044C \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F"),
            h("p", null, conflict.body || "Облачный черновик удалён"),
            h("button", { type: "button", onClick: () => { accept(conflict); show(conflict.body); } }, "\u041F\u0440\u0438\u043D\u044F\u0442\u044C \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F"),
            h("button", { type: "button", onClick: () => { accept(conflict); flush(); } }, "\u041E\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u043C\u043E\u0439 \u0442\u0435\u043A\u0441\u0442")) : saved?.encrypted ? h("small", null, "\u0421\u0438\u043D\u0445\u0440\u043E\u043D\u0438\u0437\u0430\u0446\u0438\u044F \u0432\u044B\u043A\u043B\u044E\u0447\u0435\u043D\u0430. \u0412\u0435\u0431-\u0432\u0435\u0440\u0441\u0438\u044F \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u044F\u0435\u0442 \u0442\u0435\u043A\u0441\u0442 \u0431\u0435\u0437 \u0441\u043A\u0432\u043E\u0437\u043D\u043E\u0433\u043E \u0448\u0438\u0444\u0440\u043E\u0432\u0430\u043D\u0438\u044F.") :
            saved && h("button", { type: "button", disabled: busy, onClick: toggle, "aria-pressed": saved.enabled, "aria-label": label, title: label },
                h("span", { class: "sync-full" }, label),
                h("span", { class: "sync-short", "aria-hidden": "true" }, compact)));
    return { text, setText, clearSent, controls, saved, reload };
}
