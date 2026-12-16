function device() { return window.LanguageModel; }
function options(language, image) {
    const text = { type: 'text', languages: [language] };
    return { expectedInputs: image ? [text, { type: 'image' }] : [text], expectedOutputs: [text] };
}
export async function deviceCapability(image) {
    const model = device();
    if (!model?.availability || !model.create)
        return 'unavailable';
    let missing = false;
    for (const lang of ['ru', 'en']) {
        try {
            const state = await model.availability(options(lang, image));
            if (state === 'available')
                return lang;
            if (state === 'downloadable' || state === 'downloading')
                missing = true;
        }
        catch { /* This language or modality is not supported. */ }
    }
    return missing ? 'missing' : 'unavailable';
}
export function installed(value) { return value === 'ru' || value === 'en'; }
export async function deviceReply(language, signal, history, prompt, image) {
    const model = device(), config = options(language, !!image);
    if (!model || await model.availability(config) !== 'available')
        throw new Error('Unavailable');
    signal.throwIfAborted();
    const session = await model.create({ ...config, signal });
    try {
        const input = image ? { role: 'user', content: [{ type: 'text', value: prompt }, { type: 'image', value: image }] } : { role: 'user', content: prompt };
        const answer = await session.prompt([...history, input], { signal });
        if (!answer.trim())
            throw new Error('Empty result');
        return answer;
    }
    finally {
        session.destroy();
    }
}
