// Текущий пользователь — общий для всех экранов.
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, withSessionDeadline } from "./api.js";
let current = null;
let revision = 0;
const subs = new Set();
export const me = () => current;
export const can = (permission) => current?.permissions?.includes(permission) === true;
export const isStaff = () => !!current?.permissions?.length;
export function setMe(u) {
    ++revision;
    current = u;
    if (u)
        try {
            localStorage.setItem("sn-offline-owner", String(u.id));
        }
        catch { }
    subs.forEach((f) => f());
}
export async function loadMe() { const before = revision; const user = await withSessionDeadline(signal => get("/users/me", signal)); if (before === revision)
    setMe(user); }
export function useMe() {
    const [, force] = useState(0);
    useEffect(() => { const f = () => force((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
    return current;
}
