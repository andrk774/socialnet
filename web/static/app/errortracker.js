import { h } from '../vendor/preact/index.js';
import { useState } from '../vendor/preact/hooks.js';
import { get, post, signedIn } from './api.js';
import { ErrorLine, useLoad } from './ui.js';
import { can } from './session.js';
// Collect code locations only. Exception messages, URLs with parameters,
// document contents and account information never enter the event payload.
export function installErrorCapture() {
    let budget = 5, lastReset = Date.now();
    const send = (error, fallback = 'Error') => {
        if (!signedIn())
            return;
        if (Date.now() - lastReset > 60000) {
            budget = 5;
            lastReset = Date.now();
        }
        if (budget-- <= 0)
            return;
        const e = error instanceof Error ? error : null, names = ['Error', 'TypeError', 'ReferenceError', 'SyntaxError', 'RangeError', 'URIError'];
        const type = e && names.includes(e.name) ? e.name : fallback;
        const frames = [];
        for (const line of (e?.stack ?? '').split('\n')) {
            const match = line.match(/(https?:\/\/[^\s)]+):(\d+):(\d+)\)?$/);
            if (!match)
                continue;
            try {
                const url = new URL(match[1]);
                if (url.origin === location.origin && /^\/static\/app\/[a-zA-Z0-9_-]{1,80}\.js$/.test(url.pathname))
                    frames.push(`${url.pathname}:${match[2]}:${match[3]}`);
            }
            catch { }
        }
        const first = location.pathname.split('/')[1], component = first === '' ? 'feed' : first === 'im' ? 'messages' : ['videos', 'clips'].includes(first) ? 'video' : ['music', 'booking', 'workflows'].includes(first) ? first : 'other';
        void post('/error-events', { type, component, frames: frames.slice(0, 12) }).catch(() => { });
    };
    window.addEventListener('error', event => { if (event.error)
        send(event.error); });
    window.addEventListener('unhandledrejection', event => send(event.reason, 'UnhandledRejection'));
}
export function ErrorTrackerPage() {
    const load = useLoad(() => get('/error-groups'), []), [error, setError] = useState(null), [busy, setBusy] = useState('');
    return h("section", { class: "discover" },
        h("header", { class: "discover-hero" },
            h("div", null,
                h("span", { class: "discover-eyebrow" }, "MANGO ERROR TRACKER"),
                h("h1", null, "\u041E\u0448\u0438\u0431\u043A\u0438 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F"),
                h("p", null, "\u0421\u0431\u043E\u0438 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0451\u043D\u043D\u044B\u0445 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0439, Android \u0438 \u0444\u043E\u043D\u043E\u0432\u044B\u0445 \u0437\u0430\u0434\u0430\u0447 \u0441\u0433\u0440\u0443\u043F\u043F\u0438\u0440\u043E\u0432\u0430\u043D\u044B \u043F\u043E \u043C\u0435\u0441\u0442\u0443 \u0432\u043E\u0437\u043D\u0438\u043A\u043D\u043E\u0432\u0435\u043D\u0438\u044F. \u041F\u043E\u0432\u0442\u043E\u0440\u043D\u043E\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0435 \u043E\u0442\u043A\u0440\u044B\u0432\u0430\u0435\u0442 \u0440\u0435\u0448\u0451\u043D\u043D\u0443\u044E \u0433\u0440\u0443\u043F\u043F\u0443."))),
        h(ErrorLine, { error: error ?? load.error }),
        h("button", { onClick: load.reload }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C"),
        load.data?.items.length === 0 && h("p", null, "\u0421\u043E\u0431\u0440\u0430\u043D\u043D\u044B\u0445 \u043E\u0448\u0438\u0431\u043E\u043A \u043F\u043E\u043A\u0430 \u043D\u0435\u0442."),
        h("div", { class: "discover-grid" }, load.data?.items.map(g => h("article", { class: "discover-card", key: g.fingerprint },
            h("div", { class: "discover-card-body" },
                h("h2", null, g.exception_type),
                h("p", null,
                    g.product,
                    " \u00B7 ",
                    g.source,
                    " \u00B7 ",
                    g.component),
                h("p", null,
                    g.occurrences,
                    " \u0441\u043E\u0431\u044B\u0442\u0438\u0439 \u00B7 ",
                    g.resolved_at ? 'Решено' : 'Открыто'),
                h("p", null,
                    "\u041F\u043E\u0441\u043B\u0435\u0434\u043D\u0435\u0435: ",
                    new Date(g.last_seen).toLocaleString()),
                h("details", null,
                    h("summary", null, "\u041C\u0435\u0441\u0442\u0430 \u0432 \u043A\u043E\u0434\u0435"),
                    h("pre", { style: "white-space:pre-wrap;overflow-wrap:anywhere" }, g.frames.join('\n'))),
                !g.resolved_at && can('system.manage') && h("button", { disabled: !!busy, onClick: async () => { setBusy(g.fingerprint); try {
                        await post('/error-groups/' + g.fingerprint + '/resolve');
                        load.reload();
                    }
                    catch (e) {
                        setError(e);
                    }
                    finally {
                        setBusy('');
                    } } }, "\u041E\u0442\u043C\u0435\u0442\u0438\u0442\u044C \u0440\u0435\u0448\u0451\u043D\u043D\u043E\u0439"))))));
}
