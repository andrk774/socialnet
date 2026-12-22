import { ApiError, api } from "./api.js";
import { me } from "./session.js";
export const today = () => new Date().toISOString().slice(0, 10);
export function shift(day, n) { return new Date(Date.parse(day) + 86400000 * n).toISOString().slice(0, 10); }
export function streak(days, day = today()) {
    const dates = new Set(days);
    let d = dates.has(day) ? day : shift(day, -1), count = 0;
    while (dates.has(d)) {
        count++;
        d = shift(d, -1);
    }
    return count;
}
export function due(r, day = today()) { return shift(r.day, [0, 1, 3, 7, 14][r.level]) <= day; }
export function apply(p, change) {
    if (change.kind === "team")
        return { ...p, team: change.value };
    if (change.kind === "lesson") {
        const { day, score, key } = change, prev = p.lessons[key];
        const best = Math.max(prev?.best ?? 0, score);
        // Replaying an offline attempt on the same day never adds extra intervals.
        const level = score < 3 ? 0 : Math.min(4, (prev?.level ?? 0) + (prev?.day === day && prev.level > 0 ? 0 : 1));
        const result = prev && prev.day > day ? { ...prev, best } : { best, day, level };
        const days = Array.from(new Set([...p.days, day])).sort().slice(-366);
        return { ...p, lessons: { ...p.lessons, [key]: result }, days };
    }
    const words = p.words.filter(w => w.toLowerCase() !== change.value.toLowerCase());
    if (change.kind === "word")
        words.unshift(change.value);
    return { ...p, words };
}
// Separate entries let tabs acknowledge only their own batch after a successful CAS.
const path = "/users/me/learn";
const prefix = (owner) => "sn-learn-v1-" + owner + ":";
const empty = () => ({ lessons: {}, days: [], words: [], team: false });
const tasks = new Map();
const messages = new Map();
export const notice = "sn-learn-updated";
function status(owner, message) {
    messages.set(owner, message);
    window.dispatchEvent(new Event(notice));
}
function batch(owner) {
    const start = prefix(owner) + "event-";
    return Object.keys(localStorage).filter(k => k.startsWith(start)).sort().flatMap(key => {
        const raw = localStorage.getItem(key);
        return raw ? [{ key, change: JSON.parse(raw) }] : [];
    });
}
export function readLearn(owner) {
    let profile = empty(), friendDays = 0;
    try {
        const raw = localStorage.getItem(prefix(owner) + "snapshot");
        if (raw) {
            const data = JSON.parse(raw);
            if (data.owner === owner) {
                profile = data.profile;
                friendDays = data.friendDays;
            }
        }
        for (const item of batch(owner))
            profile = apply(profile, item.change);
    }
    catch {
        return { profile, friendDays, message: "Хранилище браузера недоступно" };
    }
    return { profile, friendDays, message: messages.get(owner) ?? "Загрузка…" };
}
function request(method, body) {
    const control = new AbortController();
    const timer = setTimeout(() => control.abort(), 15000);
    return api(method, path, body, true, control.signal).finally(() => clearTimeout(timer));
}
async function sync(owner) {
    if (me()?.id !== owner)
        return;
    status(owner, "Синхронизация…");
    try {
        let remote = await request("GET"), retries = 0;
        while (me()?.id === owner) {
            if (remote.owner !== owner || !remote.profile)
                throw new Error("account");
            const pending = batch(owner);
            if (!pending.length) {
                localStorage.setItem(prefix(owner) + "snapshot", JSON.stringify(remote));
                status(owner, "Сохранено в SocialNet");
                return;
            }
            const profile = pending.reduce((p, i) => apply(p, i.change), remote.profile);
            if (profile.words.length > 300) {
                status(owner, "Словарь заполнен. Удалите лишние слова для синхронизации.");
                return;
            }
            try {
                remote = await request("PUT", { owner, profile, revision: remote.revision });
            }
            catch (e) {
                if (e instanceof ApiError && e.status === 409 && ++retries <= 3) {
                    remote = await request("GET");
                    continue;
                }
                throw e;
            }
            if (me()?.id !== owner || remote.owner !== owner || !remote.profile)
                throw new Error("account");
            localStorage.setItem(prefix(owner) + "snapshot", JSON.stringify(remote));
            for (const item of pending)
                localStorage.removeItem(item.key);
        }
    }
    catch {
        status(owner, "Нет синхронизации · данные на устройстве");
    }
}
export function refreshLearn(owner) {
    if (tasks.has(owner))
        return;
    tasks.set(owner, sync(owner).finally(() => tasks.delete(owner)));
}
export function changeLearn(owner, change) {
    if (me()?.id !== owner)
        return "Аккаунт изменился";
    if (change.kind === "word") {
        if (!change.value.trim() || change.value.length > 80 || /[\x00\r\n]/.test(change.value))
            return "Введите от 1 до 80 символов";
        const words = readLearn(owner).profile.words;
        if (words.some(v => v.toLowerCase() === change.value.toLowerCase()))
            return "Уже в словаре";
        if (words.length >= 300)
            return "Словарь заполнен";
    }
    try {
        localStorage.setItem(prefix(owner) + "event-" + Date.now() + "-" + crypto.randomUUID(), JSON.stringify(change));
    }
    catch {
        return "Не удалось сохранить. Проверьте доступ к хранилищу.";
    }
    window.dispatchEvent(new Event(notice));
    refreshLearn(owner);
    return "";
}
