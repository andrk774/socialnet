import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState, useImperativeHandle } from "../vendor/preact/hooks.js";
import { ApiError, get, put, del } from "./api.js";
import { ChatDialog } from "./chatdialog.js";
import { duration } from "./ui.js";
const path = "/music/listen";
function snapshot(p) {
    const audio = p.audio.current;
    if (!p.queue[p.position] || !audio)
        return null;
    const start = Math.max(0, p.position - 50);
    return { tracks: p.queue.slice(start, start + 200), index: p.position - start,
        position_ms: Math.max(0, Math.round(audio.currentTime * 1000)), playing: !audio.paused && !audio.ended };
}
function save(v, sharing, revision, poll) {
    return put(path, { ids: v.tracks.map(t => t.id), index: v.index,
        position_ms: v.position_ms, playing: v.playing, sharing, revision, poll });
}
function errorText(e) {
    if (e instanceof ApiError) {
        if (e.status === 409)
            return "Синхронизация перешла на другое устройство или была выключена.";
        if (e.status === 403)
            return "Для совместного прослушивания откройте друзьям профиль и статус онлайн.";
        if (e.status === 404)
            return "Трек или сеанс больше недоступен.";
    }
    return "Не удалось синхронизировать музыку. Проверьте соединение.";
}
export function ListenControls(props) {
    const latest = useRef(props);
    latest.current = props;
    const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
    const [data, setData] = useState(null), [message, setMessage] = useState("");
    const [session, setSession] = useState(null);
    const [poll, setPoll] = useState(null), [voting, setVoting] = useState(false);
    const key = "sn-auto-listen-" + props.owner;
    const [auto, setAuto] = useState(() => { try {
        return localStorage.getItem(key) === "1";
    }
    catch {
        return false;
    } });
    const [sound, setSound] = useState(() => { try {
        return localStorage.getItem(key + "-audio") === "1";
    }
    catch {
        return false;
    } });
    const tried = useRef(false);
    const generation = useRef(0), working = useRef(false);
    function end(text = "") {
        generation.current++;
        setPoll(null);
        setSession(null);
        setMessage(text);
        setBusy(false);
    }
    // Never restart sharing automatically after the page goes into the background.
    useEffect(() => {
        const hide = () => { if (document.hidden) {
            end();
            setOpen(false);
            setData(null);
        } };
        document.addEventListener("visibilitychange", hide);
        return () => { generation.current++; document.removeEventListener("visibilitychange", hide); };
    }, []);
    useEffect(() => { if (!props.active)
        setOpen(false); }, [props.active]);
    // Restore only on first opening Music. Never take over a live session,
    // start sharing, or override a track link or a local playback action.
    useEffect(() => {
        if (!props.active || tried.current || document.hidden)
            return;
        tried.current = true;
        if (!auto || !props.autoAllowed)
            return;
        const seq = generation.current;
        void get(path).then(({ state }) => {
            const p = latest.current;
            if (seq !== generation.current || !state || state.playing || state.sharing || document.hidden ||
                !p.active || !p.autoAllowed || (p.audio.current && !p.audio.current.paused))
                return;
            const play = sound && state.resume_audio === true;
            p.restore({ ...state, playing: play });
            setMessage(play ? "Восстановлено недавнее прослушивание." : "Очередь и позиция восстановлены из аккаунта.");
        }).catch(() => { });
    }, [props.active]);
    const current = props.queue[props.position]?.id;
    const host = session?.kind === "guest" ? session.friend.id : props.owner;
    const ballot = session?.kind === "source" && session.ballot?.track === current ? session.ballot : null;
    const pollPath = path + "/" + host + "/votes";
    const [refreshPoll, setRefreshPoll] = useState(0);
    useEffect(() => {
        setPoll(null);
        if (!session || (!ballot && !(open && session.kind === "guest")))
            return;
        let done = false, inflight = false;
        const load = async () => {
            if (inflight || document.hidden)
                return;
            inflight = true;
            try {
                const result = await get(pollPath);
                if (done || latest.current.queue[latest.current.position]?.id !== result.track_id)
                    return;
                setPoll(result);
                const winner = result.options[0];
                if (ballot && winner?.votes && ballot.ids.includes(winner.id))
                    latest.current.promote(winner.id);
            }
            catch {
                if (!done)
                    setPoll(null);
            }
            finally {
                inflight = false;
            }
        };
        void load();
        const timer = setInterval(() => void load(), 3500);
        return () => { done = true; clearInterval(timer); };
    }, [session, current, open, refreshPoll]);
    async function vote(id) {
        if (!poll || voting)
            return;
        setVoting(true);
        setMessage("");
        try {
            await put(pollPath, { round: poll.round, track_id: id });
            setRefreshPoll(n => n + 1);
        }
        catch {
            setMessage("Не удалось принять голос. Проверьте, открыт ли ещё опрос.");
        }
        finally {
            setVoting(false);
        }
    }
    function follow(v, first = false) {
        const p = latest.current, audio = p.audio.current;
        if (first || !audio || p.queue[p.position]?.id !== v.track.id) {
            p.restore({ tracks: [v.track], index: 0, position_ms: v.position_ms, playing: v.playing });
            return;
        }
        const drift = Math.abs(audio.currentTime - v.position_ms / 1000);
        if (audio.readyState > 0 && drift > (v.playing ? 1.25 : 0.2))
            audio.currentTime = v.position_ms / 1000;
        if (!v.playing)
            audio.pause();
        else if (audio.paused && !audio.ended)
            void audio.play().catch(() => end("Нажмите воспроизведение и подключитесь снова."));
    }
    useEffect(() => {
        if (!session)
            return;
        const live = session;
        let lastTime = performance.now(), last = snapshot(latest.current);
        const tick = async () => {
            if (working.current || document.hidden)
                return;
            const seq = generation.current;
            const value = snapshot(latest.current);
            if (live.kind === "source") {
                if (!value) {
                    end();
                    return;
                }
                const elapsed = performance.now() - lastTime;
                const expected = (last?.position_ms ?? 0) + (last?.playing ? elapsed : 0);
                if (last && last.tracks[last.index].id === value.tracks[value.index].id && last.playing === value.playing &&
                    Math.abs(expected - value.position_ms) < 1250 && last.index === value.index && last.tracks.length === value.tracks.length &&
                    last.tracks.every((t, i) => t.id === value.tracks[i].id) &&
                    (elapsed < 6000 || (!live.sharing && !value.playing)))
                    return;
            }
            working.current = true;
            try {
                if (live.kind === "source" && value) {
                    last = value;
                    lastTime = performance.now();
                    if (live.ballot?.track !== value.tracks[value.index].id)
                        live.ballot = undefined;
                    live.revision = (await save(value, live.sharing, live.revision, live.ballot?.ids)).revision;
                }
                else if (live.kind === "guest") {
                    const v = await get(path + "/" + live.friend.id);
                    if (seq !== generation.current)
                        return;
                    const p = latest.current, audio = p.audio.current;
                    if (p.queue[p.position]?.id !== live.expected.track.id || (live.expected.playing && audio?.paused && !audio.ended)) {
                        end("Совместное прослушивание остановлено.");
                        return;
                    }
                    follow(v);
                    live.expected = v;
                }
            }
            catch (e) {
                if (seq !== generation.current)
                    return;
                if (live.kind === "guest" || (e instanceof ApiError && e.status === 409))
                    latest.current.audio.current?.pause();
                end(errorText(e));
            }
            finally {
                working.current = false;
            }
        };
        const timer = window.setInterval(() => void tick(), live.kind === "guest" ? 2500 : 1000);
        return () => window.clearInterval(timer);
    }, [session]);
    const candidates = [...new Map(props.queue.slice(props.position + 1).filter(t => t.id !== current).map(t => [t.id, t])).values()].slice(0, 3);
    async function run(action) {
        if (busy || document.hidden)
            return;
        const seq = ++generation.current;
        setBusy(true);
        setMessage("");
        try {
            // A stop must use the last acknowledged revision, including an in-flight heartbeat.
            while (working.current && seq === generation.current)
                await new Promise(resolve => setTimeout(resolve, 80));
            if (seq !== generation.current)
                return;
            working.current = true;
            if (action === "refresh") {
                const next = await get(path);
                if (seq === generation.current)
                    setData(next);
                return;
            }
            if (action === "clear") {
                await del(path);
                if (seq === generation.current) {
                    setData(old => old && { ...old, state: null });
                    end("Сохранённая очередь удалена.");
                }
                return;
            }
            if (action === "stop") {
                const v = snapshot(latest.current);
                if (session?.kind === "source" && v)
                    await save({ ...v, playing: false }, false, session.revision);
                if (session?.kind === "guest")
                    latest.current.audio.current?.pause();
                if (seq === generation.current) {
                    setData(null);
                    end("Синхронизация выключена.");
                    setOpen(false);
                }
                return;
            }
            if (typeof action === "object") {
                const v = await get(path + "/" + action.id);
                if (seq !== generation.current)
                    return;
                follow(v, true);
                setSession({ kind: "guest", friend: action, expected: v });
            }
            else {
                const saved = action === "resume" ? (await get(path)).state : null;
                const v = action === "resume" ? saved : snapshot(latest.current);
                if (!v || seq !== generation.current) {
                    if (!v)
                        setMessage("Нет доступной очереди.");
                    return;
                }
                const sharing = action === "share" || action === "room";
                const ballot = action === "room" ? { track: current, ids: candidates.map(t => t.id) } : undefined;
                if (ballot && ballot.track !== v.tracks[v.index].id)
                    return;
                // Opening or closing a ballot must not take over another device.
                const revisionBefore = session?.kind === "source" ? session.revision : saved?.revision;
                const { revision } = await save(v, sharing, revisionBefore, ballot?.ids);
                if (seq !== generation.current)
                    return;
                if (saved)
                    latest.current.restore(saved);
                setSession({ kind: "source", revision, sharing, ballot });
            }
            setOpen(false);
            setData(null);
        }
        catch (e) {
            if (seq === generation.current)
                end(errorText(e));
        }
        finally {
            working.current = false;
            if (seq === generation.current)
                setBusy(false);
        }
    }
    const saved = data?.state, track = saved?.tracks[saved.index];
    const label = session?.kind === "guest" ? "Слушаем вместе · " + session.friend.name :
        session?.sharing ? "В эфире для друзей" : session ? "Синхронизация включена" : "Слушать вместе · Мои устройства";
    const roomOptions = candidates.length >= 2 ? h("details", null,
        h("summary", null, session ? "Новое голосование" : "Комната с голосованием"),
        h("p", null, "\u0414\u043E \u0441\u043C\u0435\u043D\u044B \u0442\u0440\u0435\u043A\u0430 \u0434\u0440\u0443\u0437\u044C\u044F \u0443\u0432\u0438\u0434\u044F\u0442 \u044D\u0442\u0438 \u0432\u0430\u0440\u0438\u0430\u043D\u0442\u044B. \u041B\u0438\u0434\u0435\u0440 \u0433\u043E\u043B\u043E\u0441\u043E\u0432\u0430\u043D\u0438\u044F \u0441\u0442\u0430\u043D\u0435\u0442 \u0441\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u043C \u0432 \u043E\u0447\u0435\u0440\u0435\u0434\u0438."),
        h("ol", null, candidates.map(t => h("li", { key: t.id },
            t.artist,
            " \u2014 ",
            t.title))),
        h("button", { class: "ghost", disabled: busy, onClick: () => void run("room") }, session ? "Начать голосование" : "Открыть комнату и голосование")) : props.queue.length > 0 && h("small", null, "\u0414\u043B\u044F \u0433\u043E\u043B\u043E\u0441\u043E\u0432\u0430\u043D\u0438\u044F \u0434\u043E\u0431\u0430\u0432\u044C\u0442\u0435 \u0432 \u043E\u0447\u0435\u0440\u0435\u0434\u044C \u0435\u0449\u0451 \u0434\u0432\u0430 \u0440\u0430\u0437\u043D\u044B\u0445 \u0442\u0440\u0435\u043A\u0430.");
    function openControls() {
        if (busy)
            return;
        setOpen(true);
        if (!session)
            void run("refresh");
    }
    useImperativeHandle(props.openFromMenu ?? null, () => openControls);
    return h(Fragment, null,
        (!props.openFromMenu || session) && h("button", { type: "button", class: "link", "aria-haspopup": "dialog", disabled: busy, onClick: openControls }, label),
        !open && message && h("small", { role: "status" }, message),
        open && h(ChatDialog, { title: "\u041C\u0443\u0437\u044B\u043A\u0430 \u0432\u043C\u0435\u0441\u0442\u0435", close: () => setOpen(false) },
            h("div", { style: { display: "grid", gap: "12px" } },
                session ? h(Fragment, null,
                    h("strong", null, label),
                    h("p", { class: "muted" }, session.kind === "guest" ? "Ведущий выбирает треки. Пауза отключит вас от сеанса." :
                        session.sharing ? "Друзья видят текущий трек и могут слушать одновременно с вами." : "Очередь и позиция сохраняются только для вас."),
                    poll && poll.track_id === current && h("div", { style: "display:grid;gap:6px" },
                        h("strong", null, "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0439 \u0442\u0440\u0435\u043A \u00B7 \u0433\u043E\u043B\u043E\u0441\u043E\u0432\u0430\u043D\u0438\u0435"),
                        poll.options.map(o => h("button", { type: "button", key: o.id, class: "ghost", disabled: session.kind === "source" || voting, "aria-pressed": o.mine, onClick: () => void vote(o.id) },
                            o.mine ? "✓ " : "",
                            o.artist,
                            " \u2014 ",
                            o.title,
                            " \u00B7 ",
                            o.votes)),
                        h("small", null, "\u041F\u0435\u0440\u0432\u044B\u043C \u0438\u0434\u0451\u0442 \u043B\u0438\u0434\u0435\u0440. \u041F\u0440\u0438 \u0440\u0430\u0432\u0435\u043D\u0441\u0442\u0432\u0435 \u0433\u043E\u043B\u043E\u0441\u043E\u0432 \u0443\u0447\u0438\u0442\u044B\u0432\u0430\u0435\u0442\u0441\u044F \u0438\u0441\u0445\u043E\u0434\u043D\u044B\u0439 \u043F\u043E\u0440\u044F\u0434\u043E\u043A.")),
                    session.kind === "source" && session.sharing && (ballot ?
                        h("button", { class: "link", disabled: busy, onClick: () => void run("share") }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u0433\u043E\u043B\u043E\u0441\u043E\u0432\u0430\u043D\u0438\u0435 \u0438 \u043F\u0440\u043E\u0434\u043E\u043B\u0436\u0438\u0442\u044C \u044D\u0444\u0438\u0440") :
                        roomOptions),
                    h("button", { class: "ghost", disabled: busy, onClick: () => void run("stop") }, session.kind === "guest" ? "Выйти из сеанса" : "Отключить синхронизацию")) : h(Fragment, null,
                    h("strong", null, "\u041C\u043E\u0438 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0430"),
                    h("small", null, "\u0421\u043E\u0445\u0440\u0430\u043D\u044F\u0439\u0442\u0435 \u043F\u043E\u0437\u0438\u0446\u0438\u044E \u0438 \u0434\u043E 200 \u0442\u0440\u0435\u043A\u043E\u0432, \u043F\u043E\u043A\u0430 \u0432\u043A\u043B\u0430\u0434\u043A\u0430 \u043E\u0442\u043A\u0440\u044B\u0442\u0430 \u043D\u0430 \u044D\u043A\u0440\u0430\u043D\u0435. \u041D\u0430 \u0434\u0440\u0443\u0433\u043E\u043C \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435 \u043D\u0430\u0436\u043C\u0438\u0442\u0435 \u00AB\u041F\u0440\u043E\u0434\u043E\u043B\u0436\u0438\u0442\u044C \u0437\u0434\u0435\u0441\u044C\u00BB."),
                    saved && track && h(Fragment, null,
                        h("span", null,
                            track.artist,
                            " \u2014 ",
                            track.title,
                            " \u00B7 ",
                            duration(saved.position_ms / 1000)),
                        h("button", { class: "primary", disabled: busy, onClick: () => void run("resume") }, "\u041F\u0440\u043E\u0434\u043E\u043B\u0436\u0438\u0442\u044C \u0437\u0434\u0435\u0441\u044C"),
                        h("button", { class: "link", disabled: busy, onClick: () => { if (confirm("Удалить сохранённую очередь со всех устройств и остановить синхронизацию?"))
                                void run("clear"); } }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u0435")),
                    h("button", { class: "ghost", disabled: busy || !props.queue.length, onClick: () => void run("sync") }, "\u0421\u043E\u0445\u0440\u0430\u043D\u044F\u0442\u044C \u0441 \u044D\u0442\u043E\u0433\u043E \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0430"),
                    h("label", null,
                        h("input", { type: "checkbox", checked: auto, onChange: e => {
                                const enabled = e.currentTarget.checked;
                                try {
                                    localStorage.setItem(key, enabled ? "1" : "0");
                                    setAuto(enabled);
                                    if (!enabled) {
                                        localStorage.removeItem(key + "-audio");
                                        setSound(false);
                                    }
                                }
                                catch {
                                    setMessage("Браузер запретил сохранение настройки.");
                                }
                            } }),
                        " \u0410\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438 \u0432\u043E\u0441\u0441\u0442\u0430\u043D\u0430\u0432\u043B\u0438\u0432\u0430\u0442\u044C \u043E\u0447\u0435\u0440\u0435\u0434\u044C \u0438 \u043F\u043E\u0437\u0438\u0446\u0438\u044E \u0438\u0437 \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430 \u043F\u0440\u0438 \u043E\u0442\u043A\u0440\u044B\u0442\u0438\u0438 \u043C\u0443\u0437\u044B\u043A\u0438 \u0437\u0434\u0435\u0441\u044C"),
                    auto && h("label", null,
                        h("input", { type: "checkbox", checked: sound, onChange: e => {
                                const enabled = e.currentTarget.checked;
                                try {
                                    localStorage.setItem(key + "-audio", enabled ? "1" : "0");
                                    setSound(enabled);
                                }
                                catch {
                                    setMessage("Браузер запретил сохранение настройки.");
                                }
                            } }),
                        " \u041F\u0440\u043E\u0434\u043E\u043B\u0436\u0430\u0442\u044C \u0441\u043E \u0437\u0432\u0443\u043A\u043E\u043C, \u0435\u0441\u043B\u0438 \u043C\u0443\u0437\u044B\u043A\u0430 \u0438\u0433\u0440\u0430\u043B\u0430 \u0432 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 10 \u043C\u0438\u043D\u0443\u0442"),
                    h("small", null, "\u0410\u043A\u0442\u0438\u0432\u043D\u044B\u0435 \u0441\u0435\u0430\u043D\u0441\u044B \u043D\u0435 \u043F\u0435\u0440\u0435\u0445\u0432\u0430\u0442\u044B\u0432\u0430\u044E\u0442\u0441\u044F. \u0411\u0440\u0430\u0443\u0437\u0435\u0440 \u043C\u043E\u0436\u0435\u0442 \u043F\u043E\u043F\u0440\u043E\u0441\u0438\u0442\u044C \u043D\u0430\u0436\u0430\u0442\u044C \u0432\u043E\u0441\u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0434\u0435\u043D\u0438\u0435."),
                    h("strong", null, "\u0421\u043B\u0443\u0448\u0430\u0442\u044C \u0432\u043C\u0435\u0441\u0442\u0435"),
                    h("small", null, "\u0412\u043A\u043B\u044E\u0447\u0438\u0442\u0435 \u0441\u0438\u043D\u0445\u0440\u043E\u043D\u0438\u0437\u0430\u0446\u0438\u044E \u0441 \u0434\u0440\u0443\u0437\u044C\u044F\u043C\u0438, \u0447\u0442\u043E\u0431\u044B \u043E\u043D\u0438 \u0432\u0438\u0434\u0435\u043B\u0438 \u0442\u0435\u043A\u0443\u0449\u0438\u0439 \u0442\u0440\u0435\u043A \u0438 \u043C\u043E\u0433\u043B\u0438 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0438\u0442\u044C\u0441\u044F. \u041E\u0447\u0435\u0440\u0435\u0434\u044C \u043E\u0441\u0442\u0430\u043D\u0435\u0442\u0441\u044F \u043B\u0438\u0447\u043D\u043E\u0439. \u0421\u0435\u0430\u043D\u0441 \u0437\u0430\u0432\u0435\u0440\u0448\u0438\u0442\u0441\u044F \u043F\u0440\u0438 \u0441\u043A\u0440\u044B\u0442\u0438\u0438 \u0432\u043A\u043B\u0430\u0434\u043A\u0438."),
                    h("button", { class: "ghost", disabled: busy || !props.queue.length, onClick: () => void run("share") }, "\u0412\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u0434\u043B\u044F \u0434\u0440\u0443\u0437\u0435\u0439"),
                    roomOptions,
                    !props.queue.length && h("small", { class: "muted" }, "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0432\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0442\u0440\u0435\u043A \u0432 \u043F\u043B\u0435\u0435\u0440\u0435."),
                    data?.friends.map(f => h("button", { key: f.id, class: "ghost", disabled: busy, onClick: () => void run(f) },
                        "\u0421\u043B\u0443\u0448\u0430\u0442\u044C \u0441 \u0434\u0440\u0443\u0433\u043E\u043C \u00B7 ",
                        f.name)),
                    data && !data.friends.length && h("small", { class: "muted" }, "\u0421\u0435\u0439\u0447\u0430\u0441 \u043D\u0438\u043A\u0442\u043E \u0438\u0437 \u0434\u0440\u0443\u0437\u0435\u0439 \u043D\u0435 \u0432\u0435\u0434\u0451\u0442 \u0441\u0435\u0430\u043D\u0441."),
                    h("button", { class: "link", disabled: busy, onClick: () => void run("refresh") }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C")),
                (busy || message) && h("small", { role: "status" }, busy ? "Подключаемся…" : message))));
}
