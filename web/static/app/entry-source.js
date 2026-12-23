// Classify once on landing. Never retain a referrer, campaign string or query.
function classify() {
    if (typeof window === "undefined")
        return "unknown";
    const campaign = new URLSearchParams(location.search).get("utm_source")?.toLowerCase();
    if (campaign) {
        if (["mail", "email", "newsletter"].includes(campaign))
            return "mail";
        if (["invite", "referral"].includes(campaign))
            return "invite";
        if (["vk", "telegram", "social", "tiktok"].includes(campaign))
            return "social";
        return ["google", "yandex", "search"].includes(campaign) ? "search" : "other";
    }
    if (!document.referrer)
        return "direct";
    try {
        const u = new URL(document.referrer);
        if (u.origin === location.origin)
            return "direct";
        if (/(^|\.)(google\.(ru|com)|yandex\.(ru|com)|ya\.ru|bing\.com|duckduckgo\.com)$/.test(u.hostname))
            return "search";
        if (/(^|\.)(vk\.com|vk\.ru|t\.me|ok\.ru|instagram\.com)$/.test(u.hostname))
            return "social";
        if (/^(mail|webmail)\./.test(u.hostname))
            return "mail";
    }
    catch {
        return "unknown";
    }
    return "other";
}
const initial = classify();
export function entrySource() { return initial; }
