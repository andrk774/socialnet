import { ApiError, get, post, put } from "./api.js";
import { me } from "./session.js";
export async function uploadVideoResumable(file, title, onProgress, autoCaptions = true) {
    const key = `sn-video-upload:${me()?.id}:${JSON.stringify([file.name, file.size, file.lastModified])}`;
    let id = 0;
    try {
        id = Number(localStorage.getItem(key) || 0);
    }
    catch { }
    let state = null;
    if (id) {
        try {
            state = await get(`/resumable-videos/${id}`);
        }
        catch (e) {
            if (e instanceof ApiError && e.status === 404) {
                id = 0;
            }
            else
                throw e;
        }
    }
    if (!id) {
        const created = await post("/resumable-videos", { name: file.name, title, size: file.size });
        id = created.id;
        try {
            localStorage.setItem(key, String(id));
        }
        catch { }
        state = { parts: [], complete: false, chunk_size: created.chunk_size };
    }
    if (!state)
        throw new Error("Не удалось восстановить загрузку");
    const hashes = new Map(state.parts.map(p => [p.part, p.sha256]));
    if (!state.complete)
        for (let offset = 0, part = 0; offset < file.size; offset += state.chunk_size, part++) {
            const bytes = new Uint8Array(await file.slice(offset, offset + state.chunk_size).arrayBuffer());
            const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))).map(b => b.toString(16).padStart(2, "0")).join("");
            if (hashes.get(part) !== digest) {
                let binary = "";
                for (let i = 0; i < bytes.length; i += 8192)
                    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
                await put(`/resumable-videos/${id}/chunks/${part}`, { data: btoa(binary) });
            }
            onProgress(Math.round(Math.min(offset + bytes.length, file.size) / file.size * 100));
        }
    const result = await post(`/resumable-videos/${id}/complete`, { auto_captions: autoCaptions });
    try {
        localStorage.removeItem(key);
    }
    catch { }
    return result;
}
