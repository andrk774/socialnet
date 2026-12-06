import { h, Fragment } from '../vendor/preact/index.js';
import { useEffect, useState } from '../vendor/preact/hooks.js';
import { get, put } from './api.js';
import { ErrorLine } from './ui.js';
const reasons = { not_configured: 'Android-сервер ещё не подключён.', unreachable: 'Не удалось проверить Android-сервер. Проверьте подключение и повторите попытку.', device_unavailable: 'На Android-сервере недоступен /dev/kvm.', permission_denied: 'У Android-сервера нет доступа к KVM.', api_unavailable: 'KVM не поддерживает необходимый API.', vm_creation_denied: 'KVM не разрешает создание виртуальной машины.', linux_required: 'Для Android-сервера требуется Linux с KVM.', runtime_unavailable: 'KVM доступен, но среда запуска Android не готова.' };
export function AndroidRuntimePanel() {
    const [data, setData] = useState(), [error, setError] = useState(null), [busy, setBusy] = useState(false), [saved, setSaved] = useState(false);
    async function check() { setBusy(true); setError(null); setSaved(false); setData(undefined); try {
        setData(await get('/admin/android-runtime'));
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    useEffect(() => { void check(); }, []);
    async function save() { if (!data)
        return; setBusy(true); setError(null); setSaved(false); try {
        await put('/admin/android-runtime', { enabled: data.enabled, root_enabled: data.enabled && data.root_enabled });
        setSaved(true);
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    return h("section", { class: "music-panel", "aria-label": "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0430 Android" },
        h("h2", null, "Android-\u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F"),
        h("p", null, "\u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 \u0432\u0438\u0440\u0442\u0443\u0430\u043B\u0438\u0437\u0430\u0446\u0438\u0438 \u0438 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0430 \u0437\u0430\u043F\u0443\u0441\u043A\u0430 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0439 \u0432\u043D\u0443\u0442\u0440\u0438 SocialNet."),
        h(ErrorLine, { error: error }),
        h("button", { type: "button", disabled: busy, onClick: check }, busy ? 'Проверяем…' : 'Проверить KVM и подключение'),
        data && h(Fragment, null,
            h("p", { role: "status" }, data.ready ? 'KVM и Android-сервер готовы к запуску.' : reasons[data.status] || 'Проверка KVM не пройдена.'),
            !data.configured && h("p", { class: "muted" }, "\u041F\u043E\u0434\u043A\u043B\u044E\u0447\u0438\u0442\u0435 \u0441\u0435\u0440\u0432\u0435\u0440 \u0447\u0435\u0440\u0435\u0437 ANDROID_RUNTIME_URL, ANDROID_RUNTIME_KEY \u0438 ANDROID_RUNTIME_APP_IDS. \u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 \u043E\u0442\u043D\u043E\u0441\u0438\u0442\u0441\u044F \u043A \u0441\u0435\u0440\u0432\u0435\u0440\u0443, \u043A\u043E\u0442\u043E\u0440\u044B\u0439 \u0431\u0443\u0434\u0435\u0442 \u0437\u0430\u043F\u0443\u0441\u043A\u0430\u0442\u044C Android."),
            !data.ready && h("p", { class: "muted" },
                "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0437\u0430\u043F\u0443\u0441\u043A\u0430 \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F \u043F\u043E\u0441\u043B\u0435 \u0443\u0441\u043F\u0435\u0448\u043D\u043E\u0439 \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0438. \u041B\u043E\u043A\u0430\u043B\u044C\u043D\u0430\u044F \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 \u043F\u0440\u043E\u0446\u0435\u0441\u0441\u0430 SocialNet: ",
                data.local_kvm.available ? 'KVM доступен' : 'KVM недоступен; это не определяет возможности отдельного Android-сервера',
                "."),
            data.ready && h("fieldset", { disabled: busy, style: "display:grid;gap:14px;border:0;padding:16px 0;min-width:0" },
                h("label", null,
                    h("input", { type: "checkbox", checked: data.enabled, onChange: e => { setData({ ...data, enabled: e.currentTarget.checked, root_enabled: e.currentTarget.checked && data.root_enabled }); setSaved(false); } }),
                    " \u0417\u0430\u043F\u0443\u0441\u043A Android-\u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0439"),
                h("label", null,
                    h("input", { type: "checkbox", disabled: !data.enabled || !data.root_supported, checked: data.root_enabled, onChange: e => { setData({ ...data, root_enabled: e.currentTarget.checked }); setSaved(false); } }),
                    " Root \u0432\u043D\u0443\u0442\u0440\u0438 Android \u0434\u043B\u044F \u0432\u0441\u0435\u0445 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u0435\u0439"),
                h("p", { class: "muted" }, data.root_supported ? 'Каждый пользователь сможет выбрать обычный запуск или root в своей Android-сессии. Это не предоставляет права администратора SocialNet или сервера.' : 'Для режима root добавьте подготовленный root_image в конфигурацию Android-сервера.'),
                h("p", null,
                    "\u041E\u0434\u043D\u043E\u0432\u0440\u0435\u043C\u0435\u043D\u043D\u043E \u0440\u0430\u0431\u043E\u0442\u0430\u044E\u0449\u0438\u0445 \u0441\u0435\u0441\u0441\u0438\u0439: ",
                    data.max_sessions,
                    ". \u0418\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u0435 root-\u0440\u0435\u0436\u0438\u043C\u0430 \u043F\u0440\u0438\u043C\u0435\u043D\u044F\u0435\u0442\u0441\u044F \u043A \u043D\u043E\u0432\u044B\u043C \u0441\u0435\u0441\u0441\u0438\u044F\u043C."),
                h("button", { type: "button", class: "primary", onClick: save }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 Android")),
            saved && h("p", { role: "status" }, "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 Android \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u044B.")));
}
