function trailCsv(data) {
    const lines = [];
    function field(value) {
        const text = value == null ? "" : String(value);
        // Prevent formula interpretation when the file is opened by a spreadsheet.
        const prefix = /^[\s\u0000-\u001f]*[=+@-]|^[\r\n\t]/u.test(text) ? "'" : "";
        return '"' + prefix + text.replaceAll('"', '""') + '"';
    }
    function row(...values) { lines.push(values.map(field).join(",")); }
    function walk(key, value) {
        if (value === null || typeof value !== "object")
            return row(key, "", value);
        const entries = Object.entries(value);
        if (!entries.length)
            row(key, "", Array.isArray(value) ? "[]" : "{}");
        for (const [k, v] of entries) {
            if (v && typeof v === "object")
                walk(key ? key + "." + k : k, v);
            else
                row(key, k, v);
        }
    }
    row("Раздел", "Поле", "Значение");
    walk("", data);
    return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
function trailArchive(json, csv) {
    const utf8 = new TextEncoder();
    const files = [], directory = [];
    let offset = 0, size = 0;
    for (const [name, text] of [["history.json", json], ["history.csv", csv]]) {
        const filename = utf8.encode(name), body = utf8.encode(text);
        let crc = -1;
        for (const byte of body) {
            crc ^= byte;
            for (let i = 0; i < 8; i++)
                crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
        }
        const local = new DataView(new ArrayBuffer(30));
        local.setUint32(0, 0x04034b50, true);
        local.setUint16(4, 20, true);
        local.setUint16(6, 0x800, true);
        local.setUint16(12, 33, true); // 1980-01-01
        local.setUint32(14, ~crc, true);
        local.setUint32(18, body.length, true);
        local.setUint32(22, body.length, true);
        local.setUint16(26, filename.length, true);
        const central = new DataView(new ArrayBuffer(46));
        central.setUint32(0, 0x02014b50, true);
        central.setUint16(4, 20, true);
        new Uint8Array(central.buffer, 6, 26).set(new Uint8Array(local.buffer, 4));
        central.setUint32(42, offset, true);
        files.push(local.buffer, filename, body);
        directory.push(central.buffer, filename);
        offset += local.byteLength + filename.length + body.length;
        size += central.byteLength + filename.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, 2, true);
    end.setUint16(10, 2, true);
    end.setUint32(12, size, true);
    end.setUint32(16, offset, true);
    return new Blob([...files, ...directory, end.buffer], { type: "application/zip" });
}
export function downloadTrail(snapshot, format, name) {
    const json = JSON.stringify(snapshot, null, 2);
    const blob = format === "zip" ? trailArchive(json, trailCsv(snapshot))
        : format === "csv" ? new Blob([trailCsv(snapshot)], { type: "text/csv;charset=utf-8" })
            : new Blob([json], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name + "." + format;
    document.body.appendChild(a);
    try {
        a.click();
    }
    finally {
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    }
}
