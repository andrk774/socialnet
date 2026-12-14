import { fileReceipt, importPlaylist, resume } from "./musicreceipt.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, get, post, upload } from "./api.js";
import { me } from "./session.js";
import { ErrorLine } from "./ui.js";
import { parseMusicPackage, packageFiles, musicIdentity } from "./musicpackage.js";
export function MusicImport({ done }) {
    const [entries, setEntries] = useState([]), [files, setFiles] = useState([]), [selected, setSelected] = useState([]), [busy, setBusy] = useState(false), [error, setError] = useState(null), [results, setResults] = useState([]), [known, setKnown] = useState(new Set()), [reviewed, setReviewed] = useState(false), [skip, setSkip] = useState(true);
    const controller = useRef(null);
    const [paused, setPaused] = useState(false);
    const reviewedUser = useRef(null);
    const running = useRef(false), stopped = useRef(false), mounted = useRef(true), uploaded = useRef(new Map());
    useEffect(() => () => { mounted.current = false; stopped.current = true; controller.current?.abort(); }, []);
    async function read(file) { if (!file)
        return; setReviewed(false); setEntries([]); setSelected([]); try {
        if (file.size > 2e6)
            throw Error('Список больше 2 МБ.');
        const parsed = parseMusicPackage(JSON.parse(await file.text()));
        setEntries(parsed);
        setSelected(parsed.map(t => t.file));
        setError(null);
        setResults([]);
    }
    catch (e) {
        setError(e);
    } }
    async function review() {
        if (running.current)
            return;
        running.current = true;
        setBusy(true);
        setError(null);
        setReviewed(false);
        try {
            const user = me()?.id;
            if (!user)
                throw Error('Войдите в аккаунт.');
            const identities = new Set(), cursors = new Set();
            let before;
            do {
                const p = await get(`/users/${user}/music?limit=50${before ? `&before=${before}` : ''}`);
                if (me()?.id !== user || !mounted.current)
                    throw Error('Аккаунт изменился.');
                p.items.forEach(t => identities.add(musicIdentity(t)));
                before = p.next_cursor;
                if (before && cursors.has(before))
                    throw Error('Не удалось прочитать всю библиотеку.');
                if (before)
                    cursors.add(before);
            } while (before);
            reviewedUser.current = user;
            setKnown(identities);
            setReviewed(true);
        }
        catch (e) {
            if (mounted.current)
                setError(e);
        }
        finally {
            running.current = false;
            if (mounted.current)
                setBusy(false);
        }
    }
    async function run() {
        if (running.current || !reviewed)
            return;
        const user = me()?.id;
        if (!user)
            return;
        if (reviewedUser.current !== user) {
            setReviewed(false);
            setError(Error("Аккаунт изменился. Повторите проверку списка."));
            return;
        }
        running.current = true;
        stopped.current = false;
        setBusy(true);
        setError(null);
        const lines = [], seen = new Set(known), playlists = new Map();
        const check = () => { if (stopped.current || !mounted.current || me()?.id !== user)
            throw Error('Импорт остановлен.'); };
        const signal = (controller.current = new AbortController()).signal;
        const retry = (fn) => resume(fn, check, setPaused, signal);
        try {
            for (const t of entries.filter(t => selected.includes(t.file))) {
                check();
                const label = `${t.artist} — ${t.title}`;
                const { audio, cover } = packageFiles(t, files);
                let tid = '';
                try {
                    if (!audio || audio.size > 50 * 1024 * 1024)
                        throw Error('Аудиофайл отсутствует, неоднозначен или больше 50 МБ.');
                    if (t.cover && (!cover || cover.size > 5 * 1024 * 1024))
                        throw Error('Обложка отсутствует, неоднозначна или больше 5 МБ.');
                    const receipt = await fileReceipt(audio, t.artist, t.title);
                    check();
                    const key = user + ":" + receipt;
                    tid = uploaded.current.get(key) || '';
                    if (!tid && skip && seen.has(musicIdentity(t))) {
                        try {
                            tid = (await retry(() => get("/music/imports/tracks/" + receipt))).id;
                        }
                        catch (e) {
                            if (!(e instanceof ApiError && e.status === 404))
                                throw e;
                        }
                        if (!tid) {
                            lines.push(label + ': пропущено совпадение названия и исполнителя');
                            continue;
                        }
                    }
                    if (!tid) {
                        check();
                        try {
                            const track = await retry(() => upload('/tracks', audio, { title: t.title, artist: t.artist, import_key: receipt }));
                            tid = track.id;
                            uploaded.current.set(key, tid);
                            seen.add(musicIdentity(t));
                        }
                        catch (e) {
                            stopped.current = true;
                            throw Error('Загрузка не подтверждена. Проверьте библиотеку перед повтором: ' + (e instanceof Error ? e.message : 'ошибка сети'));
                        }
                    }
                    check();
                    if (cover)
                        await retry(() => upload(`/tracks/${tid}/cover`, cover));
                    for (const name of new Set(t.playlists)) {
                        check();
                        let id = playlists.get(name);
                        if (!id) {
                            id = await retry(() => importPlaylist('package', name, check));
                            playlists.set(name, id);
                        }
                        check();
                        await retry(() => post(`/playlists/${id}/tracks`, { track_id: tid }));
                    }
                    lines.push(label + ': импортирован' + (cover ? ' с обложкой' : ''));
                }
                catch (e) {
                    lines.push(label + ': ' + (tid ? 'трек сохранён, последующие действия не завершены; ' : '') + (e instanceof Error ? e.message : 'ошибка'));
                }
                finally {
                    if (mounted.current)
                        setResults([...lines]);
                }
                if (stopped.current)
                    break;
            }
        }
        catch (e) {
            if (mounted.current)
                setError(e);
        }
        finally {
            running.current = false;
            if (mounted.current) {
                setBusy(false);
                setReviewed(false);
                setKnown(seen);
                if (me()?.id === user)
                    done();
            }
        }
    }
    function report() { const url = URL.createObjectURL(new Blob([JSON.stringify({ date: new Date().toISOString(), results }, null, 2)], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = 'music-import-report.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
    const nextHint = !entries.length ? 'Выберите metadata.json со списком треков.' : !files.length ? 'Добавьте аудиофайлы и обложки из распакованной папки.' : !reviewed ? 'Проверьте файлы и совпадения перед переносом.' : !selected.length ? 'Отметьте хотя бы один трек для переноса.' : 'Всё готово. Перенесите выбранные треки в свою музыку.';
    return h("details", { class: "music-panel music-file-import" },
        h("summary", null,
            h("span", null, "\u0418\u043C\u043F\u043E\u0440\u0442 \u043C\u0443\u0437\u044B\u043A\u0438 \u0438 \u043E\u0431\u043B\u043E\u0436\u0435\u043A \u0438\u0437 \u0444\u0430\u0439\u043B\u043E\u0432"),
            h("span", { class: "import-chevron", "aria-hidden": "true" }, "\u2304")),
        h("div", { class: "import-content" },
            h("p", { class: "import-intro" }, "\u041F\u0435\u0440\u0435\u043D\u0435\u0441\u0438\u0442\u0435 \u0430\u0443\u0434\u0438\u043E, \u043E\u0431\u043B\u043E\u0436\u043A\u0438 \u0438 \u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442\u044B \u0432 \u0441\u0432\u043E\u044E \u043C\u0435\u0434\u0438\u0430\u0442\u0435\u043A\u0443. \u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0440\u0430\u0441\u043F\u0430\u043A\u0443\u0439\u0442\u0435 ZIP \u0441 \u043C\u0443\u0437\u044B\u043A\u043E\u0439."),
            h("section", { class: "import-step" },
                h("h3", null,
                    h("span", { class: "import-step-number" }, "1"),
                    "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0444\u0430\u0439\u043B\u044B"),
                h("div", { class: "import-file-grid" },
                    h("label", { class: "import-file-field" },
                        "\u0421\u043F\u0438\u0441\u043E\u043A JSON",
                        h("input", { disabled: busy, type: "file", accept: ".json,application/json", onChange: e => void read(e.currentTarget.files?.[0]) }),
                        h("small", null, "\u0424\u0430\u0439\u043B metadata.json \u0441 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u044F\u043C\u0438 \u043F\u0435\u0441\u0435\u043D \u0438 \u0438\u0441\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u044F\u043C\u0438")),
                    h("label", { class: "import-file-field" },
                        "\u0410\u0443\u0434\u0438\u043E\u0444\u0430\u0439\u043B\u044B \u0438 \u043E\u0431\u043B\u043E\u0436\u043A\u0438",
                        h("input", { disabled: busy, type: "file", multiple: true, accept: ".mp3,.ogg,.flac,.wav,.m4a,.aac,.jpg,.jpeg,.png,.gif", onChange: e => { setFiles(Array.from(e.currentTarget.files || [])); setReviewed(false); } }),
                        h("small", null, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0430\u0443\u0434\u0438\u043E \u0438 \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u044F \u0438\u0437 \u0442\u043E\u0439 \u0436\u0435 \u043F\u0430\u043F\u043A\u0438"))),
                h("div", { class: "import-stats", "aria-live": "polite" },
                    h("span", null,
                        "\u0422\u0440\u0435\u043A\u043E\u0432 ",
                        h("b", null, entries.length)),
                    h("span", null,
                        "\u0424\u0430\u0439\u043B\u043E\u0432 ",
                        h("b", null, files.length)),
                    h("span", null,
                        "\u0412\u044B\u0431\u0440\u0430\u043D\u043E ",
                        h("b", null, selected.length)))),
            h("section", { class: "import-step" },
                h("h3", null,
                    h("span", { class: "import-step-number" }, "2"),
                    "\u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0441\u043F\u0438\u0441\u043E\u043A"),
                h("label", { class: "import-checkbox" },
                    h("input", { type: "checkbox", disabled: busy, checked: skip, onChange: e => setSkip(e.currentTarget.checked) }),
                    h("span", null, "\u041F\u0440\u043E\u043F\u0443\u0441\u043A\u0430\u0442\u044C \u0441\u043E\u0432\u043F\u0430\u0434\u0435\u043D\u0438\u044F \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u044F \u0438 \u0438\u0441\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u044F")),
                h("p", { class: "import-note" }, "\u0421\u043E\u0432\u043F\u0430\u0434\u0435\u043D\u0438\u0435 \u043C\u043E\u0436\u0435\u0442 \u0431\u044B\u0442\u044C \u0434\u0440\u0443\u0433\u043E\u0439 \u0432\u0435\u0440\u0441\u0438\u0435\u0439 \u043F\u0435\u0441\u043D\u0438. \u0414\u043E \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u0438\u044F \u0444\u0430\u0439\u043B\u044B \u043D\u0435 \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u044F\u044E\u0442\u0441\u044F."),
                h("div", { class: "import-actions" },
                    h("button", { class: "import-button import-secondary", disabled: busy || !entries.length || !files.length, onClick: review }, "\u041F\u0440\u043E\u0432\u0435\u0440\u0438\u0442\u044C \u0444\u0430\u0439\u043B\u044B \u0438 \u0441\u043E\u0432\u043F\u0430\u0434\u0435\u043D\u0438\u044F"),
                    reviewed && h("span", { class: "import-reviewed", role: "status" }, "\u0421\u043F\u0438\u0441\u043E\u043A \u043F\u0440\u043E\u0432\u0435\u0440\u0435\u043D")),
                entries.length > 0 && h("div", { class: "import-selection" },
                    h("span", null, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0442\u0440\u0435\u043A\u0438 \u0434\u043B\u044F \u043F\u0435\u0440\u0435\u043D\u043E\u0441\u0430"),
                    h("div", { class: "import-actions" },
                        h("button", { class: "import-button import-quiet", disabled: busy || selected.length === entries.length, onClick: () => setSelected(entries.map(t => t.file)) }, "\u0412\u044B\u0431\u0440\u0430\u0442\u044C \u0432\u0441\u0435"),
                        h("button", { class: "import-button import-quiet", disabled: busy || !selected.length, onClick: () => setSelected([]) }, "\u0421\u043D\u044F\u0442\u044C \u0432\u044B\u0431\u043E\u0440"))),
                h("ul", { class: "import-track-list" }, entries.map(t => { const { audio, cover } = packageFiles(t, files); return h("li", { key: t.file },
                    h("label", { class: "import-checkbox" },
                        h("input", { disabled: busy, type: "checkbox", checked: selected.includes(t.file), onChange: e => { const checked = e.currentTarget.checked; setSelected(old => checked ? [...old, t.file] : old.filter(f => f !== t.file)); } }),
                        h("span", null,
                            t.artist,
                            " \u2014 ",
                            t.title)),
                    h("small", null,
                        audio ? `Аудио: ${(audio.size / 1048576).toFixed(1)} МБ` : 'Нет однозначного аудиофайла',
                        " \u00B7 ",
                        t.cover ? (cover ? 'Обложка найдена' : 'Обложка отсутствует или имя неоднозначно') : 'Без отдельной обложки',
                        reviewed && known.has(musicIdentity(t)) ? ' · Возможно, уже есть в библиотеке' : '')); }))),
            h("section", { class: "import-step import-finish" },
                h("h3", null,
                    h("span", { class: "import-step-number" }, "3"),
                    "\u041F\u0435\u0440\u0435\u043D\u0435\u0441\u0438\u0442\u0435 \u0432 SocialNet"),
                h("p", { class: "import-note", id: "music-import-next", role: "status" }, busy ? 'Выполняется операция. Дождитесь результата или остановите перенос.' : nextHint),
                h("div", { class: "import-actions" },
                    h("button", { class: "import-button import-primary", "aria-describedby": "music-import-next", disabled: busy || !reviewed || !selected.length, onClick: run }, paused ? 'Ожидаем подключения…' : busy ? 'Выполняется…' : 'Импортировать выбранные'),
                    busy && h("button", { class: "import-button import-secondary", onClick: () => { stopped.current = true; controller.current?.abort(); } }, "\u041E\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u044C \u043F\u043E\u0441\u043B\u0435 \u0442\u0435\u043A\u0443\u0449\u0435\u0433\u043E \u0437\u0430\u043F\u0440\u043E\u0441\u0430")),
                h("small", null, "\u041E\u0431\u043B\u043E\u0436\u043A\u0438 \u043F\u0440\u0438\u043A\u0440\u0435\u043F\u043B\u044F\u044E\u0442\u0441\u044F \u043A \u0442\u0440\u0435\u043A\u0430\u043C. \u041F\u043E\u0432\u0442\u043E\u0440 \u043F\u0440\u043E\u0434\u043E\u043B\u0436\u0430\u0435\u0442 \u0438\u043C\u043F\u043E\u0440\u0442 \u0432 \u0442\u043E\u0442 \u0436\u0435 \u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442.")),
            h(ErrorLine, { error: error }),
            results.length > 0 && h("section", { class: "import-results" },
                h("h3", null, "\u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442 \u043F\u0435\u0440\u0435\u043D\u043E\u0441\u0430"),
                h("ul", null, results.map((line, i) => h("li", { key: i }, line))),
                h("button", { class: "import-button import-secondary", onClick: report }, "\u0421\u043A\u0430\u0447\u0430\u0442\u044C \u043E\u0442\u0447\u0451\u0442"))));
}
