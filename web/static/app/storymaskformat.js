// socialnet's own preset format. Third-party mask.json packages are not compatible.
import { maskCatalog } from "./mask-art.js";
import { validMaskLook } from "./mask-style.js";
export const maskKinds = maskCatalog.map(([id]) => id);
export function parseMaskPreset(text) {
    if (text.length > 16384)
        throw new Error('Файл настроек слишком большой (максимум 16 КБ).');
    let v;
    try {
        v = JSON.parse(text);
    }
    catch {
        throw new Error('Некорректный JSON в файле маски.');
    }
    const fail = () => { throw new Error('Нужен формат socialnet.story-mask версии 1: одна маска или пустой список эффектов.'); };
    if (!v || typeof v !== 'object')
        return fail();
    const p = v;
    if (p.format !== 'socialnet.story-mask' || p.version !== 1 || !Array.isArray(p.effects) || p.effects.length > 1)
        return fail();
    const effects = p.effects.map((raw) => {
        if (!raw || typeof raw !== 'object')
            return fail();
        const e = raw;
        if (!maskKinds.includes(e.kind) || e.anchor !== 'image')
            return fail();
        for (const [key, min, max] of [['x', 0, 100], ['y', 0, 100], ['size', 15, 100], ['rotation', -180, 180]]) {
            const n = e[key];
            if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max)
                throw new Error(`Недопустимый параметр маски: ${key}.`);
        }
        if (e.look !== undefined && !validMaskLook(e.look))
            return fail();
        return { ...(e.look === undefined ? {} : { look: e.look }), kind: e.kind, anchor: 'image', x: e.x, y: e.y, size: e.size, rotation: e.rotation };
    });
    return { format: 'socialnet.story-mask', version: 1, effects };
}
