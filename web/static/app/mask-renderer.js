import { maskPaths } from "./mask-art.js";
const parsed = new Map();
function drawVector(c, id) {
    const layers = maskPaths[id];
    if (!Array.isArray(layers))
        return false;
    let art = parsed.get(id);
    if (!art) {
        art = layers.map(([color, d, stroke, mirror]) => ({ color, path: new Path2D(d), stroke, mirror }));
        parsed.set(id, art);
    }
    c.save();
    c.scale(.01, .01);
    for (const { color, path, stroke, mirror } of art) {
        if (stroke) {
            c.strokeStyle = color;
            c.lineWidth = stroke;
            c.stroke(path);
        }
        else {
            c.fillStyle = color;
            c.fill(path, "evenodd");
        }
        if (mirror) {
            c.save();
            c.scale(-1, 1);
            if (stroke)
                c.stroke(path);
            else
                c.fill(path, "evenodd");
            c.restore();
        }
    }
    c.restore();
    return true;
}
// The same canvas is previewed and exported, so the published mask cannot drift.
export function drawMask(c, kind) {
    c.lineWidth = 0.035;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    if (drawVector(c, kind))
        return;
    if (kind === 'neon') {
        const g = c.createLinearGradient(-.5, 0, .5, 0);
        g.addColorStop(0, "#52faff");
        g.addColorStop(1, "#fa70e2");
        c.fillStyle = "#131e52a8";
        c.strokeStyle = g;
        c.lineWidth = .032;
        c.beginPath();
        c.roundRect(-.53, -.14, 1.06, .29, .13);
        c.fill();
        c.stroke();
        for (const x of [-.31, -.21, .23, .33]) {
            c.beginPath();
            c.moveTo(x, -.08);
            c.lineTo(x - .08, .08);
            c.stroke();
        }
    }
    else if (kind === 'fox') {
        for (const sign of [-1, 1]) {
            c.save();
            c.scale(sign, 1);
            c.fillStyle = "#ea7135";
            c.strokeStyle = "#fff1d2";
            c.beginPath();
            c.moveTo(0, .19);
            c.lineTo(.35, .02);
            c.lineTo(.48, -.53);
            c.lineTo(.12, -.21);
            c.lineTo(0, -.11);
            c.fill();
            c.stroke();
            c.fillStyle = "#482529";
            c.beginPath();
            c.ellipse(.21, -.04, .115, .046, -.35, 0, Math.PI * 2);
            c.fill();
            c.restore();
        }
        c.fillStyle = "#331b20";
        c.beginPath();
        c.arc(0, .17, .06, 0, Math.PI * 2);
        c.fill();
    }
    else if (kind === 'aurora') {
        for (let n = 0; n < 9; n++) {
            c.save();
            c.rotate(n * Math.PI / 4.5);
            c.translate(0, -.56);
            c.rotate(Math.PI / 4);
            c.fillStyle = ["#ffe18c", "#efffff", "#68fcdf"][n % 3];
            c.fillRect(-.04, -.04, .08, .08);
            c.restore();
        }
    }
    else if (kind === 'glasses') {
        c.fillStyle = '#15243b';
        c.strokeStyle = '#ffd36a';
        for (const x of [-.48, .07]) {
            c.beginPath();
            c.roundRect(x, -.13, .41, .27, .07);
            c.fill();
            c.stroke();
        }
        c.beginPath();
        c.moveTo(-.07, -.03);
        c.quadraticCurveTo(0, -.09, .07, -.03);
        c.moveTo(-.48, -.08);
        c.lineTo(-.6, -.15);
        c.moveTo(.48, -.08);
        c.lineTo(.6, -.15);
        c.stroke();
        c.strokeStyle = '#ffffff70';
        for (const x of [-.38, .17]) {
            c.beginPath();
            c.moveTo(x, -.06);
            c.lineTo(x + .13, .04);
            c.stroke();
        }
    }
    else if (kind === 'cat') {
        for (const s of [-1, 1]) {
            c.save();
            c.scale(s, 1);
            c.fillStyle = '#342d43';
            c.strokeStyle = '#fff';
            c.beginPath();
            c.moveTo(.12, .12);
            c.lineTo(.29, -.43);
            c.quadraticCurveTo(.5, -.28, .52, .16);
            c.closePath();
            c.fill();
            c.stroke();
            c.fillStyle = '#f5a5bd';
            c.beginPath();
            c.moveTo(.23, .05);
            c.lineTo(.31, -.26);
            c.lineTo(.43, .08);
            c.fill();
            c.restore();
        }
    }
    else if (kind === 'crown') {
        c.fillStyle = '#ffd45b';
        c.strokeStyle = '#9d5e16';
        c.beginPath();
        c.moveTo(-.5, -.23);
        c.lineTo(-.26, -.05);
        c.lineTo(0, -.39);
        c.lineTo(.26, -.05);
        c.lineTo(.5, -.23);
        c.lineTo(.39, .22);
        c.lineTo(-.39, .22);
        c.closePath();
        c.fill();
        c.stroke();
        c.fillStyle = '#dd4779';
        for (const x of [-.23, 0, .23]) {
            c.beginPath();
            c.ellipse(x, .08, .035, .05, 0, 0, Math.PI * 2);
            c.fill();
        }
    }
    else if (kind === 'hearts') {
        for (const [x, y, s] of [[-.38, -.1, .27], [0, -.26, .32], [.38, -.1, .27]]) {
            c.save();
            c.translate(x, y);
            c.scale(s, s);
            c.fillStyle = '#f05285';
            c.strokeStyle = '#fff';
            c.lineWidth = .06;
            c.beginPath();
            c.moveTo(0, .4);
            c.bezierCurveTo(-1, -.2, -.5, -.85, 0, -.4);
            c.bezierCurveTo(.5, -.85, 1, -.2, 0, .4);
            c.fill();
            c.stroke();
            c.restore();
        }
    }
}
// Legacy photo presets store image positions for these four masks.
// In the live camera the origin is the midpoint between the eyes.
export function maskOffset(id) {
    if (id === "cat" || id === "crown" || id === "hearts")
        return -.41;
    return id === "aurora" ? .09 : 0;
}
export function drawAtEyes(c, id) {
    c.save();
    c.translate(0, maskOffset(id));
    drawMask(c, id);
    c.restore();
}
