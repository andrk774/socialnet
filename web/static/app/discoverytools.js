// Preserve the order within a source. Promote only a nearby alternative, and never
// introduce content outside the viewer's existing, access-checked result page.
export function spreadSources(items, key, lookahead = 6) {
    const queue = items.slice(), out = [];
    let last = "";
    while (queue.length) {
        const i = queue.findIndex((item, n) => n < lookahead && (!last || key(item) !== last));
        const item = queue.splice(i < 0 ? 0 : i, 1)[0];
        last = key(item);
        out.push(item);
    }
    return out;
}
// Text is a short extract from a timed caption, never an invented title.
export function autoChapters(cues, length) {
    if (!Number.isFinite(length) || length < 45)
        return [];
    const seen = new Set();
    const spans = cues.filter(c => Number.isFinite(c.from) && c.from >= 0 && c.from < length - 5 && c.to > c.from)
        .map(c => ({ ...c, text: c.text.replace(/\s+/g, " ").trim() }))
        .filter(c => {
        const key = c.text.toLowerCase();
        if (!/\p{L}{2,}.*\s+.*\p{L}{2,}/u.test(key) || seen.has(key) || /^[\[(♪♫]/u.test(key))
            return false;
        seen.add(key);
        return true;
    }).sort((a, b) => a.from - b.from);
    if (spans.length < 2)
        return [];
    const size = Math.max(35, Math.ceil(length / 9));
    const result = [];
    for (let i = 0; i < spans.length; i++) {
        const c = spans[i], prev = result.at(-1);
        if (prev) {
            const delta = c.from - prev[0];
            const pause = c.from - spans[i - 1].to;
            if (delta < size * .6 || (delta < size && pause < 2.5))
                continue;
        }
        const label = Array.from(c.text);
        result.push([Math.floor(c.from), label.length > 62 ? label.slice(0, 59).join("").replace(/\s+\S*$/, "") + "…" : c.text]);
        if (result.length === 10)
            break;
    }
    return result.length >= 2 ? result : [];
}
