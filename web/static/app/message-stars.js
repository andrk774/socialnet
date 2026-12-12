import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { del, get, put } from "./api.js";
import { on } from "./realtime.js";
import { me } from "./session.js";
export function useMessageStars(conversation) {
    const owner = me()?.id;
    const legacyKey = `sn-message-stars-${owner}`;
    function readLegacy() {
        try {
            const value = JSON.parse(localStorage.getItem(legacyKey) || "[]");
            return Array.isArray(value) ? [...new Set(value.filter(x => Number.isSafeInteger(x) && x > 0))] : [];
        }
        catch {
            return [];
        }
    }
    const [ids, setIDs] = useState([]);
    const [legacy, setLegacy] = useState(readLegacy);
    const [ready, setReady] = useState(false);
    const [error, setError] = useState(null);
    const [mutationError, setMutationError] = useState(null);
    const [pending, setPending] = useState([]);
    const [migrating, setMigrating] = useState(false);
    const active = useRef(false), sequence = useRef(0), mutations = useRef(new Set()), importing = useRef(false);
    const context = `${owner}:${conversation}`, current = useRef(context);
    current.current = context;
    const available = () => active.current && current.current === context;
    async function refresh() {
        const request = ++sequence.current;
        try {
            const result = await get(`/conversations/${conversation}/important`);
            if (available() && request === sequence.current) {
                setIDs(result.message_ids);
                setReady(true);
                setError(null);
            }
        }
        catch (err) {
            if (available() && request === sequence.current)
                setError(err);
        }
    }
    useEffect(() => {
        active.current = true;
        setIDs([]);
        setReady(false);
        setError(null);
        setMutationError(null);
        setLegacy(readLegacy());
        setPending([]);
        mutations.current.clear();
        void refresh();
        const off = on("message_star", (event) => { if (event.conversation_id === conversation)
            void refresh(); });
        const updated = on("message_updated", (event) => { if (event.conversation_id === conversation)
            void refresh(); });
        const connected = on("realtime_connected", () => void refresh());
        const focus = () => void refresh();
        const visible = () => { if (document.visibilityState === "visible")
            void refresh(); };
        window.addEventListener("focus", focus);
        document.addEventListener("visibilitychange", visible);
        return () => {
            active.current = false;
            sequence.current++;
            off();
            updated();
            connected();
            window.removeEventListener("focus", focus);
            document.removeEventListener("visibilitychange", visible);
        };
    }, [conversation, owner]);
    async function change(mid, important) {
        if (!available() || !ready || mutations.current.has(mid))
            return false;
        mutations.current.add(mid);
        setPending([...mutations.current]);
        setMutationError(null);
        sequence.current++;
        try {
            const path = `/conversations/${conversation}/messages/${mid}/important`;
            if (important)
                await put(path);
            else
                await del(path);
            if (!available())
                return false;
            // An older list response must not overwrite a completed mutation.
            sequence.current++;
            setIDs(old => important ? [...new Set([...old, mid])] : old.filter(x => x !== mid));
            void refresh();
            return true;
        }
        catch (err) {
            if (available())
                setMutationError(err);
            return false;
        }
        finally {
            if (available()) {
                mutations.current.delete(mid);
                setPending([...mutations.current]);
            }
        }
    }
    async function migrate(messageIDs) {
        if (importing.current || !available() || !ready)
            return;
        importing.current = true;
        setMigrating(true);
        try {
            for (const mid of messageIDs) {
                if (!available() || !await change(mid, true))
                    break;
                // Keep older/unloaded messages on this device until their own import succeeds.
                const remaining = readLegacy().filter(id => id !== mid);
                localStorage.setItem(legacyKey, JSON.stringify(remaining));
                if (available())
                    setLegacy(remaining);
            }
        }
        catch (err) {
            if (available())
                setMutationError(err);
        }
        finally {
            importing.current = false;
            if (available())
                setMigrating(false);
        }
    }
    return { ids, legacy, ready, error: mutationError || error, pending, migrating, change, migrate, refresh };
}
