import { post } from "./api.js";
export async function digest(value) {
    const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
}
export async function fileReceipt(file, artist, title) {
    // Match the server's file:auto fingerprint, including Go JSON string escaping.
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
    const bytes = btoa(String.fromCharCode(...hash));
    const data = JSON.stringify([bytes, title, artist]).replace(/[<>&\u2028\u2029]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
    return "file:" + await digest(data);
}
export async function importPlaylist(source, title, check) {
    const key = "package-playlist:" + await digest(JSON.stringify([source, title.trim()]));
    check();
    return (await post("/music/imports/playlists", { import_key: key, title, track_ids: [] })).id;
}
// Only retry operations with a durable identity. A confirmed server error
// needs the user's attention. Do not retry it on connectivity changes.
export async function resume(operation, check, pause, signal) {
    const available = async () => {
        if (navigator.onLine)
            return;
        pause(true);
        try {
            await new Promise((resolve, reject) => {
                const clear = () => { window.removeEventListener("online", ready); signal.removeEventListener("abort", cancel); };
                const ready = () => { clear(); resolve(); };
                const cancel = () => { clear(); reject(new DOMException("Cancelled", "AbortError")); };
                window.addEventListener("online", ready);
                signal.addEventListener("abort", cancel);
                if (signal.aborted)
                    cancel();
                else if (navigator.onLine)
                    ready();
            });
        }
        finally {
            pause(false);
        }
    };
    for (let attempt = 0;; attempt++) {
        await available();
        check();
        signal.throwIfAborted();
        try {
            return await operation();
        }
        catch (e) {
            if (!(e instanceof TypeError) || attempt >= 2 || signal.aborted)
                throw e;
            if (navigator.onLine)
                await new Promise(resolve => setTimeout(resolve, 600 * (attempt + 1)));
        }
    }
}
