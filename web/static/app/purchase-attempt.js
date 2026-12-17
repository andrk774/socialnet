const memory = new Map();
const slot = (user, pack) => `sn-checkout:${user}:${pack}`;
function read(name) {
    if (memory.has(name))
        return memory.get(name);
    try {
        const record = JSON.parse(sessionStorage.getItem(name) || "null");
        if (typeof record?.key === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(record.key))
            return record;
    }
    catch { /* Keep the in-memory attempt when browser storage is disabled. */ }
    return undefined;
}
function write(name, attempt) {
    if (attempt)
        memory.set(name, attempt);
    else
        memory.delete(name);
    try {
        if (attempt)
            sessionStorage.setItem(name, JSON.stringify(attempt));
        else
            sessionStorage.removeItem(name);
    }
    catch { /* storage unavailable */ }
}
export function startPurchase(user, pack) {
    const name = slot(user, pack);
    const attempt = read(name) ?? { key: crypto.randomUUID() };
    write(name, attempt);
    return attempt.key;
}
export function trackPurchase(user, pack, key, order, status) {
    const name = slot(user, pack);
    if (read(name)?.key !== key)
        return;
    if (status === "pending" || status === "created")
        write(name, { key, order });
    else
        write(name);
}
export function finishPurchase(user, pack, order, status) {
    const name = slot(user, pack);
    if (status !== "created" && status !== "pending" && read(name)?.order === order)
        write(name);
}
