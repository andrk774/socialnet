// A small probabilistic neural network (PNN). Each labelled example becomes
// one radial basis unit. Only these bundled examples are used for fitting.
// User text is never retained as training data.
const examples = {
    post: ['пост', 'публикация', 'черновик', 'составить пост', 'пост по теме', 'напиши пост о', 'сделай пост',
        'напиши публикацию', 'подготовь публикацию', 'напиши заметку', 'составь текст поста', 'напиши анонс', 'составь пост', 'подготовь пост', 'анонс'],
    short: ['сократи', 'кратко', 'краткое содержание', 'сократи текст', 'сделай текст короче', 'что главное',
        'сократить текст', 'выдели главное', 'кратко перескажи', 'подведи итог', 'резюме', 'сожми текст'],
    tags: ['теги', 'хэштеги', 'хештеги', 'подбери теги', 'придумай хештеги', 'добавь хештеги',
        'предложи хэштеги', 'подбери хештеги', 'ключевые слова', 'выдели ключевые слова'],
    clock: ['время', 'дата', 'какой сегодня день', 'который час', 'что сегодня за день', 'сколько времени',
        'какое сегодня число', 'сколько сейчас времени', 'какая сегодня дата', 'сколько время'],
    help: ['помощь', 'что ты умеешь', 'какие команды', 'покажи команды', 'что умеет манго', 'привет', 'здравствуй']
};
function features(text) {
    const grams = new Set();
    for (const word of text.toLowerCase().replace(/ё/g, 'е').match(/[а-яa-z]+/g) ?? []) {
        const padded = '^' + word + '$';
        for (let i = 0; i + 2 < padded.length; i++)
            grams.add(padded.slice(i, i + 3));
    }
    return grams;
}
const patterns = Object.keys(examples).map(label => ({ label, units: examples[label].map(features) }));
function classify(instruction) {
    const query = features(instruction);
    if (!query.size)
        return 'help';
    let best = 'help', score = 0;
    for (const { label, units } of patterns) {
        let sum = 0, peak = 0;
        for (const unit of units) {
            let common = 0;
            for (const term of unit)
                if (query.has(term))
                    common++;
            // Squared distance for two L2-normalised binary feature vectors.
            const similarity = common / Math.sqrt(unit.size * query.size);
            sum += Math.exp((similarity - 1) * 12);
            peak = Math.max(peak, similarity);
        }
        const density = sum / units.length;
        if (peak >= 0.58 && density > score) {
            best = label;
            score = density;
        }
    }
    return best;
}
const ignored = new Set(('это этот этой этого такие так как что чтобы кто для или уже есть будет были его она они мне мой моя меня наш вам вас ваш всем всех сами тоже только если когда про ещё вот где тем чем можно при потому очень надо без был была после здесь там свой нас него').split(' '));
function keywords(text) {
    return (text.toLowerCase().match(/[\p{L}][\p{L}\p{N}]{2,}/gu) ?? []).filter(word => !ignored.has(word));
}
function frequencies(text) {
    const freq = new Map();
    for (const word of keywords(text))
        freq.set(word, (freq.get(word) ?? 0) + 1);
    return freq;
}
function shorten(text) {
    const sentences = text.split(/(?<=[.!?…])\s+|\n+/u).map(s => s.trim()).filter(Boolean);
    if (sentences.length < 2)
        return 'Для сокращения нужны хотя бы два предложения. Разделите их точками или переносами строк.';
    const freq = frequencies(text);
    // Extract complete sentences, retaining their original order and wording.
    return sentences.map((sentence, index) => {
        const words = new Set(keywords(sentence));
        let score = index === 0 ? 1 : 0;
        for (const w of words)
            score += (freq.get(w) ?? 1) - 1;
        return { sentence, index, score: score / Math.sqrt(words.size || 1) };
    }).sort((a, b) => b.score - a.score).slice(0, Math.min(3, Math.ceil(sentences.length / 3)))
        .sort((a, b) => a.index - b.index).map(s => s.sentence).join(' ');
}
export const offlineTasks = [
    { title: 'Черновик поста', prompt: 'Пост: ' },
    { title: 'Краткое содержание', prompt: 'Сократи: ' },
    { title: 'Хештеги', prompt: 'Хештеги: ' },
    { title: 'Дата и время', prompt: 'Манго, который час?' }
];
export function offlineReply(input) {
    const cleaned = input.trim().replace(/^(?:манго|mango)[\s,!:–—-]+/iu, '');
    // Local dictation often omits punctuation. Match the longest complete
    // instruction first, keeping a colon in the dictated text (e.g. 18:30).
    const spoken = cleaned.match(/^((?:(?:напиши|составь|сделай|подготовь|подбери|предложи|добавь)\s+)?(?:пост|публикацию|анонс|х[еэ]штеги|теги)|сократи(?:\s+текст)?)[ ,]+(?:(?:про|на тему|для|об?)\s+)?(.+)$/iu);
    const separator = cleaned.search(/[:\n]/);
    const command = spoken?.[1] ?? (separator < 0 ? cleaned : cleaned.slice(0, separator));
    const text = (spoken?.[2] ?? (separator < 0 ? '' : cleaned.slice(separator + 1))).trim();
    switch (classify(command)) {
        case 'clock':
            return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'full', timeStyle: 'short' }).format(new Date()) + ' (по времени устройства)';
        case 'post': {
            if (!text)
                return 'Укажите тему и факты после двоеточия. Например, «Пост: Субботняя прогулка. Встречаемся у парка в 10:00».';
            const [heading, ...body] = text.split(/(?<=[.!?…])\s+|\n+/u);
            if (body.length)
                return [heading, body.join(' '), 'Что бы вы добавили? Поделитесь в комментариях.'].join('\n\n');
            return 'Давайте обсудим!\n\n' + heading + '\n\nКакие у вас впечатления? Расскажите в комментариях.';
        }
        case 'short':
            return text ? shorten(text) : 'Вставьте текст после «Сократи: ». Я выберу до трёх ключевых предложений.';
        case 'tags': {
            const tags = [...frequencies(text)].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([word]) => '#' + word);
            return tags.join(' ') || 'Укажите тему или текст. Например, «Хештеги: Велопрогулка по Казани».';
        }
        case 'help':
            return 'Я Манго. В режиме команд распознаю короткие просьбы и работаю по шаблонам. Попробуйте «Пост: …», «Сократи: …», «Хештеги: …» или «Который час?». Для свободного диалога выберите доступную языковую модель.';
    }
}
