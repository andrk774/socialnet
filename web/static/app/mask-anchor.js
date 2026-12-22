const nativeDetector = () => window.FaceDetector;
export function hasPhotoDetector() {
    return !!nativeDetector() || [window.Worker, window.OffscreenCanvas, window.createImageBitmap].every(Boolean);
}
export async function photoAnchor(photo, signal) {
    const w = photo.naturalWidth, h = photo.naturalHeight;
    const Detector = nativeDetector();
    if (Detector) {
        try {
            const faces = await new Detector({ fastMode: true, maxDetectedFaces: 4 }).detect(photo);
            const box = faces.sort((a, b) => b.boundingBox.width - a.boundingBox.width)[0]?.boundingBox;
            return box ? { x: (box.x + box.width / 2) / w, y: (box.y + box.height * .42) / h, w: box.width / w, angle: 0 } : null;
        }
        catch {
            signal.throwIfAborted();
        }
    }
    // Use the same locally hosted model as the story camera. Dispose after one frame.
    const k = 512 / Math.max(w, h);
    const frame = await createImageBitmap(photo, { resizeWidth: Math.max(1, Math.round(w * k)), resizeHeight: Math.max(1, Math.round(h * k)) });
    let worker;
    try {
        signal.throwIfAborted();
        const detector = worker = new Worker("/static/call-effects/face-worker.js");
        return await new Promise((resolve, reject) => {
            const fail = () => finish(undefined);
            const timer = window.setTimeout(fail, 15000);
            function finish(point) {
                clearTimeout(timer);
                signal.removeEventListener("abort", fail);
                if (point === undefined)
                    reject(Error("Face detector unavailable"));
                else
                    resolve(point);
            }
            detector.onmessage = ({ data }) => finish(data?.failed ? undefined : data);
            detector.onerror = detector.onmessageerror = fail;
            signal.addEventListener("abort", fail, { once: true });
            try {
                detector.postMessage(frame, [frame]);
            }
            catch {
                fail();
            }
        });
    }
    finally {
        worker?.terminate();
        frame.close();
    }
}
