export const maskLooks = [
    { id: 'volume', label: 'Объёмные', detail: 'Мягкий свет и объём' },
    { id: 'cartoon', label: 'Мультяшные', detail: 'Яркие цвета и контуры' },
    { id: 'natural', label: 'Реалистичные', detail: 'Природные оттенки и фактуры' },
];
export const maskLookEvent = 'socialnet:mask-look';
export function validMaskLook(value) {
    return maskLooks.some(item => item.id === value);
}
let current = 'volume';
try {
    const value = localStorage.getItem('socialnet.mask-look');
    if (validMaskLook(value))
        current = value;
}
catch { /* Storage may be disabled. */ }
export function getMaskLook() { return current; }
export function setMaskLook(value) {
    if (!validMaskLook(value) || value === current)
        return;
    current = value;
    try {
        localStorage.setItem('socialnet.mask-look', value);
    }
    catch { /* Keep the in-memory choice. */ }
    window.dispatchEvent(new Event(maskLookEvent));
}
