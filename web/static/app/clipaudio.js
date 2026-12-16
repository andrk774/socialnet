export const supportsSoundMix = () => typeof MediaRecorder !== "undefined" &&
    MediaRecorder.isTypeSupported("video/webm") && "captureStream" in HTMLVideoElement.prototype;
export async function mixSound(picture, sound, start, end, signal) {
    const streams = [];
    try {
        picture.currentTime = start;
        sound.currentTime = 0;
        await Promise.all([picture.play(), sound.play()]);
        if (signal.aborted)
            throw signal.reason;
        streams.push(picture.captureStream(), sound.captureStream());
        const frame = streams[0].getVideoTracks()[0], track = streams[1].getAudioTracks()[0];
        if (!frame || !track)
            throw new Error("У второго клипа нет доступной звуковой дорожки.");
        const recorder = new MediaRecorder(new MediaStream([frame, track]), { mimeType: "video/webm", videoBitsPerSecond: 3500000 });
        const chunks = [];
        return await new Promise((resolve, reject) => {
            const fail = () => { if (recorder.state === "recording")
                recorder.stop(); reject(new Error("Не удалось завершить запись. Проверьте воспроизведение обоих роликов.")); };
            const timer = window.setInterval(() => {
                if (picture.currentTime >= end || picture.ended || sound.ended) {
                    if (recorder.state === "recording")
                        recorder.stop();
                }
                else if (picture.paused || sound.paused || picture.error || sound.error)
                    fail();
            }, 40);
            const timeout = window.setTimeout(fail, (end - start + 15) * 1000);
            function cleanup() { clearInterval(timer); clearTimeout(timeout); signal.removeEventListener("abort", fail); }
            signal.addEventListener("abort", fail, { once: true });
            recorder.ondataavailable = e => { if (e.data.size)
                chunks.push(e.data); };
            recorder.onerror = fail;
            recorder.onstop = () => {
                cleanup();
                if (!chunks.length || picture.currentTime + .5 < end) {
                    fail();
                    return;
                }
                resolve(new Blob(chunks, { type: "video/webm" }));
            };
            try {
                recorder.start(1000);
            }
            catch (e) {
                cleanup();
                reject(e);
            }
        });
    }
    finally {
        picture.pause();
        sound.pause();
        streams.forEach(stream => stream.getTracks().forEach(track => track.stop()));
    }
}
