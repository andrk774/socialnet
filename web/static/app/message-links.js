// Copy the address sent by the author, never the /away safety-screen address.
export function messageLinks(text) {
    const links = new Set();
    for (const match of text.matchAll(/https?:\/\/[^\s<>"']+/giu)) {
        let value = match[0].replace(/[.,!?;:]+$/, "");
        for (const [open, close] of [["(", ")"], ["[", "]"], ["{", "}"]]) {
            while (value.endsWith(close) && value.split(close).length > value.split(open).length)
                value = value.slice(0, -1);
        }
        try {
            const url = new URL(value);
            if ((url.protocol === "https:" || url.protocol === "http:") && url.hostname)
                links.add(value);
        }
        catch { /* Invalid addresses are not offered as links. */ }
    }
    return [...links];
}
