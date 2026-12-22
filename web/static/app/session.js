import { activeAnimations } from "./api.js";
// Текущий пользователь — общий для всех экранов.
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, withSessionDeadline } from "./api.js";
let current = null;
// Tab-only UI state. Never transfer a list selection or reading position between accounts.
export const sectionState = { feed: "recommendations", folder: "", chatOffsets: new Map() };
let revision = 0;
const subs = new Set();
export const me = () => current;
export const can = (permission) => current?.permissions?.includes(permission) === true;
export const isStaff = () => !!current?.permissions?.length;
// Before session recovery we know only the last local owner's loader.
export function startupLoader() {
    try {
        const owner = localStorage.getItem("sn-offline-owner");
        const style = owner && localStorage.getItem("sn-page-loader-" + owner);
        if (style === "wave" || style === "bar" || style === "dots" || style === "off")
            return style;
    }
    catch { }
    return "ring";
}
function rememberLoader(user) {
    if (!user.animations?.page_loader)
        return;
    try {
        localStorage.setItem("sn-page-loader-" + user.id, activeAnimations(user).page_loader);
    }
    catch { }
}
export function applyAnimations(id, animations) {
    if (!current || current.id !== id || !animations || animations.revision <= (current.animations?.revision ?? -1))
        return;
    current = { ...current, animations };
    rememberLoader(current);
    subs.forEach(f => f());
}
export function setMe(u) {
    // Some profile updates return only the basic Self fields.
    if (u && current && current.id === u.id && current.animations && current.animations.revision > (u.animations?.revision ?? -1)) {
        u = { ...u, animations: current.animations };
    }
    if (u?.id !== current?.id) {
        sectionState.feed = "recommendations";
        sectionState.folder = "";
        sectionState.chatOffsets.clear();
    }
    ++revision;
    current = u;
    if (u)
        rememberLoader(u);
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
