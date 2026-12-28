// Local, opt-in history. Nothing here uploads events. The three account panels
// use the same authenticated reads as Settings, Statistics and Search.
const DAY = 86_400_000;
const MAX = 1500;
const areas = {
    feed: "Лента", clips: "Клипы", videos: "Видео", music: "Музыка", posts: "Записи", profile: "Профили",
    communities: "Сообщества", photos: "Фото", search: "Поиск", articles: "Статьи", stories: "Истории", other: "Другое"
};
const labels = {
    visit: "Переход", time: "Время в приложении", clip: "Клип", video: "Видео", music: "Трек",
    view: "Показ записи", reaction: "Реакция", comment: "Комментарий", bookmark: "В закладки", share: "Ссылка скопирована",
    publish: "Публикация", profile: "Профиль обновлён", grant: "Доступ обнаружен", permissions: "Разрешения изменились",
    revoke: "Доступ отозван", removed: "Доступ больше не действует"
};
let owner = null;
let get;
let generation = 0;
let installed = false;
let storageError = false;
let version = null;
let cache;
const panels = new Set();
const key = () => "sn.activity.v2." + owner;
const blank = () => ({ enabled: false, days: 30, events: [] });
const item = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const text = (x) => typeof x === "string" ? x.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, " ").trim().slice(0, 96) : "";
const id = (x) => typeof x === "number" && Number.isSafeInteger(x) && x > 0 ? String(x) :
    typeof x === "string" && /^(?:\d+:)?[0-9a-z_-]{1,64}$/i.test(x) ? x : "";
const validTime = (x) => typeof x === "number" && Number.isSafeInteger(x) && x > 0 && x <= Date.now();
const scopeList = (x) => Array.isArray(x) ?
    [...new Set(x.filter((s) => typeof s === "string" && /^[a-z0-9_.:-]{1,64}$/i.test(s)))].sort().slice(0, 50) : [];
function clean(raw) {
    if (!item(raw) || !validTime(raw.at) || typeof raw.area !== "string" || !Object.hasOwn(areas, raw.area) ||
        typeof raw.type !== "string" || !Object.hasOwn(labels, raw.type))
        return [];
    const e = { type: raw.type, area: raw.area, at: raw.at };
    if (id(raw.target))
        e.target = id(raw.target);
    if (text(raw.title))
        e.title = text(raw.title);
    if (typeof raw.ms === "number" && Number.isFinite(raw.ms) && raw.ms > 0)
        e.ms = Math.min(DAY, Math.round(raw.ms));
    if (validTime(raw.session))
        e.session = raw.session;
    if (validTime(raw.granted))
        e.granted = raw.granted;
    if (Array.isArray(raw.scopes))
        e.scopes = scopeList(raw.scopes);
    return [e];
}
function store(state, notify = true) {
    if (!owner)
        return false;
    try {
        state.events = state.events.slice(-MAX);
        const encoded = JSON.stringify(state);
        // Do not revive an old consent or deleted history from another tab.
        if (localStorage.getItem(key()) !== version) {
            version = null;
            cache = blank();
            return false;
        }
        localStorage.setItem(key(), encoded);
        cache = state;
        version = encoded;
        storageError = false;
    }
    catch {
        storageError = true;
        version = null;
        cache = blank();
        return false;
    }
    if (notify)
        window.dispatchEvent(new Event("sn:activity-changed"));
    return true;
}
function read() {
    if (!owner)
        return blank();
    try {
        const raw = localStorage.getItem(key());
        if (!cache || version !== raw) {
            version = raw;
            cache = blank();
            const source = JSON.parse(raw ?? "null");
            if (item(source) && Array.isArray(source.events))
                cache = {
                    enabled: source.enabled === true,
                    days: [7, 30, 90].includes(Number(source.days)) ? Number(source.days) : 30,
                    events: source.events.slice(-MAX).flatMap(clean)
                };
        }
        const after = Date.now() - cache.days * DAY;
        if (cache.events.some(e => e.at < after))
            store({ ...cache, events: cache.events.filter(e => e.at >= after) }, false);
        return cache;
    }
    catch {
        storageError = true;
        return blank();
    }
}
export function activityExport() {
    if (!owner)
        return null;
    const state = read();
    return { enabled: state.enabled, days: state.days, events: state.events.flatMap(clean) };
}
function append(e) {
    const state = read();
    if (!state.enabled)
        return;
    store({ ...state, events: [...state.events, e] });
}
function area() {
    const routes = { "": "feed", clips: "clips", videos: "videos", music: "music", p: "posts", u: "profile",
        c: "communities", communities: "communities", photos: "photos", search: "search", articles: "articles", stories: "stories" };
    const section = location.pathname.split("/")[1];
    return Object.hasOwn(routes, section) ? routes[section] : "other";
}
function postEvent(type, target) {
    if (target)
        append({ type, target, area: area(), at: Date.now() });
}
// A request is eligible only if the same account opted in before it started
// and remained opted in until the successful response.
const action = (method, path) => {
    if (!owner || !read().enabled)
        return;
    const current = generation;
    const record = (f) => () => { if (current === generation && read().enabled)
        f(); };
    const post = path.match(/^\/posts\/(\d+)\/(view|comments|reactions|share)$/);
    if (post && method === (post[2] === "share" ? "PUT" : "POST")) {
        const kind = { view: "view", comments: "comment", reactions: "reaction", share: "share" }[post[2]];
        return record(() => postEvent(kind, post[1]));
    }
    if (method === "POST" && path === "/posts")
        return target => record(() => postEvent("publish", id(target)))();
    const bookmark = path.match(/^\/bookmarks\/post\/(\d+)$/);
    if (method === "PUT" && bookmark)
        return record(() => postEvent("bookmark", bookmark[1]));
    const revoked = path.match(/^\/users\/me\/authorized-apps\/(\d+)$/);
    if (method === "DELETE" && revoked)
        return record(() => {
            ++grantRequest;
            const old = lastApps(read().events).get(revoked[1]);
            append({ type: "revoke", at: Date.now(), area: "other", target: revoked[1], title: old?.title, scopes: old?.scopes });
        });
    const changes = { "/users/me": "Основные данные", "/users/me/avatar": "Фото профиля",
        "/users/me/cover": "Обложка", "/users/me/showcase": "Витрина", "/users/me/privacy": "Приватность" };
    // Section names (e.g. beliefs) and field values need not be retained.
    const title = Object.hasOwn(changes, path) ? changes[path] : /^\/users\/me\/profile-sections\/[a-z_-]+$/.test(path) ? "Раздел профиля" : "";
    if (title && (method === "PUT" || method === "PATCH"))
        return record(() => append({ type: "profile", at: Date.now(), area: "profile", title }));
    return;
};
let lastTick = 0, session = 0, activeArea = "other";
const foreground = () => !document.hidden && document.hasFocus();
function tick(stop = false) {
    const now = Date.now(), start = lastTick;
    lastTick = !stop && foreground() ? now : 0;
    if (!owner || !start || now <= start || now - start > 20000)
        return;
    const state = read();
    if (!state.enabled)
        return;
    const events = state.events.slice();
    // Split at hour boundaries to keep the histogram in local wall time.
    for (let at = start; at < now;) {
        const d = new Date(at);
        const hour = at - d.getMinutes() * 60000 - d.getSeconds() * 1000 - d.getMilliseconds();
        const end = Math.min(hour + 3600000, now);
        const i = events.findIndex(e => e.type === "time" && e.session === session && e.area === activeArea && e.at >= hour);
        if (i >= 0)
            events[i] = { ...events[i], ms: (events[i].ms || 0) + end - at };
        else
            events.push({ at, session, type: "time", area: activeArea, ms: end - at });
        at = end;
    }
    store({ ...state, events }, false);
}
function navigate() {
    tick();
    activeArea = area();
    if (owner && foreground() && read().enabled && activeArea !== "other")
        append({ type: "visit", at: Date.now(), area: activeArea });
}
function resume() {
    if (!foreground())
        return;
    const now = Date.now();
    if (!session || now - lastActive > 30 * 60000)
        session = now;
    if (!lastTick)
        lastTick = now;
    activeArea = area();
    if (owner)
        read();
}
let lastActive = 0;
function suspend() {
    if (lastTick)
        lastActive = Date.now();
    tick(true);
    flushMedia();
}
const playing = new Map();
const mediaEvents = ["playing", "timeupdate", "pause", "waiting", "ended", "seeking", "emptied"];
function mediaIdentity(el) {
    // Only actual clip, post and library players. Ignore voice messages, calls,
    // camera previews and attachments rendered in private conversations.
    if (/^\/(?:im|assistant|calls|support)(?:\/|$)/.test(location.pathname))
        return;
    const clip = el.closest("article[data-clip]");
    if (clip && id(clip.dataset.clip))
        return { type: "clip", target: id(clip.dataset.clip), title: text(clip.getAttribute("aria-label")) };
    const figure = el.closest("figure.video");
    const track = el.closest("article.post .track");
    if (!figure && !track)
        return;
    try {
        const src = new URL(el.currentSrc || el.src || el.querySelector("source")?.src || "", location.href);
        if (src.origin !== location.origin)
            return;
        const target = id(src.pathname.match(figure ? /^\/video\/([a-z0-9_-]+)\//i : /^\/audio\/([a-z0-9_-]+)(?:\.|$)/i)?.[1]);
        if (target)
            return { type: figure ? "video" : "music", target, title: text((figure?.querySelector("figcaption") || track?.querySelector("span"))?.textContent) };
    }
    catch { /* A missing media source has no stable identity. */ }
    return;
}
function flush(sample) {
    if (!sample.ms || sample.ms === sample.written)
        return;
    const state = read();
    if (!state.enabled || sample.at < Date.now() - state.days * DAY)
        return;
    const { type, target, title, at, ms } = sample;
    const events = state.events.slice();
    const i = events.findIndex(e => e.at === at && e.target === target && e.type === type);
    if (i < 0 && sample.written)
        return; // Already cleared or expired.
    const row = { type, target, title, at, ms, area: type === "clip" ? "clips" : type === "video" ? "videos" : "music" };
    if (i >= 0)
        events[i] = row;
    else
        events.push(row);
    if (store({ ...state, events }, i < 0))
        sample.written = ms;
}
function flushMedia() {
    for (const sample of playing.values()) {
        flush(sample);
        sample.previous = 0;
    }
}
function sampleMedia(event, known) {
    const el = event.target;
    if (!(el instanceof HTMLMediaElement) || !owner)
        return;
    let sample = playing.get(el);
    if (event.type !== "playing" && event.type !== "timeupdate") {
        if (sample) {
            flush(sample);
            sample.previous = 0;
            if (event.type === "ended" || event.type === "emptied")
                playing.delete(el);
        }
        return;
    }
    if (el.paused || el.seeking || !foreground() || !read().enabled)
        return;
    const media = known ?? mediaIdentity(el);
    if (!media)
        return;
    const now = Date.now(), position = el.currentTime;
    if (!Number.isFinite(position))
        return;
    if (sample && sample.target === media.target && sample.type === media.type) {
        if (position < 0.75 && sample.position > position + 0.5 && sample.ms > 0) {
            // A loop or replay from the beginning is distinct from pause/resume.
            flush(sample);
            playing.delete(el);
            sample = undefined;
        }
        else {
            const elapsed = now - sample.previous;
            const advanced = (position - sample.position) * 1000 / (el.playbackRate || 1);
            if (sample.previous && elapsed > 0 && elapsed < 2500 && advanced > 0 && advanced < elapsed + 500) {
                sample.ms += Math.round(Math.min(elapsed, advanced));
                if (!sample.written || sample.ms - sample.written >= 5000)
                    flush(sample);
            }
            sample.previous = now;
            sample.position = position;
            return;
        }
    }
    if (sample)
        flush(sample);
    playing.set(el, { ...media, at: now, previous: now, position, ms: 0, written: 0 });
    // Bound detached players when an SPA removes them without a pause event.
    if (playing.size > 24) {
        const first = playing.keys().next().value;
        if (first) {
            flush(playing.get(first));
            playing.delete(first);
        }
    }
}
function bindMusic(el, target, artist, title) {
    if (!owner || !id(target))
        return;
    const account = owner;
    const listen = (e) => {
        if (owner === account)
            sampleMedia(e, { type: "music", target, title: text([text(artist), text(title)].filter(Boolean).join(" — ")) });
    };
    for (const type of mediaEvents)
        el.addEventListener(type, listen);
}
let grantRequest = 0;
function lastApps(events) {
    const result = new Map();
    for (const row of events) {
        if (!row.target)
            continue;
        if (row.type === "grant" || row.type === "permissions")
            result.set(row.target, row);
        if (row.type === "revoke" || row.type === "removed")
            result.delete(row.target);
    }
    return result;
}
async function apps() {
    if (!get || !owner)
        throw Error();
    const request = ++grantRequest, current = generation;
    const data = await get("/users/me/authorized-apps");
    if (request !== grantRequest || current !== generation || !item(data) || !Array.isArray(data.items))
        throw Error();
    const state = read(), before = lastApps(state.events);
    const rows = [], delta = [];
    for (const app of data.items) {
        if (!item(app) || !id(app.app_id) || !Array.isArray(app.scopes))
            throw Error();
        const target = id(app.app_id), scopes = scopeList(app.scopes), old = before.get(target);
        const granted = Date.parse(text(app.granted_at));
        const entry = { type: old ? "permissions" : "grant", at: Date.now(), target, area: "other", title: text(app.name),
            granted: validTime(granted) ? granted : undefined, scopes };
        rows.push(entry);
        if (!old || old.granted !== entry.granted || old.scopes?.join() !== scopes.join())
            delta.push(entry);
        before.delete(target);
    }
    for (const old of before.values())
        delta.push({ ...old, at: Date.now(), type: "removed" });
    if (state.enabled && delta.length)
        store({ ...state, events: [...state.events, ...delta] });
    return rows;
}
function el(tag, value = "", className = "") {
    const node = document.createElement(tag);
    if (value)
        node.textContent = value;
    if (className)
        node.className = className;
    return node;
}
function button(label, run, primary = false) {
    const b = el("button", label, primary ? "primary" : "ghost");
    b.type = "button";
    const current = generation;
    b.onclick = () => { if (owner && current === generation && b.isConnected)
        run(); };
    return b;
}
function link(title, path) { const a = el("a", title); a.href = path; return a; }
const note = (s) => el("p", s, "sn-ac-note");
const group = () => el("div", "", "sn-ac-row");
const date = (n) => new Date(n).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
function duration(ms) {
    const seconds = Math.floor(ms / 1000);
    if (seconds === 0 && ms > 0)
        return "< 1 с";
    if (seconds < 60)
        return seconds + " с";
    return seconds < 3600 ? Math.floor(seconds / 60) + " мин " + seconds % 60 + " с" : Math.floor(seconds / 3600) + " ч " + Math.floor(seconds % 3600 / 60) + " мин";
}
function metrics(pairs) {
    const grid = el("dl", "", "sn-ac-metrics");
    for (const [caption, value] of pairs) {
        const metric = el("div");
        metric.append(el("dt", caption), el("dd", String(value)));
        grid.append(metric);
    }
    return grid;
}
function row(label, value, path) {
    const line = el("li");
    line.append(path ? link(label, path) : el("strong", label), el("small", value));
    return line;
}
const mediaTypes = ["clip", "video", "music"];
const actions = ["reaction", "comment", "bookmark", "share", "publish"];
const appsTypes = ["grant", "permissions", "revoke", "removed"];
function timeline(data) {
    const list = el("ol", "", "sn-ac-list");
    if (!data.length) {
        list.append(el("li", "Пока нет событий за этот период."));
        return list;
    }
    const records = data.slice().sort((a, b) => b.at - a.at);
    let index = 0;
    const more = button("Показать ещё", page);
    function page() {
        more.parentElement?.remove();
        for (const e of records.slice(index, index + 12)) {
            const target = e.target;
            const path = target ? (e.type === "clip" ? "/p/" + target.split(":")[0] : e.type === "video" ? "/videos?video=" + target :
                e.type === "music" ? "/music?track=" + target : actions.includes(e.type) || e.type === "view" ? "/p/" + target : "") : "";
            const detail = [date(e.at), e.ms ? duration(e.ms) : "", e.scopes?.join(", "), e.granted ? "Выдано " + date(e.granted) : ""].filter(Boolean);
            const title = e.title || (target ? "№" + target : areas[e.area]);
            list.append(row(labels[e.type] + " · " + title, detail.join(" · "), path));
        }
        index += 12;
        if (index < records.length) {
            const next = el("li");
            next.append(more);
            list.append(next);
        }
    }
    page();
    return list;
}
function risk(events) {
    const alerts = [];
    for (const [kind, count, windowMs, why] of [
        ["publish", 5, 60000, "5 публикаций за минуту"], ["comment", 10, 60000, "10 комментариев за минуту"],
        ["reaction", 25, 60000, "25 реакций за минуту"], ["profile", 3, 600000, "3 изменения профиля за 10 минут"]
    ]) {
        const times = events.filter(e => e.type === kind).map(e => e.at).sort((a, b) => b - a);
        const at = times.find((t, i) => t - times[i + count - 1] <= windowMs);
        if (at)
            alerts.push(why + " · " + date(at));
    }
    return alerts;
}
function overview(root, events) {
    const times = events.filter(e => e.type === "time");
    const hours = Array(24).fill(0);
    const sections = new Map();
    let total = 0;
    for (const e of times) {
        const ms = e.ms || 0;
        total += ms;
        hours[new Date(e.at).getHours()] += ms;
        sections.set(e.area, (sections.get(e.area) || 0) + ms);
    }
    const reactions = events.filter(e => actions.includes(e.type) && e.type !== "publish");
    root.append(metrics([["В приложении", duration(total)], ["Сеансы", new Set(times.map(e => e.session)).size],
        ["Взаимодействия", reactions.length], ["Публикации", events.filter(e => e.type === "publish").length]]));
    root.append(el("h3", "По часам"), note("Местное время. Учитывается только вкладка в фокусе. Перерыв от 30 минут начинает новый сеанс."));
    if (total) {
        const max = Math.max(...hours), chart = el("div", "", "sn-ac-chart");
        chart.setAttribute("role", "img");
        chart.setAttribute("aria-label", hours.map((ms, i) => i + " ч · " + duration(ms)).join(", "));
        for (const [i, ms] of hours.entries()) {
            const column = el("div"), bar = el("i");
            bar.style.height = Math.max(2, ms * 100 / max) + "%";
            column.title = i + " ч · " + duration(ms);
            column.append(bar, el("span", i % 4 ? "" : String(i)));
            chart.append(column);
        }
        root.append(chart, note("Больше всего времени в " + hours.indexOf(max) + ":00 — " + duration(max) + "."));
        const list = el("ul", "", "sn-ac-list");
        for (const [section, ms] of [...sections].sort((a, b) => b[1] - a[1]))
            list.append(row(areas[section], duration(ms)));
        root.append(list);
    }
    else
        root.append(note("Для графика пока недостаточно времени."));
    const alerts = risk(events);
    root.append(el("h3", "Проверка активности"));
    if (!alerts.length)
        root.append(note("В сохранённых событиях нет серий, похожих на спам или частую смену профиля."));
    for (const value of alerts)
        root.append(el("p", value, "sn-ac-warning"));
    if (alerts.length)
        root.append(note("Это повод проверить входы. Частые действия сами по себе не означают взлом."), link("Проверить сеансы", "/settings?tab=security"));
}
function mediaOverview(root, events) {
    const media = events.filter(e => mediaTypes.includes(e.type));
    const views = media.filter(e => e.type !== "music"), music = media.filter(e => e.type === "music");
    const unique = new Set(views.map(e => e.target?.split(":").at(-1)));
    root.append(metrics([["Клипы", views.filter(e => e.type === "clip").length], ["Видео", views.filter(e => e.type === "video").length],
        ["Время просмотра", duration(views.reduce((n, e) => n + (e.ms || 0), 0))], ["Повторные просмотры", views.length - unique.size],
        ["Прослушивания", music.length], ["Время музыки", duration(music.reduce((n, e) => n + (e.ms || 0), 0))]]));
    root.append(note("Повтор — новый запуск того же видео или клипа, включая повторы по кругу. Паузы и перемотка не добавляют времени."));
    const filters = group(), rows = el("div");
    const titles = { all: "Все", clip: "Клипы", video: "Видео", music: "Музыка" };
    for (const [type, label] of Object.entries(titles)) {
        const tab = button(label, () => {
            for (const b of filters.children)
                b.setAttribute("aria-pressed", String(tab === b));
            rows.replaceChildren(timeline(media.filter(e => type === "all" || e.type === type)));
        });
        tab.setAttribute("aria-pressed", String(type === "all"));
        filters.append(tab);
    }
    rows.append(timeline(media));
    root.append(filters, rows);
}
function interactions(root, events) {
    const rows = events.filter(e => actions.includes(e.type) || e.type === "view");
    const counts = (k) => rows.filter(e => e.type === k).length;
    root.append(metrics([["Показы записей", counts("view")], ["Реакции", counts("reaction")], ["Комментарии", counts("comment")],
        ["Закладки", counts("bookmark")], ["Копирования ссылки", counts("share")], ["Публикации", counts("publish")]]));
    root.append(note("Учитываются успешные действия с записями в этом браузере. Удаление реакции не отменяет запись о действии."), timeline(rows));
}
async function statistics(root, days) {
    if (!get)
        throw Error();
    const now = Date.now(), start = new Date(now - (days - 1) * DAY).toISOString().slice(0, 10), end = new Date(now).toISOString().slice(0, 10);
    const response = await get("/users/me/statistics?start=" + start + "&end=" + end);
    if (!item(response) || !Array.isArray(response.items))
        throw Error();
    const posts = response.items.filter(item).filter(p => p.kind === "post" && id(p.id));
    const count = (n) => typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0;
    const score = (p) => count(p.likes) + count(p.comments);
    const fresh = posts.filter(p => text(p.created_at).slice(0, 10) >= start);
    const ratio = fresh.length ? Math.round(fresh.filter(p => score(p) > 0).length / fresh.length * 100) + "%" : "—";
    root.append(el("h3", "Мои публикации и вовлечённость"), note(start + " — " + end + " · UTC. По данным аккаунта, включая другие устройства."));
    if (response.truncated)
        root.append(note("Сервис вернул только последние 1000 публикаций. Итоги относятся к ним."));
    root.append(metrics([["Новые записи", fresh.length], ["Из них с откликом", ratio],
        ["Реакции", posts.reduce((n, p) => n + count(p.likes), 0)], ["Комментарии", posts.reduce((n, p) => n + count(p.comments), 0)]]));
    root.append(note("Отклик — хотя бы одна реакция или комментарий. Счётчики включают отклики за период и на более ранние записи."));
    const list = el("ol", "", "sn-ac-list");
    for (const post of posts.filter(p => score(p) > 0).sort((a, b) => score(b) - score(a)).slice(0, 5)) {
        list.append(row("Запись №" + id(post.id), count(post.likes) + " реакц. · " + count(post.comments) + " комм.", "/p/" + id(post.id)));
    }
    root.append(list, link("Все публикации и статистика", "/statistics"));
}
async function searchHistory(root, valid) {
    if (!get || !owner)
        throw Error();
    const me = await get("/users/me");
    if (!valid())
        return;
    if (!item(me) || me.id !== owner)
        throw Error();
    root.append(el("h3", "История поисковых запросов"), note("Здесь видны только запросы, сохранённые по вашему согласию в разделе поиска. Локальный журнал не копирует их."));
    if (me.search_history_enabled === true) {
        const data = await get("/search/history");
        if (!valid())
            return;
        if (!item(data) || !Array.isArray(data.items))
            throw Error();
        const list = el("ol", "", "sn-ac-list");
        for (const hit of data.items) {
            if (item(hit) && text(hit.query))
                list.append(row(text(hit.query), date(Date.parse(text(hit.created_at)))));
        }
        root.append(list.children.length ? list : note("Сохранённых запросов пока нет."));
    }
    else
        root.append(note("Сохранение запросов отключено."));
    root.append(link("Управлять историей поиска", "/search?history=1"));
}
function download() {
    const snapshot = activityExport();
    if (!snapshot)
        return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" }));
    const a = el("a");
    a.download = "socialnet-activity.json";
    a.href = url;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const tabs = { overview: "Обзор", media: "Медиа", content: "Действия", stats: "Публикации", profile: "Профиль", apps: "Приложения и права", search: "Поиск" };
class ActivityPanel extends HTMLElement {
    body = el("div", "", "sn-ac");
    tab = "overview";
    revealed = false;
    serial = 0;
    period = 7;
    connectedCallback() { panels.add(this); this.reset(); }
    disconnectedCallback() { panels.delete(this); this.replaceChildren(); this.body.replaceChildren(); this.serial++; }
    reset() {
        this.revealed = false;
        this.tab = "overview";
        this.period = 7;
        this.serial++;
        this.replaceChildren(this.body);
        this.body.replaceChildren();
        if (owner)
            this.render();
    }
    render() {
        if (!owner)
            return;
        const state = read(), root = this.body;
        const sequence = ++this.serial, current = generation;
        const valid = () => sequence === this.serial && current === generation && this.isConnected && this.revealed;
        root.replaceChildren();
        const head = group();
        head.append(el("h2", "Моя активность"), button(this.revealed ? "Скрыть данные" : "Показать данные", () => {
            if (this.revealed) {
                this.reset();
                return;
            }
            this.revealed = true;
            this.render();
        }));
        root.append(head);
        if (storageError)
            root.append(el("p", "Хранилище браузера недоступно или заполнено. Проверьте настройки сайта.", "sn-ac-warning"));
        if (!this.revealed) {
            root.append(note("История, статистика и права приложений скрыты. При смене вкладки данные снова скроются."));
            return;
        }
        const consent = group();
        consent.append(el("strong", state.enabled ? "Локальная история включена" : "Локальная история выключена"));
        if (state.enabled) {
            const ttl = el("select");
            ttl.setAttribute("aria-label", "Срок хранения истории");
            for (const n of [7, 30, 90])
                ttl.add(new Option(n + " дней", String(n), false, state.days === n));
            ttl.onchange = () => {
                if (!valid())
                    return;
                const days = Number(ttl.value), after = Date.now() - days * DAY;
                if (days < state.days && !confirm("Удалить события старше " + days + " дней?")) {
                    ttl.value = String(state.days);
                    return;
                }
                const previous = read();
                store({ ...previous, days, events: previous.events.filter(e => e.at >= after) });
                this.render();
            };
            consent.append(ttl);
        }
        root.append(consent);
        const notice = note("В этом браузере сохраняются время, действия с записями, названия медиа, изменения профиля и прав приложений. Без переписки и значений полей. До 1 500 событий, по умолчанию 30 дней. На общем устройстве другие пользователи браузера могут получить доступ к файлам сайта.");
        if (state.enabled) {
            const info = el("details");
            info.append(el("summary", "Что хранится в журнале"), notice);
            root.append(info);
        }
        else
            root.append(notice);
        const controls = group();
        if (!state.enabled) {
            controls.append(button("Включить историю", () => {
                if (!store({ ...blank(), enabled: true })) {
                    this.render();
                    return;
                }
                generation++;
                session = Date.now();
                lastTick = 0;
                resume();
                this.render();
                if (this.tab !== "apps")
                    void apps().catch(() => { });
            }, true));
        }
        else {
            controls.append(button("Скачать JSON", () => { if (confirm("Скачать копию локальной истории без пароля?")) {
                tick();
                flushMedia();
                download();
            } }), button("Отключить и очистить", () => {
                if (!confirm("Удалить локальную историю и настройки рекомендаций этого аккаунта? Данные в аккаунте и история поиска останутся."))
                    return;
                try {
                    localStorage.removeItem(key());
                    storageError = false;
                }
                catch {
                    storageError = true;
                    this.render();
                    return;
                }
                cache = blank();
                version = null;
                generation++;
                playing.clear();
                window.dispatchEvent(new Event("sn:activity-clear"));
                window.dispatchEvent(new Event("sn:activity-changed"));
                this.render();
            }));
        }
        root.append(controls);
        const nav = el("div", "", "sn-ac-row sn-ac-tabs");
        nav.setAttribute("role", "group");
        nav.setAttribute("aria-label", "Разделы моей активности");
        for (const tab of Object.keys(tabs)) {
            const b = button(tabs[tab], () => { this.tab = tab; tick(); flushMedia(); this.render(); });
            b.setAttribute("aria-pressed", String(tab === this.tab));
            nav.append(b);
        }
        root.append(nav);
        const content = el("div", "", "sn-ac-content");
        if (this.tab !== "search") {
            const filter = group();
            if (this.tab === "stats" || state.enabled) {
                const period = el("select");
                period.setAttribute("aria-label", "Период статистики");
                const max = this.tab === "stats" ? 90 : state.days;
                this.period = Math.min(this.period, max);
                for (const n of [1, 7, 30, 90])
                    if (n <= max)
                        period.add(new Option(n === 1 ? "За сутки" : "За " + n + " дней", String(n), false, n === this.period));
                period.onchange = () => { if (valid()) {
                    this.period = Number(period.value);
                    this.render();
                } };
                filter.append(period, button("Обновить", () => { tick(); flushMedia(); this.render(); }));
                root.append(filter);
            }
        }
        root.append(content);
        const rows = () => read().events.filter(e => e.at >= Date.now() - this.period * DAY);
        const tab = this.tab;
        if (!state.enabled && tab !== "apps" && tab !== "stats" && tab !== "search") {
            content.append(note("После включения здесь появятся новые события. Статистика публикаций, текущие разрешения и сохранённые запросы доступны и сейчас."));
        }
        else if (tab === "overview")
            overview(content, rows());
        else if (tab === "media")
            mediaOverview(content, rows());
        else if (tab === "content")
            interactions(content, rows());
        else if (tab === "profile") {
            content.append(el("h3", "Изменения профиля"), note("Записывается раздел после успешного сохранения. Старые и новые значения остаются вне журнала."), timeline(rows().filter(e => e.type === "profile")));
        }
        else {
            if (tab === "apps") {
                content.append(el("h3", "Действующие разрешения"), link("Управлять доступом", "/settings?tab=security"));
            }
            const loading = note("Загрузка…");
            loading.setAttribute("role", "status");
            content.append(loading);
            const remote = el("div");
            const load = async () => {
                if (tab === "search")
                    await searchHistory(remote, valid);
                else if (tab === "stats")
                    await statistics(remote, this.period);
                else {
                    const grants = await apps();
                    if (!valid())
                        return;
                    const list = el("ul", "", "sn-ac-list");
                    for (const e of grants)
                        list.append(row(e.title || "Приложение №" + e.target, [e.scopes?.join(", "), e.granted ? date(e.granted) : ""].filter(Boolean).join(" · ")));
                    remote.append(grants.length ? list : note("Нет приложений с доступом."));
                }
            };
            void load().then(() => { if (valid())
                loading.replaceWith(remote); }, () => {
                if (valid())
                    loading.replaceWith(note("Не удалось загрузить данные аккаунта."), button("Повторить", () => this.render()));
            }).finally(() => {
                if (valid() && tab === "apps" && state.enabled) {
                    content.append(el("h3", "История приложений и разрешений"), note("Отмечаем изменения при входе и открытии этого раздела. Время обнаружения может отличаться от момента выдачи доступа."), timeline(rows().filter(e => appsTypes.includes(e.type))));
                }
            });
        }
    }
}
function resetPanels() { for (const panel of panels)
    panel.reset(); }
function install() {
    installed = true;
    window.snActivityAction = action;
    window.snActivityMusic = bindMusic;
    if (!customElements.get("sn-activity"))
        customElements.define("sn-activity", ActivityPanel);
    for (const kind of mediaEvents)
        document.addEventListener(kind, event => sampleMedia(event), true);
    window.addEventListener("sn-navigate", navigate);
    window.addEventListener("popstate", navigate);
    window.addEventListener("focus", resume);
    window.addEventListener("blur", suspend);
    window.addEventListener("pagehide", () => { suspend(); resetPanels(); });
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
            suspend();
            resetPanels();
        }
        else
            resume();
    });
    window.addEventListener("storage", event => {
        if (event.key === "sn-account-changed" || event.key === "sn-session-signed-out" && event.newValue === "1") {
            startActivity(null);
            return;
        }
        if (owner && (event.key === null || event.key === key())) {
            const old = cache?.enabled;
            const fresh = read();
            if (!fresh.enabled || old !== fresh.enabled) {
                generation++;
                playing.clear();
                resetPanels();
            }
            window.dispatchEvent(new Event("sn:activity-changed"));
        }
    });
    setInterval(() => { if (owner && foreground())
        tick(); }, 10000);
}
export function startActivity(user, mount, httpGet) {
    if (!installed)
        install();
    const next = user !== null && Number.isSafeInteger(user) && user > 0 ? user : null;
    const changed = next !== owner;
    if (changed) {
        generation++;
        playing.clear();
        session = Date.now();
        lastTick = 0;
        lastActive = 0;
        cache = blank();
        version = null;
        storageError = false;
        owner = next;
    }
    get = owner ? httpGet : undefined;
    if (changed) {
        resume();
        resetPanels();
        if (owner && read().enabled && get)
            void apps().catch(() => { });
    }
    if (mount && mount.localName !== "sn-activity" && !mount.querySelector("sn-activity"))
        mount.append(document.createElement("sn-activity"));
}
