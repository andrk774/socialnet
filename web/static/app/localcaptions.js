// Single consumer, single pending cue. Termination also cancels weight downloads.
export function localCaptions(signal) {
    signal.throwIfAborted();
    const worker = new Worker("/static/translation-worker.js", { type: "module" });
    let pending;
    let timeout = 0;
    function destroy() {
        clearTimeout(timeout);
        worker.terminate();
        signal.removeEventListener("abort", destroy);
        pending?.reject();
        pending = undefined;
    }
    signal.addEventListener("abort", destroy, { once: true });
    worker.onerror = destroy;
    worker.onmessage = ({ data }) => {
        clearTimeout(timeout);
        if (typeof data !== "string" || !data.trim()) {
            destroy();
            return;
        }
        pending?.resolve(data);
        pending = undefined;
    };
    function translate(text) {
        return new Promise((resolve, reject) => {
            if (pending || signal.aborted) {
                reject();
                return;
            }
            pending = { resolve, reject };
            timeout = window.setTimeout(destroy, 180000);
            worker.postMessage(text);
        });
    }
    return { translate, destroy };
}
