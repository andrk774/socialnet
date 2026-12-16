import { h } from '../vendor/preact/index.js';
import { useEffect, useRef, useState } from '../vendor/preact/hooks.js';
function speechInput() {
    const api = window;
    const factory = api.SpeechRecognition ?? api.webkitSpeechRecognition;
    // Older Web Speech providers may stream audio for remote transcription.
    if (factory?.available && 'processLocally' in factory.prototype)
        return factory;
    return undefined;
}
export function MangoVoice({ busy, locked, lock, append, answer, language }) {
    const [voice, setVoice] = useState(), [canListen, setCanListen] = useState(false);
    const [reading, setReading] = useState(false), [problem, setProblem] = useState('');
    const mic = useRef(), audio = useRef();
    function stopReading() {
        if (audio.current) {
            audio.current = undefined;
            window.speechSynthesis.cancel();
            setReading(false);
        }
    }
    function stopListening() {
        const current = mic.current;
        mic.current = undefined;
        current?.abort();
        lock(false);
    }
    useEffect(() => {
        let alive = true;
        const speech = window.speechSynthesis;
        const refresh = () => setVoice(speech?.getVoices().find(item => item.localService && item.lang.toLowerCase().startsWith(language.slice(0, 2))));
        refresh();
        speech?.addEventListener('voiceschanged', refresh);
        void Promise.resolve().then(() => speechInput()?.available({ langs: [language], processLocally: true })).then(state => {
            if (alive)
                setCanListen(state === 'available');
        }).catch(() => { });
        function hide() { if (document.hidden) {
            stopReading();
            stopListening();
        } }
        document.addEventListener('visibilitychange', hide);
        return () => {
            alive = false;
            document.removeEventListener('visibilitychange', hide);
            speech?.removeEventListener('voiceschanged', refresh);
            stopReading();
            stopListening();
        };
    }, [language]);
    useEffect(() => { stopReading(); setProblem(''); }, [answer, busy]);
    function read() {
        if (reading) {
            stopReading();
            return;
        }
        if (!voice || !answer)
            return;
        const item = new SpeechSynthesisUtterance(answer);
        audio.current = item;
        item.voice = voice;
        item.lang = voice.lang;
        item.onend = () => { if (item === audio.current) {
            audio.current = undefined;
            setReading(false);
        } };
        const failed = () => { if (item === audio.current) {
            audio.current = undefined;
            setReading(false);
            setProblem('Не удалось озвучить ответ на устройстве.');
        } };
        item.onerror = failed;
        setReading(true);
        setProblem('');
        try {
            window.speechSynthesis.speak(item);
        }
        catch {
            failed();
        }
    }
    function listen() {
        if (mic.current) {
            stopListening();
            return;
        }
        const Input = speechInput();
        if (!Input || !canListen || busy)
            return;
        setProblem('');
        stopReading();
        try {
            const current = new Input();
            current.processLocally = true;
            if (current.processLocally !== true)
                throw new Error();
            mic.current = current;
            current.lang = language;
            current.onresult = e => {
                if (current !== mic.current)
                    return;
                const text = e.results[0]?.[0]?.transcript?.trim();
                if (text)
                    append(text);
                else
                    setProblem('Речь не распознана. Попробуйте ещё раз.');
                stopListening();
            };
            current.onend = () => { if (current === mic.current) {
                mic.current = undefined;
                lock(false);
            } };
            current.onerror = e => {
                if (current !== mic.current)
                    return;
                setProblem(e.error === 'not-allowed' ? 'Разрешите доступ к микрофону в настройках браузера.' : 'Речь не распознана. Проверьте языковой пакет и микрофон.');
                current.onend();
            };
            lock(true);
            current.start();
        }
        catch {
            stopListening();
            setProblem('Не удалось включить локальный голосовой ввод.');
        }
    }
    if (!voice && !canListen)
        return h("details", { class: "ai-device-voice-info" },
            h("summary", null, "\u0413\u043E\u043B\u043E\u0441 \u041C\u0430\u043D\u0433\u043E"),
            h("small", null, "\u0412 \u044D\u0442\u043E\u043C \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0435 \u043D\u0435\u0442 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u043E\u0439 \u0430\u0432\u0442\u043E\u043D\u043E\u043C\u043D\u043E\u0439 \u0434\u0438\u043A\u0442\u043E\u0432\u043A\u0438 \u0438 \u043E\u0437\u0432\u0443\u0447\u0438\u0432\u0430\u043D\u0438\u044F \u0434\u043B\u044F \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u043E\u0433\u043E \u044F\u0437\u044B\u043A\u0430. \u041C\u0430\u043D\u0433\u043E \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442 \u0442\u043E\u043B\u044C\u043A\u043E \u043B\u043E\u043A\u0430\u043B\u044C\u043D\u044B\u0435 \u0433\u043E\u043B\u043E\u0441\u0430 \u0438 \u044F\u0437\u044B\u043A\u043E\u0432\u044B\u0435 \u043F\u0430\u043A\u0435\u0442\u044B."));
    return h("div", { class: "ai-device-voice" },
        canListen && h("button", { type: "button", "aria-pressed": locked, onClick: listen, disabled: busy }, locked ? 'Отменить запись' : 'Надиктовать'),
        voice && answer && h("button", { type: "button", "aria-pressed": reading, onClick: read, disabled: busy || locked }, reading ? 'Остановить чтение' : 'Озвучить ответ'),
        h("small", { role: "status" },
            locked ? 'Слушаю… Текст появится в черновике.' : canListen ? 'Голосовой ввод на устройстве. Отправка вручную.' : 'Автономная диктовка недоступна.',
            !voice && ' Локального голоса для чтения нет.'),
        problem && h("small", { role: "alert" }, problem));
}
