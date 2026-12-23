import { bearing } from "./travel-tools.js";
const wrap = (v) => ((v + 540) % 360 + 360) % 360 - 180;
const R = 6371000, rad = Math.PI / 180;
function distance(a, b) {
    const h = Math.sin((b[0] - a[0]) * rad / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(wrap(b[1] - a[1]) * rad / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(Math.min(1, h)));
}
export function makeLeg(points, reverse) {
    const p = reverse ? points.slice().reverse() : points;
    if (p.length < 2 || p.some(([x, y]) => !Number.isFinite(x) || Math.abs(x) > 90 || !Number.isFinite(y) || Math.abs(y) > 180))
        return null;
    const d = [0];
    for (let i = 1; i < p.length; i++)
        d.push(d[i - 1] + distance(p[i - 1], p[i]));
    const length = d[d.length - 1];
    if (length < 1)
        return null;
    return { p, d, length };
}
const bearingTo = (a, b) => bearing({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] }).degrees;
export function follow(leg, pos, accuracy) {
    const { p, d, length } = leg;
    let away = Infinity, travelled = 0, nearest = p[0], next = 1;
    const scale = Math.max(0.000001, Math.cos(pos[0] * rad));
    for (let i = 1; i < p.length; i++) {
        const start = p[i - 1], end = p[i], dx = wrap(end[1] - start[1]), dy = end[0] - start[0];
        const x = wrap(pos[1] - start[1]) * scale, y = pos[0] - start[0], u = dx * scale;
        const t = Math.max(0, Math.min(1, (x * u + y * dy) / (u * u + dy * dy || 1)));
        const proj = [start[0] + dy * t, wrap(start[1] + dx * t)];
        const gap = distance(pos, proj);
        if (gap < away) {
            away = gap;
            nearest = proj;
            travelled = d[i - 1] + t * (d[i] - d[i - 1]);
            next = i;
        }
    }
    const remaining = Math.max(0, length - travelled);
    while (next < p.length - 1 && d[next] < travelled + 20)
        next++;
    const off = away > Math.max(40, accuracy * 2);
    const done = !off && remaining <= 20 && distance(pos, p[p.length - 1]) <= Math.max(20, accuracy);
    const direction = bearingTo(pos, off ? nearest : p[next]);
    const turn = next < p.length - 1 ? wrap(bearingTo(p[next], p[next + 1]) - bearingTo(p[next - 1], p[next])) : 0;
    return { away: Math.round(away), remaining: Math.round(remaining), direction, percent: Math.round(100 * travelled / length), off, done, next: Math.round(d[next] - travelled), turn };
}
function interval(e) {
    const start = Date.parse(e.starts_at), end = Date.parse(e.ends_at || "");
    return [start, end > start ? end : start + 3600000];
}
export function suggest(all, prefs) {
    const norm = (s) => s.toLowerCase().replaceAll("ё", "е");
    const words = Array.from(new Set(norm(prefs.words).split(/[\s,]+/).filter(Boolean))).slice(0, 10);
    const busy = all.filter(e => e.my_status === "going");
    return all.flatMap(e => {
        const [start, end] = interval(e);
        if (!Number.isFinite(start) || prefs.kind && e.kind !== prefs.kind)
            return [];
        const local = new Date(start - new Date(start).getTimezoneOffset() * 60000).toISOString().slice(0, 10);
        if (prefs.day && prefs.day !== local)
            return [];
        if (prefs.places && e.capacity != null && e.capacity - (e.going_count || 0) < prefs.places)
            return [];
        const title = norm(e.title), text = norm([e.title, e.place, e.description, e.community?.name].join(" "));
        const hits = words.filter(w => text.includes(w));
        if (words.length && !hits.length)
            return [];
        const overlap = busy.some(b => { const [x, y] = interval(b); return b.id !== e.id && x < end && y > start; });
        if (overlap && prefs.free)
            return [];
        const score = hits.reduce((a, w) => a + (title.includes(w) ? 3 : 1), 0);
        return [{ e, hits, overlap, score, start }];
    }).sort((a, b) => b.score - a.score || Number(a.overlap) - Number(b.overlap) || a.start - b.start);
}
