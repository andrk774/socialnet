import { h } from '../vendor/preact/index.js';
import { useEffect, useRef, useState } from '../vendor/preact/hooks.js';
import { installed } from './ai-device.js';
import { barcodeScanner, describePhoto } from './ai-photo.js';
export function PhotoPanel({ vision }) {
    const [file, setFile] = useState(), [preview, setPreview] = useState('');
    const [busy, setBusy] = useState(false), [result, setResult] = useState(''), [error, setError] = useState('');
    const request = useRef();
    const model = installed(vision), scan = !!barcodeScanner();
    useEffect(() => {
        if (!file) {
            setPreview('');
            return;
        }
        const url = URL.createObjectURL(file);
        setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [file]);
    useEffect(() => () => request.current?.abort(), []);
    function cancel() {
        request.current?.abort();
        request.current = undefined;
        setBusy(false);
    }
    function select(next) {
        cancel();
        setError('');
        setResult('');
        setFile(undefined);
        if (next) {
            if (!model && !scan && next.type !== 'image/jpeg') {
                setError('Для проверки геометки выберите JPEG.');
                return;
            }
            if (!['image/jpeg', 'image/png', 'image/webp'].includes(next.type) || !next.size || next.size > 10 * 1024 * 1024) {
                setError('Выберите JPEG, PNG или WebP до 10 МБ.');
                return;
            }
            setFile(next);
        }
    }
    async function analyze(mode) {
        if (!file || request.current)
            return;
        const task = new AbortController();
        request.current = task;
        setBusy(true);
        setResult('');
        setError('');
        try {
            const text = await describePhoto(file, mode, vision, task.signal);
            if (!task.signal.aborted)
                setResult(text);
        }
        catch {
            if (!task.signal.aborted)
                setError('Не удалось прочитать снимок. Попробуйте другой файл.');
        }
        finally {
            if (task === request.current) {
                request.current = undefined;
                setBusy(false);
            }
        }
    }
    return h("details", { class: "ai-device-photo" },
        h("summary", null, "\u0420\u0430\u0441\u043F\u043E\u0437\u043D\u0430\u0442\u044C \u0444\u043E\u0442\u043E"),
        h("p", null, model ? 'Модель браузера определяет предметы и известные места.' + (vision === 'en' ? ' Ответ будет на английском.' : '') : 'Модель зрения недоступна. Можно проверить геометку JPEG' + (scan ? ' и прочитать QR- или штрихкод.' : '.')),
        h("p", null, "\u0421\u043D\u0438\u043C\u043E\u043A \u043E\u0441\u0442\u0430\u0451\u0442\u0441\u044F \u043D\u0430 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435. \u041F\u0440\u0438 \u043F\u043E\u0438\u0441\u043A\u0435 \u043C\u0435\u0441\u0442\u0430 \u041C\u0430\u043D\u0433\u043E \u0442\u0430\u043A\u0436\u0435 \u043F\u0440\u043E\u0432\u0435\u0440\u0438\u0442 \u0433\u0435\u043E\u043C\u0435\u0442\u043A\u0443 JPEG \u043F\u043E \u043D\u0435\u0431\u043E\u043B\u044C\u0448\u043E\u043C\u0443 \u0441\u043F\u0438\u0441\u043A\u0443 \u043E\u0440\u0438\u0435\u043D\u0442\u0438\u0440\u043E\u0432."),
        h("label", null,
            model || scan ? 'Фото' : 'JPEG',
            " \u0434\u043E 10 \u041C\u0411",
            h("input", { type: "file", accept: model || scan ? 'image/jpeg,image/png,image/webp' : 'image/jpeg', onChange: e => { const chosen = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (chosen)
                    select(chosen); } })),
        preview && h("div", { class: "ai-device-actions" },
            h("img", { src: preview, alt: "\u0412\u044B\u0431\u0440\u0430\u043D\u043D\u043E\u0435 \u0444\u043E\u0442\u043E" }),
            (model || scan) && h("button", { type: "button", disabled: busy, onClick: () => void analyze('objects') }, model ? 'Предметы в кадре' : 'Прочитать код'),
            h("button", { type: "button", disabled: busy || (!model && file?.type !== 'image/jpeg'), onClick: () => void analyze('landmark') }, model ? 'Место и достопримечательность' : 'Проверить геометку'),
            h("button", { type: "button", onClick: () => select() }, busy ? 'Отменить и убрать' : 'Убрать фото')),
        busy && h("p", { role: "status" }, "\u0410\u043D\u0430\u043B\u0438\u0437\u0438\u0440\u0443\u044E \u0441\u043D\u0438\u043C\u043E\u043A\u2026"),
        error && h("p", { role: "alert" }, error),
        result && h("p", { class: "ai-device-result", role: "status", dir: "auto" }, result));
}
