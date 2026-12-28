import { entrySource } from "./entry-source.js";
export const socialOptions = {
    messages: ["lift", "pop", "fade", "off"],
    receipts: ["draw", "glow", "pop", "off"],
    notifications: ["swing", "pop", "glow", "off"],
    friends: ["pop", "lift", "glow", "off"],
    subscriptions: ["glow", "pop", "lift", "off"],
    stories: ["zoom", "slide", "fade", "off"],
    music: ["slide", "spin", "fade", "off"],
    comments: ["lift", "fade", "pop", "off"],
    navigation: ["glow", "slide", "pop", "off"],
    gifts: ["swing", "lift", "pop", "off"],
    search: ["scan", "zoom", "swing", "off"],
    coins: ["spin", "pop", "glow", "off"],
};
export const defaultAnimations = {
    heart: "classic", bookmark: "classic", cursor_trail: false, cursor_style: "glow", page_loader: "ring", download: "ring", carousel: "slide", cart: "fly", revision: 0,
    enabled: true, messages: "lift", receipts: "draw", notifications: "swing", friends: "pop", subscriptions: "glow", stories: "zoom", music: "slide", comments: "lift", navigation: "glow", gifts: "swing", coins: "spin", search: "scan"
};
const pausedAnimations = {
    ...defaultAnimations, enabled: false, heart: "off", bookmark: "off", download: "off", page_loader: "off", carousel: "off", cart: "off",
    messages: "off", receipts: "off", notifications: "off", friends: "off", subscriptions: "off", stories: "off", music: "off", comments: "off", navigation: "off", gifts: "off", coins: "off", search: "off"
};
export function activeAnimations(user) {
    return user?.animations?.enabled === false ? pausedAnimations : user?.animations ?? defaultAnimations;
}
export class ApiError extends Error {
    status;
    code;
    fields;
    retryAfterMs;
    constructor(status, code, message, fields = {}) {
        super(message);
        this.status = status;
        this.code = code;
        this.fields = fields;
    }
}
let token = null;
let authRevision = 0;
let localSignOut = false;
const signOutKey = "sn-session-signed-out";
function explicitlySignedOut() { try {
    return localSignOut || localStorage.getItem(signOutKey) === "1";
}
catch {
    return localSignOut;
} }
function rememberSignOut(value) { localSignOut = value; try {
    if (value)
        localStorage.setItem(signOutKey, "1");
    else
        localStorage.removeItem(signOutKey);
}
catch { /* storage may be unavailable */ } }
const accountKey = "sn-account-changed";
function readAccountVersion() { try {
    return localStorage.getItem(accountKey);
}
catch {
    return null;
} }
let accountVersion = readAccountVersion();
function accountChanged() {
    try {
        localStorage.removeItem("sn-offline-owner");
        localStorage.setItem(accountKey, String(Date.now()) + "-" + Math.random());
        accountVersion = readAccountVersion();
    }
    catch { /* Browser storage can be disabled. */ }
}
function acceptLogin(t) { rememberSignOut(false); accountChanged(); setToken(t); }
// Called only by the completion document emitted after a verified OIDC login.
// It enables normal HttpOnly-cookie restoration; it does not grant a session.
export function completeProviderLogin() { rememberSignOut(false); accountChanged(); }
function syncAccount() {
    if (accountVersion !== readAccountVersion()) {
        setToken(null);
        window.location.replace("/");
    }
}
if (typeof window !== "undefined") {
    window.addEventListener("storage", e => { if (e.key === accountKey)
        syncAccount(); });
    window.addEventListener("pageshow", e => { if (e.persisted)
        syncAccount(); });
}
if (typeof window !== "undefined")
    window.addEventListener("storage", e => { if (e.key === signOutKey && e.newValue === "1")
        setToken(null); });
let refreshing = null;
const listeners = new Set();
export const onAuthChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const signedIn = () => token !== null;
function setToken(t) {
    ++authRevision;
    const was = token !== null;
    token = t;
    if (was !== (t !== null))
        listeners.forEach((fn) => fn(t !== null));
}
async function parse(res) {
    // тело читаем всегда, даже пустое: иначе Chromium считает запрос незавершённым
    // и обрывает его при переходе на другую страницу
    if (res.status === 204) {
        await res.arrayBuffer().catch(() => null);
        return null;
    }
    const type = res.headers.get("Content-Type") ?? "";
    return type.includes("application/json") ? res.json() : res.text();
}
// refresh — один на все параллельные запросы, иначе ротация токена
// сочтёт второй запрос повторным использованием и завершит сеанс.
export async function withSessionDeadline(operation) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
        return await operation(controller.signal);
    }
    finally {
        clearTimeout(timer);
    }
}
export function refresh() {
    const rotate = async (signal) => {
        if (accountVersion !== readAccountVersion()) {
            syncAccount();
            return false;
        }
        if (explicitlySignedOut()) {
            setToken(null);
            return false;
        }
        const revision = authRevision;
        const res = await fetch("/api/v1/auth/refresh", { method: "POST", credentials: "same-origin", signal });
        if (revision !== authRevision || explicitlySignedOut())
            return signedIn() && !explicitlySignedOut();
        if (res.status === 401) {
            setToken(null);
            return false;
        }
        if (!res.ok)
            throw new ApiError(res.status, "refresh_unavailable", "Не удалось восстановить сеанс. Попробуйте ещё раз.");
        const body = (await res.json());
        if (revision !== authRevision || explicitlySignedOut())
            return signedIn() && !explicitlySignedOut();
        if (typeof body.access_token !== "string" || !body.access_token)
            throw new Error("Сервер вернул некорректный сеанс");
        setToken(body.access_token);
        return true;
    };
    // Cookies are shared by tabs. Serialize rotation across tabs where Web Locks
    // are available, so simultaneous startup cannot reuse an old refresh token.
    refreshing ??= withSessionDeadline(async (signal) => {
        if (typeof navigator !== "undefined" && navigator.locks) {
            return await navigator.locks.request("socialnet-refresh", { signal }, () => rotate(signal));
        }
        return await rotate(signal);
    }).finally(() => { refreshing = null; });
    return refreshing;
}
export async function api(method, path, body, retry = true, signal) {
    const accountAtStart = accountVersion;
    // Only a narrow set of successful mutations can enter the local journal.
    // Never forward headers, request/response bodies, or search parameters.
    const done = typeof window !== "undefined" && method !== "GET" &&
        /^(?:\/posts|\/bookmarks\/post|\/users\/me)(?:\/|$)/.test(path)
        ? window.snActivityAction?.(method, path.split("?")[0]) : undefined;
    const headers = {};
    let payload;
    if (body instanceof FormData)
        payload = body;
    else if (body !== undefined) {
        headers["Content-Type"] = "application/json";
        payload = JSON.stringify(body);
    }
    if (token)
        headers["Authorization"] = `Bearer ${token}`;
    const res = await fetch("/api/v1" + path, { method, headers, body: payload, credentials: "same-origin", signal });
    let data;
    try {
        data = await parse(res);
    }
    catch (error) {
        // A proxy can return an empty/malformed error body. Preserve HTTP status
        // and Retry-After; a successful but unreadable upload remains ambiguous.
        if (res.ok)
            throw error;
        data = null;
    }
    // Consume the rejected response before retrying. Leaving its body unread
    // keeps the original request alive even after the retry succeeds.
    if (res.status === 401 && retry && !path.startsWith("/auth/")) {
        if (accountAtStart === accountVersion && await refresh() && accountAtStart === accountVersion && accountAtStart === readAccountVersion())
            return api(method, path, body, false, signal);
    }
    if (!res.ok) {
        const e = data?.error;
        const error = new ApiError(res.status, e?.code ?? "http_" + res.status, e?.message ?? res.statusText, e?.fields ?? {});
        const after = res.headers.get("Retry-After");
        if (after) {
            const seconds = Number(after);
            const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(after) - Date.now();
            if (Number.isFinite(delay))
                error.retryAfterMs = Math.max(0, delay);
        }
        throw error;
    }
    const created = path === "/posts" ? data : null;
    done?.(created?.status ? undefined : created?.id);
    return data;
}
export const get = (path, signal) => api("GET", path, undefined, true, signal);
export const post = (path, body) => api("POST", path, body);
export const del = (path) => api("DELETE", path);
export const patch = (path, body) => api("PATCH", path, body);
export const put = (path, body) => api("PUT", path, body);
export async function login(email, password, remember = true) {
    const r = await api("POST", remember ? "/auth/login" : "/auth/login?session=browser", { email, password });
    if (r.mfa_required)
        return { mfa_token: r.mfa_token };
    acceptLogin(r.access_token);
    return {};
}
export async function verify2FA(mfa_token, code, remember = true) {
    const backup = code.includes("-") || code.length > 8;
    const r = await api("POST", remember ? "/auth/2fa/verify" : "/auth/2fa/verify?session=browser", backup ? { mfa_token, backup_code: code } : { mfa_token, code });
    acceptLogin(r.access_token);
}
export async function register(fields) {
    const r = await api("POST", "/auth/register", { ...fields, source: entrySource() });
    acceptLogin(r.access_token);
}
export const qrLoginStart = () => api("POST", "/auth/qr/start");
export async function qrLoginPoll(id, poll_token) {
    const r = await api("POST", "/auth/qr/poll", { id, poll_token });
    if (!r.access_token)
        return false;
    acceptLogin(r.access_token);
    return true;
}
export async function logout() {
    rememberSignOut(true);
    try {
        localStorage.removeItem("sn-offline-owner");
    }
    catch { }
    let redirect = "";
    try {
        try {
            const result = await api("POST", "/auth/oidc/logout");
            redirect = result.url;
        }
        catch {
            await api("POST", "/auth/logout");
        }
    }
    finally {
        setToken(null);
        // маршруты, сохранённые для офлайна, не остаются на чужом устройстве
        if (typeof caches !== "undefined") {
            for (const name of await caches.keys())
                if ((name.startsWith("sn-offline-music-") || name.startsWith("sn-offline-video-") || name.startsWith("sn-motion-")))
                    await caches.delete(name);
            await caches.delete("sn-offline-routes").catch(() => false);
            await caches.delete("sn-offline-tiles").catch(() => false);
        }
        if (redirect)
            window.location.assign(redirect);
    }
}
export async function upload(path, file, fields = {}, signal) {
    const fd = new FormData();
    if (path === "/media" && !fields.purpose)
        fd.append("purpose", "photo");
    for (const [k, v] of Object.entries(fields))
        fd.append(k, v);
    fd.append("file", file);
    return api("POST", path, fd, true, signal);
}
export const fullName = (u) => [u.first_name, u.last_name].filter(Boolean).join(" ") || u.username;
// fetchBlob — бинарный ответ с авторизацией (голосовые сообщения).
export async function fetchBlob(path, retry = true, progress) {
    const res = await fetch(path, { headers: token ? { Authorization: `Bearer ${token}` } : {}, credentials: "same-origin" });
    if (res.status === 401 && retry && (await refresh()))
        return fetchBlob(path, false, progress);
    if (!res.ok)
        throw new ApiError(res.status, "http_" + res.status, res.statusText);
    if (!progress || !res.body)
        return res.blob();
    // A compressed body is decoded by fetch before the reader sees it.
    const length = res.headers.has("Content-Encoding") ? 0 : Number(res.headers.get("Content-Length"));
    const reader = res.body.getReader();
    const chunks = [];
    let size = 0;
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done)
                break;
            size += value.byteLength;
            chunks.push(new Uint8Array(value));
            progress(length > 0 ? Math.min(99, Math.floor(100 * size / length)) : null);
        }
    }
    finally {
        reader.releaseLock();
    }
    if (length > 0 && !res.headers.has("content-encoding") && size !== length)
        throw new Error("Файл загрузился не полностью.");
    return new Blob(chunks, { type: res.headers.get("Content-Type") || "" });
}
let nextTransfer = 0;
// saveFile — скачать документ: он закрыт токеном, поэтому не простой ссылкой.
export async function saveFile(path, name) {
    const id = ++nextTransfer;
    let last = null;
    function notify(state, percent = null) {
        window.dispatchEvent(new CustomEvent("sn-file-transfer", { detail: { id, name, state, percent } }));
    }
    notify("start");
    try {
        const blob = await fetchBlob(path, true, percent => {
            if (percent !== last) {
                last = percent;
                notify("progress", percent);
            }
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        try {
            document.body.appendChild(a);
            a.click();
        }
        finally {
            setTimeout(() => a.remove(), 0);
            setTimeout(() => URL.revokeObjectURL(url), 60_000);
        }
        notify("sent");
    }
    catch (error) {
        notify("error");
        throw error;
    }
}
export function fileSize(n) {
    if (n < 1024)
        return `${n} Б`;
    if (n < 1024 * 1024)
        return `${Math.round(n / 1024)} КБ`;
    return `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} МБ`;
}
