// RFC 5545 counts UTF-8 octets including the continuation space.
function fold(line) {
    const encoder = new TextEncoder();
    let output = "", bytes = 0;
    for (const character of line) {
        const size = encoder.encode(character).length;
        if (bytes + size > 75) {
            output += "\r\n ";
            bytes = 1;
        }
        output += character;
        bytes += size;
    }
    return output;
}
export function calendarEvent({ id, title, starts_at, ends_at, category = "booking", notifyDayBefore = false }, host) {
    const utc = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
    const summary = title.replace(/[\\,;]/g, "\\$&").replace(/\r\n?|\n/g, "\\n").replace(/[\x00-\x1F\x7F]/g, " ");
    return [
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SocialNet//Booking//RU", "BEGIN:VEVENT",
        "UID:" + category + "-" + id + "@" + host, "DTSTAMP:" + utc(new Date()),
        "DTSTART:" + utc(new Date(starts_at)), "DTEND:" + utc(new Date(ends_at)),
        "SUMMARY:" + summary,
        ...(notifyDayBefore ? ["BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY", "DESCRIPTION:" + summary, "END:VALARM"] : []),
        "END:VEVENT", "END:VCALENDAR", ""
    ].map(fold).join("\r\n");
}
