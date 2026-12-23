// Only the composited canvas is captured. No raw camera track or microphone.
export function storyCodec() {
    if (typeof MediaRecorder === "undefined" || !HTMLCanvasElement.prototype.captureStream)
        return "";
    return ["video/mp4;codecs=avc1.42E01E", "video/webm;codecs=vp8", "video/webm", "video/mp4"]
        .find(type => MediaRecorder.isTypeSupported(type)) ?? "";
}
export function recordStory(canvas, codec, done) {
    const stream = canvas.captureStream(24);
    const release = () => stream.getTracks().forEach(t => t.stop());
    let recorder;
    try {
        recorder = new MediaRecorder(stream, { mimeType: codec, videoBitsPerSecond: 2500000 });
    }
    catch (e) {
        release();
        throw e;
    }
    const chunks = [];
    const begin = performance.now();
    let ended = false, cancelled = false, duration = 0;
    let timer = 0;
    function finish(discard = false) {
        if (discard)
            cancelled = true;
        if (ended)
            return;
        ended = true;
        duration = performance.now() - begin;
        window.clearTimeout(timer);
        try {
            if (recorder.state !== "inactive")
                recorder.stop();
        }
        finally {
            release();
        }
    }
    recorder.ondataavailable = e => { if (!cancelled && e.data.size)
        chunks.push(e.data); };
    recorder.onerror = () => {
        if (cancelled)
            return;
        finish(true);
        done(null, "Ошибка записи. Попробуйте ещё раз.");
    };
    recorder.onstop = async () => {
        finish();
        if (cancelled)
            return;
        if (duration < 1200 || !chunks.length) {
            done(null, "Запишите хотя бы две секунды видео.");
            return;
        }
        try {
            const mp4 = recorder.mimeType.startsWith("video/mp4");
            const type = mp4 ? "video/mp4" : "video/webm";
            let recording = new Blob(chunks, { type });
            if (recording.size > 20 * 1024 * 1024)
                throw Error("size");
            if (!mp4)
                recording = await withDuration(recording, duration);
            if (!cancelled)
                done(new File([recording], mp4 ? "story.mp4" : "story.webm", { type }), "");
        }
        catch {
            if (!cancelled)
                done(null, "Не удалось подготовить видео. Попробуйте записать короче.");
        }
    };
    try {
        recorder.start();
    }
    catch (e) {
        release();
        throw e;
    }
    timer = window.setTimeout(() => finish(), 30000);
    return finish;
}
// MediaRecorder often writes streaming WebM with no duration. The upload
// validator needs a finite duration. Only adjust an unindexed stream produced
// here, with an unknown Segment size and an Info header before the first cluster.
async function withDuration(blob, ms) {
    const buf = new Uint8Array(await blob.slice(0, 65536).arrayBuffer());
    function read(pos, id = false) {
        const first = buf[pos];
        if (!first)
            throw Error("bad header");
        const len = Math.clz32(first) - 23;
        if (pos + len > buf.length)
            throw Error("incomplete header");
        let n = id ? first : first ^ (128 >> (len - 1));
        for (let i = 1; i < len; i++)
            n = n * 256 + buf[pos + i];
        return { len, n };
    }
    function element(pos) {
        const id = read(pos, true), sizeAt = pos + id.len;
        const size = read(sizeAt), start = sizeAt + size.len;
        return { id: id.n, start, end: start + size.n, len: size.len, size: size.n, sizeAt };
    }
    const segment = element(element(0).end);
    if (segment.id !== 0x18538067)
        throw Error("segment");
    if (segment.size < 2 ** (7 * segment.len) - 1)
        return blob;
    for (let i = segment.start; i < buf.length;) {
        const info = element(i);
        if (info.id === 0x114d9b74 || info.id === 0x1f43b675)
            return blob;
        if (info.id !== 0x1549a966) {
            i = info.end;
            continue;
        }
        if (info.end > buf.length || info.len > 4)
            throw Error("info");
        let scale = 1000000;
        for (let j = info.start; j < info.end;) {
            const child = element(j);
            if (child.end > info.end)
                throw Error("bad info");
            if (child.id === 0x4489)
                return blob;
            if (child.id === 0x2ad7b1)
                scale = buf.slice(child.start, child.end).reduce((v, b) => v * 256 + b, 0);
            j = child.end;
        }
        if (scale <= 0)
            throw Error("invalid scale");
        const tag = new Uint8Array(11);
        tag.set([0x44, 0x89, 0x88]);
        new DataView(tag.buffer).setFloat64(3, ms * 1000000 / scale);
        const size = info.size + tag.length;
        let len = info.len;
        if (size >= 2 ** (7 * len) - 1)
            len++;
        const encoded = new Uint8Array(len);
        let value = size + 2 ** (7 * len);
        for (let j = len - 1; j >= 0; j--) {
            encoded[j] = value % 256;
            value = Math.floor(value / 256);
        }
        return new Blob([blob.slice(0, info.sizeAt), encoded, blob.slice(info.start, info.end), tag, blob.slice(info.end)], { type: blob.type });
    }
    throw Error("missing info");
}
