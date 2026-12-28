// A selection is scoped to one mounted composer. Only public share URLs cross
// this boundary. No file bytes, credentials, conversation IDs or draft text.
export const cloudBoxURL = "https://cloud.mangoecosystem.ru/";
export function cloudBoxLink(value) {
    return typeof value === "string" && /^https:\/\/cloud\.mangoecosystem\.ru\/s\/[A-Za-z0-9_-]{16,128}$/.test(value) ? value : null;
}
export function startCloudBoxChat(accept, notice) {
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
    const origin = new URL(cloudBoxURL).origin;
    const ttl = 30 * 60 * 1000;
    const expires = Date.now() + ttl;
    let active = true;
    let channel;
    // COOP same-origin severs window.opener. In that case CloudBox navigates
    // the picker to our own return page, which uses this single-use channel.
    try {
        channel = new BroadcastChannel("mango.cloudbox." + nonce);
    }
    catch { /* direct return or manual paste */ }
    const timer = window.setTimeout(expire, ttl);
    function cancel() {
        active = false;
        clearTimeout(timer);
        channel?.close();
        window.removeEventListener("message", receive);
        window.removeEventListener("pagehide", cancel);
    }
    function expire() {
        cancel();
        notice("expired");
    }
    function receive(e) {
        if (!active || !popup)
            return;
        const relay = !!channel && e.currentTarget === channel;
        if (relay ? e.origin !== location.origin : e.origin !== origin || e.source !== popup)
            return;
        if (Date.now() >= expires)
            return expire();
        if (e.data?.type !== "mango.cloudbox.share.v1" || e.data.nonce !== nonce)
            return;
        const url = cloudBoxLink(e.data.url);
        if (!url || !accept(url))
            return;
        const ack = { type: "mango.cloudbox.accept.v1", nonce };
        try {
            if (relay)
                channel.postMessage(ack);
            else
                popup.postMessage(ack, origin);
        }
        finally {
            cancel();
            window.focus();
        }
    }
    let popup = null;
    if (channel)
        channel.onmessage = receive;
    window.addEventListener("message", receive);
    window.addEventListener("pagehide", cancel);
    try {
        popup = window.open(cloudBoxURL + "?chat=1#/chat-share/socialnet/" + nonce, "cloudbox_" + nonce);
    }
    catch { /* browser policy can also throw */ }
    if (!popup) {
        cancel();
        notice("blocked");
    }
    return cancel;
}
