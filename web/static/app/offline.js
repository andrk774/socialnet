// Маршруты для офлайна: подробный трек и тайлы карты в Cache Storage
// браузера. Сохраняются только по кнопке; при выходе из аккаунта стираются.
import { get } from "./api.js";
import { me } from "./session.js";
// The offline page may open before session restoration. Only show the last
// active account, never aggregate downloads from other remembered profiles.
export function offlineOwner() {
    const id = me()?.id;
    if (id)
        return id;
    try {
        const saved = Number(localStorage.getItem("sn-offline-owner"));
        if (Number.isSafeInteger(saved) && saved > 0)
            return saved;
    }
    catch { }
    return 0;
}
const routePrefix = () => `/offline/routes/${offlineOwner()}/`;
// Older downloads have no account in the path. Only the original route owner
// can adopt such a copy. Other accounts can save their own copy while online.
async function migrateRoute(cache, id) {
    const owner = offlineOwner();
    if (!owner)
        return;
    const legacy = `/offline/routes/${id}.json`;
    const destination = `${routePrefix()}${id}.json`;
    const hit = await cache.match(legacy);
    if (!hit)
        return;
    const entry = await hit.clone().json();
    if (entry.route.owner_id !== owner)
        return;
    if (!await cache.match(destination))
        await cache.put(destination, hit);
    await cache.delete(legacy);
}
const ROUTES = "sn-offline-routes";
const TILES = "sn-offline-tiles";
export const MAX_TILES = 600;
export const offlineSupported = () => typeof caches !== "undefined" && "serviceWorker" in navigator;
const lon2x = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat, z) => {
    const r = (lat * Math.PI) / 180;
    return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};
// tilesFor — тайлы рамки маршрута (с запасом) на масштабах 10…maxZoom;
// если их больше лимита, крупные масштабы отбрасываются.
export function tilesFor(bbox, maxZoom, maxTiles = MAX_TILES) {
    const [s, w, n, e] = bbox;
    const padLat = Math.max((n - s) * 0.15, 0.005), padLon = Math.max((e - w) * 0.15, 0.005);
    for (let top = Math.min(maxZoom, 16); top >= 10; top--) {
        const out = [];
        for (let z = 10; z <= top; z++) {
            const x0 = lon2x(w - padLon, z), x1 = lon2x(e + padLon, z), y0 = lat2y(n + padLat, z), y1 = lat2y(s - padLat, z);
            for (let x = x0; x <= x1; x++)
                for (let y = y0; y <= y1; y++)
                    out.push(`/tiles/${z}/${x}/${y}.png`);
        }
        if (out.length <= maxTiles)
            return out;
    }
    return [];
}
async function fetchTile(url, cache) {
    for (let attempt = 0; attempt < 5; attempt++) {
        const res = await fetch(url);
        if (res.ok) {
            await cache.put(url, res);
            return;
        }
        if (res.status === 429) {
            await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
            continue;
        }
        await res.arrayBuffer().catch(() => null);
        return; // нет тайла (например, карта выключена) — маршрут всё равно сохранится
    }
}
export async function saveOffline(id, maxZoom, onProgress, maxTiles = MAX_TILES) {
    const ownerPath = routePrefix();
    const route = await get(`/routes/${id}`);
    const tiles = tilesFor(route.bbox, maxZoom, maxTiles);
    const tc = await caches.open(TILES);
    let done = 0, next = 0;
    onProgress(0, tiles.length);
    const worker = async () => {
        while (next < tiles.length) {
            const url = tiles[next++];
            if (!(await tc.match(url)))
                await fetchTile(url, tc);
            onProgress(++done, tiles.length);
        }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    const rc = await caches.open(ROUTES);
    // настройки карты — чтобы построить её без сети
    const cfg = await get("/client-config");
    await rc.put("/offline/client-config.json", new Response(JSON.stringify(cfg.map), { headers: { "Content-Type": "application/json" } }));
    const saved = { route, tiles, saved_at: new Date().toISOString() };
    await rc.put(`${ownerPath}${id}.json`, new Response(JSON.stringify(saved), { headers: { "Content-Type": "application/json" } }));
}
export async function savedRoutes() {
    if (typeof caches === "undefined")
        return [];
    const rc = await caches.open(ROUTES);
    for (const req of await rc.keys()) {
        const match = new URL(req.url).pathname.match(/^\/offline\/routes\/([a-zA-Z0-9-]+)\.json$/);
        if (match)
            await migrateRoute(rc, match[1]);
    }
    const out = [];
    for (const req of await rc.keys()) {
        if (!new URL(req.url).pathname.startsWith(routePrefix()))
            continue;
        const res = await rc.match(req);
        if (res)
            out.push((await res.json()));
    }
    return out.sort((a, b) => b.saved_at.localeCompare(a.saved_at));
}
export async function isSaved(id) {
    if (typeof caches === "undefined")
        return false;
    const rc = await caches.open(ROUTES);
    await migrateRoute(rc, id);
    return !!(await rc.match(`${routePrefix()}${id}.json`));
}
// removeOffline удаляет маршрут и тайлы, которые не нужны другим сохранённым.
export async function removeOffline(id) {
    const all = await savedRoutes();
    const keep = new Set(all.filter((s) => s.route.id !== id).flatMap((s) => s.tiles));
    const mine = all.find((s) => s.route.id === id);
    const rc = await caches.open(ROUTES);
    // Public map tiles can be shared by several accounts on this browser.
    for (const req of await rc.keys()) {
        const path = new URL(req.url).pathname;
        if (!path.startsWith("/offline/routes/") || path.startsWith(routePrefix()))
            continue;
        const entry = await rc.match(req);
        if (entry)
            for (const t of (await entry.json()).tiles)
                keep.add(t);
    }
    const tc = await caches.open(TILES);
    for (const t of mine?.tiles ?? [])
        if (!keep.has(t))
            await tc.delete(t);
    await (await caches.open(ROUTES)).delete(`${routePrefix()}${id}.json`);
}
export async function clearOffline() {
    if (typeof caches === "undefined")
        return;
    await caches.delete(ROUTES);
    await caches.delete(TILES);
}
