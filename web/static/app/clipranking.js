const ignored = new Set(["клип", "клипы", "новый", "новая", "видео", "очень", "сегодня", "всем", "просто", "когда", "этот", "один", "этого", "будет", "https", "http"]);
function terms(s) {
    return new Set((s.toLowerCase().replace(/ё/g, "е").replace(/https?:\/\/\S+/g, " ").match(/[\p{L}\p{N}]{4,}/gu) ?? []).filter(w => !ignored.has(w)));
}
export function similarClips(current, items) {
    const wanted = terms(current.description), seen = new Set();
    return items.filter(item => item.key !== current.key).map(item => {
        const have = terms(item.description), shared = [...wanted].filter(word => have.has(word));
        return { ...item, shared, score: shared.length / Math.sqrt(Math.max(1, have.size * wanted.size)) };
    }).filter(item => item.shared.length > 0).sort((a, b) => b.score - a.score)
        .filter(item => { if (seen.has(item.author))
        return false; seen.add(item.author); return true; }).slice(0, 4);
}
