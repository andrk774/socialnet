import { maskCatalog } from "./mask-art.js";
import { drawAtEyes } from "./mask-renderer.js";
const liveKeys = new Map([["glasses", "🕶️"], ["crown", "👑"], ["cat", "🐱"], ["halo", "😇"]]);
export function liveKey(id) { return liveKeys.get(id) ?? id; }
export const liveEmoji = [
    ["👽", "Пришелец"], ["🦊", "Лиса"], ["🐼", "Панда"], ["🐯", "Тигр"], ["🤖", "Робот"], ["🤡", "Клоун"],
    ["🥸", "Инкогнито"], ["🙈", "Прятки"], ["🎃", "Тыква"], ["😎", "Круто"], ["😂", "Смех"],
    ["😍", "Влюблённость"], ["🥭", "Манго"], ["🤩", "Звёзды"], ["🥳", "Праздник"], ["👻", "Призрак"],
    ["🦋", "Бабочки"], ["💗", "Сердца"], ["✨", "Искры"], ["🌸", "Цветы"]
];
export const maskStyles = [
    ["", "Без маски"],
    ...maskCatalog.map(([id, name]) => [liveKey(id), id === "cat" ? "Ушки" : name]),
    ...liveEmoji.map(([id, name]) => [id, name + " · эмодзи"])
];
const vectorKeys = new Set(maskCatalog.map(([id]) => id));
const legacyVectorKeys = new Map([...liveKeys].map(([id, key]) => [key, id]));
export class FaceOverlay {
    path;
    report;
    icon = "";
    manual = false;
    x = .5;
    y = .46;
    size = .28;
    worker = null;
    anchor = null;
    busy = false;
    last = 0;
    seen = 0;
    constructor(path, report) {
        this.path = path;
        this.report = report;
    }
    reset() {
        this.worker?.terminate();
        this.worker = null;
        this.busy = false;
        this.anchor = null;
        this.last = 0;
    }
    set(icon, manual, x, y, size) {
        if (!icon || manual !== this.manual)
            this.reset();
        this.icon = icon;
        this.manual = manual;
        this.x = x;
        this.y = y;
        this.size = size;
    }
    fail() {
        this.reset();
        this.manual = true;
        this.report("Автопривязка недоступна. Настройте положение маски вручную.");
    }
    detect(video, now) {
        if (this.busy || now - this.last < 94)
            return;
        this.last = now;
        if (!this.worker) {
            try {
                this.worker = new Worker(this.path);
            }
            catch {
                this.fail();
                return;
            }
            const worker = this.worker;
            worker.onerror = () => { if (worker === this.worker)
                this.fail(); };
            worker.onmessage = ({ data }) => {
                if (worker !== this.worker)
                    return;
                this.busy = false;
                if (data?.failed) {
                    this.fail();
                    return;
                }
                if (!data)
                    return;
                const old = this.anchor;
                if (old && performance.now() - this.seen < 400 && Math.abs(data.x - old.x) < .18) {
                    for (const k of ["x", "y", "w", "angle"])
                        data[k] = old[k] * .44 + data[k] * .56;
                }
                this.anchor = data;
                this.seen = performance.now();
            };
        }
        const worker = this.worker;
        this.busy = true;
        try {
            createImageBitmap(video, { resizeWidth: 320, resizeHeight: Math.max(1, Math.round(320 * video.videoHeight / video.videoWidth)) })
                .then(bitmap => { if (worker === this.worker)
                worker.postMessage(bitmap, [bitmap]);
            else
                bitmap.close(); })
                .catch(() => { if (worker === this.worker)
                this.fail(); });
        }
        catch {
            this.fail();
        }
    }
    draw(c, video) {
        if (!this.icon || !video.videoWidth || video.readyState < 2)
            return;
        const now = performance.now();
        if (!this.manual)
            this.detect(video, now);
        const a = this.manual ? { x: this.x, y: this.y, w: this.size, angle: 0 } : now - this.seen < 420 ? this.anchor : null;
        if (!a)
            return;
        const w = c.canvas.width, h = c.canvas.height, width = a.w * w;
        c.save();
        c.translate(a.x * w, a.y * h);
        c.rotate(a.angle);
        const vector = legacyVectorKeys.get(this.icon) ?? this.icon;
        if (vectorKeys.has(vector)) {
            c.scale(width, width);
            drawAtEyes(c, vector);
            c.restore();
            return;
        }
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillStyle = "#233844";
        function glyph(icon, x, y, ratio) {
            c.font = Math.max(1, Math.round(width * ratio)) + 'px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
            c.fillText(icon, x * width, y * width, ratio * width);
        }
        switch (this.icon) {
            case "🕶️":
                glyph(this.icon, 0, .025, .93);
                break;
            case "👑":
                glyph(this.icon, 0, -.47, .8);
                break;
            case "😇":
                c.beginPath();
                c.ellipse(0, -width * .58, width * .45, width * .1, 0, 0, 2 * Math.PI);
                c.strokeStyle = "#ffde54";
                c.lineWidth = width * .04;
                c.stroke();
                break;
            case "🐱":
                for (const side of [-1, 1]) {
                    c.save();
                    c.scale(side * width, width);
                    for (const [d, color] of [[0, "#392942"], [.065, "#ff92ab"]]) {
                        c.fillStyle = color;
                        c.beginPath();
                        c.moveTo(.1 + d, -.32);
                        c.lineTo(.41 - d * .5, -.72 + d * 2);
                        c.lineTo(.51 - d, -.24 - d);
                        c.closePath();
                        c.fill();
                    }
                    c.restore();
                }
                break;
            case "🌸":
            case "💗":
            case "✨":
            case "🦋":
                glyph(this.icon, -.31, .17, .21);
                glyph(this.icon, .31, .17, .21);
                break;
            default: glyph(this.icon, 0, .16, 1.25);
        }
        c.restore();
    }
}
