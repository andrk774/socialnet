import { h, Fragment } from '../vendor/preact/index.js';
import { useEffect, useState } from '../vendor/preact/hooks.js';
import { get, post } from './api.js';
import { translate as t, useLocale } from './i18n.js';
import { ErrorLine } from './ui.js';
const when = (s) => `${new Date(s.starts_at).toLocaleString()} — ${new Date(s.ends_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
import { calendarEvent } from "./calendar-event.js";
function downloadEvent(booking) {
    const file = new Blob([calendarEvent(booking, location.hostname)], { type: "text/calendar;charset=utf-8" });
    const link = document.createElement("a");
    link.download = "socialnet-" + booking.id + ".ics";
    link.href = URL.createObjectURL(file);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
export function BookingPage({ myId }) {
    const [data, setData] = useState(null), [tab, setTab] = useState('slots'), [error, setError] = useState(null), [busy, setBusy] = useState(false), [notice, setNotice] = useState('');
    useLocale();
    const [frequency, setFrequency] = useState("");
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const load = () => get('/booking').then(setData);
    useEffect(() => { let live = true; get('/booking').then(x => { if (live)
        setData(x); }, e => { if (live)
        setError(e); }); return () => { live = false; }; }, []);
    const act = async (path, body) => { if (busy)
        return; setBusy(true); setError(null); setNotice(''); try {
        const result = await post(path, body);
        await load();
        setNotice(result?.ids ? t('booking.created', { count: result.ids.length }) : t('booking.saved'));
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } };
    return h("section", { class: "discover" },
        h("header", { class: "discover-hero" },
            h("div", null,
                h("span", { class: "discover-eyebrow" }, "MANGO BOOKING"),
                h("h1", null, "\u0417\u0430\u043F\u0438\u0441\u044C \u0438 \u0440\u0430\u0441\u043F\u0438\u0441\u0430\u043D\u0438\u0435"),
                h("p", null, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0441\u0432\u043E\u0431\u043E\u0434\u043D\u043E\u0435 \u0432\u0440\u0435\u043C\u044F \u0438\u043B\u0438 \u043E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 \u0441\u0432\u043E\u0438 \u0447\u0430\u0441\u044B \u0434\u043B\u044F \u0437\u0430\u043F\u0438\u0441\u0438. \u0412\u0440\u0435\u043C\u044F \u043F\u043E\u043A\u0430\u0437\u0430\u043D\u043E \u0432 \u0432\u0430\u0448\u0435\u043C \u0447\u0430\u0441\u043E\u0432\u043E\u043C \u043F\u043E\u044F\u0441\u0435."))),
        h("nav", { "aria-label": "\u0417\u0430\u043F\u0438\u0441\u044C" }, [['slots', 'Свободное время'], ['bookings', 'Мои записи'], ['schedule', 'Моё расписание']].map(([id, label]) => h("button", { class: tab === id ? 'primary' : 'ghost', "aria-pressed": tab === id, onClick: () => setTab(id) }, label))),
        h(ErrorLine, { error: error }),
        h("p", { role: "status" }, notice),
        !data ? h("p", null, "\u0417\u0430\u0433\u0440\u0443\u0437\u043A\u0430\u2026") : h(Fragment, null,
            tab === 'schedule' && h("form", { class: "discover-editor", onSubmit: e => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    const start = new Date(String(f.get('start'))), end = new Date(String(f.get('end')));
                    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start >= end) {
                        setNotice(t('booking.invalid'));
                        return;
                    }
                    const recurrence = frequency ? { frequency, count: Number(f.get('count')), time_zone: zone } : undefined;
                    void act('/booking/slots', { title: f.get('title'), starts_at: start.toISOString(), ends_at: end.toISOString(), recurrence });
                } },
                h("fieldset", { disabled: busy },
                    h("label", null,
                        t("booking.title"),
                        h("input", { name: "title", required: true, maxLength: 160 })),
                    h("label", null,
                        t("booking.start"),
                        h("input", { name: "start", type: "datetime-local", required: true })),
                    h("label", null,
                        t("booking.end"),
                        h("input", { name: "end", type: "datetime-local", required: true })),
                    h("label", null,
                        t("booking.repeat"),
                        h("select", { name: "frequency", value: frequency, onChange: e => setFrequency(e.target.value) },
                            h("option", { value: "" }, t("booking.once")),
                            h("option", { value: "daily" }, t("booking.daily")),
                            h("option", { value: "weekly" }, t("booking.weekly")))),
                    frequency && h(Fragment, null,
                        h("label", null,
                            t("booking.count"),
                            h("input", { name: "count", type: "number", min: 2, max: 26, step: 1, required: true, defaultValue: "4" })),
                        h("p", null, t("booking.seriesHint", { zone }))),
                    h("p", null, t("booking.hint")),
                    h("button", { type: "submit", class: "primary" }, t(frequency ? "booking.publishSeries" : "booking.publish")))),
            h("div", { class: "discover-grid" }, tab === 'bookings' ? data.bookings.map(b => h("article", { class: "discover-card", key: b.id },
                h("div", { class: "discover-card-body" },
                    h("h2", null, b.title),
                    h("p", null, when(b)),
                    h("p", null, b.owner_id === myId ? 'Гость: ' + b.guest_name : 'Организатор: ' + b.owner_name),
                    b.note && h("p", null, b.note),
                    h("p", null, b.status === 'booked' ? 'Подтверждена' : 'Отменена'),
                    b.status === 'booked' && (b.owner_id === myId || b.guest_id === myId) && h("button", { class: "ghost", onClick: () => downloadEvent(b) }, "\u0412 \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044C (.ics)"),
                    b.status === 'booked' && h("button", { disabled: busy, onClick: () => void act('/booking/' + b.id + '/cancel') }, "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C \u0437\u0430\u043F\u0438\u0441\u044C")))) : (tab === 'schedule' ? data.schedule : data.slots).map(s => h("article", { class: "discover-card", key: s.id },
                h("div", { class: "discover-card-body" },
                    h("h2", null, s.title),
                    h("p", null, when(s)),
                    s.username && h("p", null, s.username),
                    tab === 'schedule' ? h(Fragment, null,
                        h("p", null, s.closed ? 'Закрыто' : s.booking_id ? 'Занято' : 'Свободно'),
                        !s.closed && h("button", { disabled: busy, onClick: () => void act('/booking/slots/' + s.id + '/close') }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u0438\u043D\u0442\u0435\u0440\u0432\u0430\u043B \u0438 \u043E\u0442\u043C\u0435\u043D\u0438\u0442\u044C \u0437\u0430\u043F\u0438\u0441\u044C")) : s.owner_id === myId ? h("p", null, "\u0412\u0430\u0448 \u0438\u043D\u0442\u0435\u0440\u0432\u0430\u043B") : h("button", { class: "primary", disabled: busy, onClick: () => void act('/booking/slots/' + s.id + '/reserve', { note: '' }) }, "\u0417\u0430\u043F\u0438\u0441\u0430\u0442\u044C\u0441\u044F"))))),
            (tab === 'slots' ? data.slots : tab === 'schedule' ? data.schedule : data.bookings).length === 0 && h("p", null, "\u041F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0437\u0430\u043F\u0438\u0441\u0435\u0439.")));
}
