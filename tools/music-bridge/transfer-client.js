/* Extension queue protocol client; media source URLs stay in the extension. */
function bridge(op, key, signal, onProgress) {
    return new Promise((resolve, reject) => {
        const id = crypto.randomUUID();
        const chunks = [];
        let size = 0, index = 0, settled = false;
        const finish = (error, value) => { if(settled)return; settled=true; clearTimeout(timer); window.removeEventListener("message", receive); signal?.removeEventListener("abort", cancel); if (error) {
            window.postMessage({ channel: "socialnet-vk:request", id, op: "cancel" }, location.origin);
            reject(error);
        }
        else
            resolve(value); };
        const cancel = () => finish(new Error("Импорт остановлен"));
        const receive = (e) => {
            const m = e.data;
            if (e.source !== window || e.origin !== location.origin || m?.channel !== "socialnet-vk:response" || m.id !== id)
                return;
            try {
                if (m.type === "error")
                    finish(new Error(typeof m.error === "string" ? m.error : "Ошибка расширения"));
                else if ((op === "catalogue" || op === "clearSources") && m.type === "catalogue")
                    finish(undefined, m.items);
                else if (op === "audio" && m.type === "progress") { onProgress?.(Number(m.bytes)||0, m); }
                else if (op !== "catalogue" && m.type === "chunk") {
                    if (m.index !== index++ || typeof m.data !== "string" || m.data.length > 90000)
                        throw Error("Повреждённый ответ расширения");
                    const decoded = atob(m.data);
                    size += decoded.length;
                    if (size > (op === "cover" ? 5 : 50) * 1024 * 1024)
                        throw Error("Максимум 50 МБ на трек");
                    chunks.push(Uint8Array.from(decoded, c => c.charCodeAt(0)));
                    onProgress?.(size);
                }
                else if (op !== "catalogue" && m.type === "done") {
                    if (size !== m.bytes || !size || !(op === "cover" ? ["jpg", "png", "gif"] : ["mp3", "aac", "m4a", "ogg", "flac", "wav"]).includes(m.ext))
                        throw Error("Аудиофайл получен не полностью");
                    finish(undefined, new File(chunks, `vk_${key}.${m.ext}`, { type: m.mime }));
                }
            }
            catch (e) {
                finish(e instanceof Error ? e : new Error("Неверный ответ расширения"));
            }
        };
        const timer = setTimeout(() => finish(new Error(op === "catalogue" ? "Расширение не отвечает. Установите его, разрешите перенос в эту вкладку и повторите." : "Истекло время загрузки трека. Обновите список в исходном сервисе.")), op === "catalogue" ? 8000 : 185000);
        window.addEventListener("message", receive);
        signal?.addEventListener("abort", cancel, { once: true });
        if (signal?.aborted) {
            cancel();
            return;
        }
        window.postMessage({ channel: "socialnet-vk:request", id, op, key }, location.origin);
    });
}
