import { useLayoutEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, get, put } from "./api.js";
import { me } from "./session.js";
// One instance per editor, keyed by user and wall. Serialize writes to keep the
// latest revision and never replace a remote change that we haven't loaded.
export function usePostDraft(path, snapshot, restore) {
    const [status, setStatus] = useState("");
    const [needsLoad, setNeedsLoad] = useState(false);
    const state = useRef({
        owner: me()?.id, mounted: false, paused: false, blocked: false,
        timer: 0, revision: -1, saved: "{}", current: snapshot, queue: Promise.resolve()
    }).current;
    const mine = () => state.owner != null && state.owner === me()?.id;
    const message = (value) => { if (state.mounted)
        setStatus(value); };
    const block = (value) => {
        state.blocked = true;
        if (state.mounted) {
            setNeedsLoad(true);
            setStatus(value);
        }
    };
    async function read(manual = false) {
        const before = state.current;
        try {
            const draft = await get(path);
            if (!state.mounted || !mine())
                return;
            const hasDraft = Object.keys(draft.data).length > 0;
            if ((manual && state.current !== before) || (!manual && state.current !== "{}" && hasDraft)) {
                block("В аккаунте уже есть черновик. Загрузите его, чтобы продолжить.");
                return;
            }
            state.revision = draft.revision;
            state.blocked = false;
            setNeedsLoad(false);
            if (manual || hasDraft) {
                state.saved = state.current = restore(draft.data);
                message(hasDraft ? "Черновик восстановлен из аккаунта." : "Сохранённых черновиков нет.");
            }
        }
        catch {
            block("Не удалось загрузить черновик. Автосохранение приостановлено.");
        }
    }
    async function write(value) {
        if (state.revision < 0 || state.blocked || !mine() || state.saved === value)
            return;
        message("Сохраняем черновик…");
        try {
            const d = await put(path, { revision: state.revision, data: JSON.parse(value) });
            state.revision = d.revision;
            state.saved = value;
            if (state.current === value)
                message(value === "{}" ? "" : "Черновик сохранён в аккаунте");
        }
        catch (err) {
            if (err instanceof ApiError && err.status === 409)
                block("Черновик изменён на другом устройстве. Сохраните свой текст отдельно или загрузите версию из аккаунта.");
            else
                message("Не удалось сохранить черновик. Повторите сохранение через меню «Ещё».");
        }
    }
    function save() {
        clearTimeout(state.timer);
        if (state.paused || state.blocked || !mine())
            return;
        const value = state.current;
        state.queue = state.queue.then(() => state.current === value ? write(value) : undefined);
    }
    function reload() {
        if (state.paused || !mine())
            return;
        if (state.current !== "{}" && !confirm("Заменить содержимое редактора черновиком из аккаунта? Несохранённые изменения будут потеряны."))
            return;
        clearTimeout(state.timer);
        state.queue = state.queue.then(() => read(true));
    }
    useLayoutEffect(() => {
        state.mounted = true;
        state.queue = read();
        const flush = () => { if (document.hidden)
            save(); };
        document.addEventListener("visibilitychange", flush);
        window.addEventListener("online", save);
        return () => {
            state.mounted = false;
            document.removeEventListener("visibilitychange", flush);
            window.removeEventListener("online", save);
            save();
        };
    }, []);
    useLayoutEffect(() => {
        state.current = snapshot;
        if (!state.paused && !state.blocked && (snapshot !== state.saved || state.revision >= 0)) {
            if (snapshot !== state.saved)
                message("Изменения ещё не сохранены");
            state.timer = window.setTimeout(save, 850);
        }
        return () => clearTimeout(state.timer);
    }, [snapshot]);
    return { status, needsLoad, save, reload,
        async pause() {
            state.paused = true;
            clearTimeout(state.timer);
            await state.queue;
            return mine() && state.mounted;
        },
        async clear() {
            state.current = "{}";
            await write("{}");
            if (!state.blocked && state.saved === "{}")
                message("");
        },
        resume() {
            state.paused = false;
            if (state.current !== state.saved)
                save();
        }
    };
}
