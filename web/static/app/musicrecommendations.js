export function dailyScore(id, seed) {
    let n = 2166136261;
    for (const c of seed + id)
        n = Math.imul(n ^ c.charCodeAt(0), 16777619);
    return n >>> 0;
}
export function recommend(catalog, mine, recent, seed) {
    const affinity = new Map();
    for (const [items, weight] of [[mine, 1], [recent, 3]])
        for (const t of items) {
            const artist = t.artist.trim().toLowerCase();
            if (artist)
                affinity.set(artist, (affinity.get(artist) || 0) + weight);
        }
    const heard = new Set(recent.map(t => t.id));
    const unique = [...new Map(catalog.map(t => [t.id, t])).values()];
    const ranked = unique.sort((a, b) => ((affinity.get(b.artist.trim().toLowerCase()) || 0) - (heard.has(b.id) ? 2 : 0)) - ((affinity.get(a.artist.trim().toLowerCase()) || 0) - (heard.has(a.id) ? 2 : 0)) || dailyScore(a.id, seed) - dailyScore(b.id, seed));
    return { forYou: ranked.slice(0, 30), discover: ranked.filter(t => !t.in_my_music && !heard.has(t.id)).slice(0, 30), daily: [...ranked.slice(0, 80)].sort((a, b) => dailyScore(a.id, seed) - dailyScore(b.id, seed)).slice(0, 30) };
}
