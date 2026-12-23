// Runs with the bundled collectors on explicit user action. Link-only rows
// supply labels for catalogue lookup, never an audio URL or a player source.
(list, current) => {
  const limit = 200;
  const tracks = new Map(list.items.map(track => [track.key, track]));
  const linkPath = link => {
    try {
      const url = new URL(link.href);
      if (url.origin === location.origin) return url.pathname;
    } catch {}
    return "";
  };
  for (const title of document.querySelectorAll('a[href*="/audio"]')) {
    if (tracks.size > limit) break;
    const id = /^\/audio((-?\d+)_(\d+))\/?$/.exec(linkPath(title));
    if (!id || tracks.has(id[1]) || !title.getClientRects().length) continue;
    let row = title.parentElement;
    for (let level = 0; row && row !== document.body && level < 7; level++, row = row.parentElement) {
      if (row.querySelectorAll('a[href*="/audio"]').length !== 1) break;
      const artists = [...row.querySelectorAll('a[href*="/artist/"]')]
        .filter(a => linkPath(a).startsWith("/artist/") && a.getClientRects().length)
        .map(a => a.innerText.trim()).filter(Boolean);
      if (!artists.length) continue;
      const track = SocialnetVK.track({
        owner_id: id[2], id: id[3], title: title.innerText,
        artist: [...new Set(artists)].join(", ")
      });
      if (track) tracks.set(track.key, track);
      break;
    }
  }
  let items = [...tracks.values()];
  try {
    const playing = SocialnetVK.playingTrack(current, items);
    items = [playing, ...items.filter(item => item.key !== playing.key)];
  } catch { /* An idle player is normal while reading a list. */ }
  return {items: items.slice(0, limit), truncated: items.length > limit};
}
