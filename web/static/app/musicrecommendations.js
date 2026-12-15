export function dailyScore(id, seed) {
    let n = 2166136261;
    for (const c of seed + id)
        n = Math.imul(n ^ c.charCodeAt(0), 16777619);
    return n >>> 0;
}
function listenerProfile(mine, recent, preferences) {
    const hidden = new Set(preferences.hidden), saved = new Set(mine.map(t => t.id));
    const follows = new Set(preferences.subscriptions.map(a => a.toLowerCase().trim()).filter(Boolean));
    const artists = new Map(), genres = new Map();
    for (const [tracks, weight] of [[mine, 1], [recent, 3]]) {
        for (const t of new Map(tracks.map(t => [t.id, t])).values()) {
            if (hidden.has(t.id))
                continue;
            const k = artistKey(t), g = preferences.genres[t.id];
            if (k)
                artists.set(k, (artists.get(k) ?? 0) + weight);
            if (g)
                genres.set(g, (genres.get(g) ?? 0) + weight);
        }
    }
    const heard = new Set(recent.map(t => t.id));
    const known = (t) => t.in_my_music || saved.has(t.id) || heard.has(t.id);
    function affinity(t) {
        const k = artistKey(t), g = preferences.genres[t.id];
        return Math.min(8, artists.get(k) ?? 0) + Math.min(3, genres.get(g) ?? 0) + (follows.has(k) ? 6 : 0);
    }
    return { hidden, heard, known, affinity };
}
export function recommend(catalog, mine, recent, seed, preferences = { genres: {}, hidden: [], subscriptions: [] }) {
    const { hidden, heard, known, affinity } = listenerProfile(mine, recent, preferences);
    const unique = [...new Map(catalog.filter(t => !hidden.has(t.id)).map(t => [t.id, t])).values()];
    const ranked = unique.map(t => ({ t, score: affinity(t) - (heard.has(t.id) ? 2 : 0), tie: dailyScore(t.id, seed) }))
        .sort((a, b) => b.score - a.score || a.tie - b.tie).map(x => x.t);
    // A pure shuffle loses all personalization for catalogs smaller than 80.
    const daily = ranked.slice(0, 80).map(t => ({ t, score: affinity(t) - (heard.has(t.id) ? 3 : 0) + dailyScore(t.id, "daily:" + seed) / 4294967296 * 6 }))
        .sort((a, b) => b.score - a.score).map(x => x.t);
    return { forYou: ranked.slice(0, 30), discover: ranked.filter(t => !known(t)).slice(0, 30), daily: daily.slice(0, 30) };
}
function artistKey(t) { return t.artist.trim().toLowerCase(); }
export function compatibility(a, b) {
    const artists = (tracks) => new Set(tracks.map(artistKey).filter(Boolean));
    const left = artists(a), right = artists(b);
    if (!left.size || !right.size)
        return null;
    const common = [...left].filter(k => right.has(k));
    return { percent: Math.round(100 * common.length / new Set([...left, ...right]).size), common };
}
// Only match explicit metadata. No guesses from duration or upload order.
export const moods = [
    { title: "Для отдыха", pattern: /chill|acoustic|акустик|relax|lounge|джаз|jazz|lo[ -]?fi|спокой|тиши[нт]|колыбель/iu },
    { title: "Для тренировки", pattern: /workout|energy|метал|рок|rock|metal|hardstyle|спорт|драйв|drum.?&.?bass/iu },
    { title: "Для танцев", pattern: /dance|remix|ремикс|танц|дискотек|house|disco|клубн|электроника/iu },
    { title: "Для концентрации", pattern: /instrumental|инструментал|классик|piano|пианино|сонат|ambient|эмбиент|фортепиано|study/iu }
];
// Refresh the ranking when the queue runs low. Penalize recently played
// tracks and rotate artists, even for a library dominated by a single album.
export function waveBatch(wave, mine, recent, previous, round) {
    const { hidden, heard, known, affinity } = listenerProfile(mine, [...recent, ...(wave.history ?? [])], wave);
    const pool = [...new Map(wave.catalog.filter(t => !hidden.has(t.id)).map(t => [t.id, t])).values()];
    const excluded = new Set(previous.slice(-Math.max(1, Math.min(40, Math.floor(pool.length / 2)))).map(t => t.id));
    const ranked = pool.filter(t => !excluded.has(t.id)).map(t => {
        const score = affinity(t) - (heard.has(t.id) ? 3 : 0) +
            (wave.mode === "discover" && !known(t) ? 20 : wave.mode === "familiar" && known(t) ? 20 : 0) +
            dailyScore(t.id, wave.seed + ":" + round) / 4294967296 * 6;
        return { t, score };
    }).sort((a, b) => b.score - a.score);
    const batch = [];
    let last = previous.length ? artistKey(previous[previous.length - 1]) : "";
    while (batch.length < 16 && ranked.length) {
        const index = ranked.findIndex(({ t }) => artistKey(t) !== last);
        const next = ranked.splice(Math.max(0, index), 1)[0].t;
        batch.push(next);
        last = artistKey(next);
    }
    return batch;
}
// Query expansion remains local. Providers never receive the listener's catalog.
export function byDescription(tracks, genres, description) {
    const normal = (value) => value.toLocaleLowerCase("ru").replace(/ё/g, "е");
    const query = normal(description.slice(0, 800));
    const ignore = new Set(["для", "под", "или", "как", "музыку", "музыка", "что", "что-то", "трек", "песни", "песня", "the", "for", "and"]);
    const keywords = [...new Set(query.match(/[\p{L}\p{N}]{3,}/gu) ?? [])].filter(w => !ignore.has(w)).slice(0, 24);
    const contexts = [/отдых|сна|уснуть|расслаб|вечер|спокой|sleep|relax/u, /трениров|пробеж|бег|спорт|энерги|размин|gym|workout/u, /танц|вечерин|дискотек|party|dance/u, /концентр|фокус|учеб|работ|чтени|focus|study/u];
    const selected = moods.filter((_, i) => contexts[i]?.test(query));
    return tracks.map(track => {
        const value = normal([track.artist, track.title, genres[track.id] ?? ""].join(" "));
        const score = keywords.reduce((total, w) => total + (value.includes(w) ? 3 : 0), 0) + (selected.some(m => m.pattern.test(value)) ? 1 : 0);
        return { track, score };
    }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 30).map(x => x.track);
}
