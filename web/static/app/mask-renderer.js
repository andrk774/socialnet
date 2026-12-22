import { maskCatalog, maskPaths } from "./mask-art.js";
import { getMaskLook } from "./mask-style.js";
const animalIds = new Set(maskCatalog.filter(x => ['Звери', 'Природа'].includes(x[2])).map(x => x[0]));
const fabricIds = new Set(['beret', 'cowboy', 'wizard', 'captain', 'beanie', 'pirate']);
const metalIds = new Set(['crown', 'glasses', 'round', 'aviator', 'robot', 'pilot', 'headphones']);
const cache = new Map();
function rgba(color) {
    const h = color.slice(1);
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).concat(h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1);
}
function tint(color, light = 0, saturation = 1) {
    let [r, g, b, a] = rgba(color), gray = .2126 * r + .7152 * g + .0722 * b;
    const v = [r, g, b].map(x => Math.round(Math.max(0, Math.min(255, (gray + (x - gray) * saturation) * (1 - Math.abs(light)) + (light > 0 ? 255 * light : 0)))));
    return `rgba(${v.join(',')},${a})`;
}
function material(c, color, style, id) {
    if (style === 'cartoon')
        return tint(color, .03, 1.18);
    const g = c.createLinearGradient(-42, -65, 35, 42), natural = style === 'natural', s = natural ? .7 : .96;
    if (natural && metalIds.has(id)) {
        for (const [p, l] of [[0, .36], [.3, -.12], [.46, .25], [.54, -.21], [1, .08]])
            g.addColorStop(p, tint(color, l, s));
    }
    else {
        g.addColorStop(0, tint(color, natural ? .17 : .34, s));
        g.addColorStop(.45, tint(color, natural ? .01 : .05, s));
        g.addColorStop(1, tint(color, natural ? -.27 : -.24, s));
    }
    return g;
}
function texture(c, path, id, layer) {
    if (!animalIds.has(id) && !fabricIds.has(id))
        return;
    c.save();
    c.clip(path, 'evenodd');
    c.lineWidth = animalIds.has(id) ? .38 : .3;
    // Stable, bounded texture: never random per frame and never outside artwork.
    for (let n = 0; n < 420; n++) {
        const x = ((n * 29.37 + layer * 13) % 137) - 68, y = ((n * 47.13 + layer * 7) % 147) - 98;
        c.strokeStyle = n % 3 ? '#fff5e521' : '#0d152329';
        c.beginPath();
        c.moveTo(x, y);
        if (animalIds.has(id))
            c.quadraticCurveTo(x + 1.5, y + 2, x + 2.4, y + 4.4);
        else
            c.lineTo(x + 3.2, y + 1.2);
        c.stroke();
    }
    c.restore();
}
export function maskOffset(id) { return ['cat', 'crown', 'hearts'].includes(id) ? -.41 : id === 'aurora' ? .09 : 0; }
function drawVector(c, id, style) {
    if (id === 'none' || !id)
        return;
    let layers = cache.get(id);
    if (!layers) {
        const raw = maskPaths[id];
        if (!raw)
            return;
        layers = raw.map(([color, d, stroke, mirror]) => ({ color, path: new Path2D(d), stroke, mirror }));
        cache.set(id, layers);
    }
    c.save();
    c.scale(.01, .01);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    layers.forEach(({ color, path, stroke, mirror }, index) => {
        const paint = () => {
            c.save();
            if (stroke) {
                c.lineWidth = stroke * (style === 'cartoon' ? 1.12 : 1);
                c.strokeStyle = material(c, color, style, id);
                c.stroke(path);
            }
            else {
                if (style === 'volume') {
                    c.save();
                    c.translate(.6, 1.4);
                    c.fillStyle = tint(color, -.4);
                    c.fill(path, 'evenodd');
                    c.restore();
                }
                c.fillStyle = material(c, color, style, id);
                c.fill(path, 'evenodd');
                if (style === 'cartoon') {
                    c.strokeStyle = '#292338c9';
                    c.lineWidth = .85;
                    c.stroke(path);
                }
                else {
                    c.save();
                    c.clip(path, 'evenodd');
                    c.strokeStyle = style === 'volume' ? '#fff9ee60' : '#fff9ee30';
                    c.lineWidth = 1.5;
                    c.translate(-.5, -.7);
                    c.stroke(path);
                    c.restore();
                    if (style === 'natural')
                        texture(c, path, id, index);
                }
            }
            c.restore();
        };
        paint();
        if (mirror) {
            c.save();
            c.scale(-1, 1);
            paint();
            c.restore();
        }
    });
    c.restore();
}
export function drawAtEyes(c, id, style = getMaskLook()) { c.save(); c.translate(0, maskOffset(id)); drawMask(c, id, style); c.restore(); }
// Cache only a bounded number of transparent layers. Video frames reuse these
// instead of rebuilding gradients and texture strokes at camera frame rate.
const rendered = new Map();
export function drawMask(c, id, style = getMaskLook()) {
    if (!id || id === 'none' || !maskPaths[id])
        return;
    const t = c.getTransform(), unit = Math.hypot(t.a, t.b);
    const resolution = unit > 300 ? 1024 : 512, key = id + ':' + style + ':' + resolution;
    let layer = rendered.get(key);
    if (!layer) {
        layer = document.createElement('canvas');
        layer.width = resolution;
        layer.height = Math.ceil(resolution * 1.1);
        const ctx = layer.getContext('2d');
        if (!ctx)
            return;
        ctx.translate(resolution / 2, resolution * .6);
        ctx.scale(resolution / 2, resolution / 2);
        drawVector(ctx, id, style);
        rendered.set(key, layer);
        if (rendered.size > 12)
            rendered.delete(rendered.keys().next().value);
    }
    else {
        rendered.delete(key);
        rendered.set(key, layer);
    }
    c.save();
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    c.drawImage(layer, -1, -1.2, 2, 2.2);
    c.restore();
}
