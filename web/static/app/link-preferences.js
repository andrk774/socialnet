const key = "socialnet-link-check-enabled";
export function linkCheckEnabled() { try {
    return localStorage.getItem(key) !== "false";
}
catch {
    return true;
} }
export function setLinkCheckEnabled(enabled) { localStorage.setItem(key, String(enabled)); }
