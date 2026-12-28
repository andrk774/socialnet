const section = { feed: "Лента", music: "Музыка", films: "Кино" };
const themes = {
    music: "Музыка", film: "Кино", travel: "Путешествия", tech: "Технологии",
    photo: "Фото", sport: "Спорт", games: "Игры", books: "Книги",
    nature: "Природа", food: "Кулинария", history: "История", art: "Искусство"
};
const topics = Object.keys(themes);
const tagMap = new Map(topics.map(t => [themes[t].toLowerCase(), t]));
const genres = ["Поп", "Рок", "Инди", "Хип-хоп", "Электроника", "Джаз", "Метал", "Фолк", "Другое"];
const countries = new Map([["ru", "Россия"], ["jp", "Япония"], ["us", "США"]]);
const filmThemes = {
    lantern: ["history", "art"], waves: ["nature", "travel"], house: ["travel"],
    bridge: ["travel"], rails: ["books", "history"], boat: ["travel", "history"],
    water: ["travel"], forest: ["nature"], orbit: ["tech"], paris: ["food"]
};
const day = 86400000;
let owner = null, read, write, films = [];
const centers = new Set();
const personalKey = () => "sn.personal.v2." + owner;
const activityKey = () => "sn.activity.v2." + owner;
const initial = () => ({ enabled: true, activity: false, ai: false, choices: [], votes: [], feed: "smart", music: "", country: "" });
const fresh = (at, days, now) => Number.isFinite(at) && at <= now && at > now - days * day;
function collection() {
    if (!owner)
        return null;
    try {
        const input = JSON.parse(localStorage.getItem(activityKey()) || "null");
        if (input?.enabled !== true || ![7, 30, 90].includes(input.days) || !Array.isArray(input.events))
            return null;
        return { days: input.days, events: input.events };
    }
    catch {
        return null;
    }
}
function save(s) {
    if (!owner)
        return false;
    try {
        if (!s)
            localStorage.removeItem(personalKey());
        else
            localStorage.setItem(personalKey(), JSON.stringify(s));
        return true;
    }
    catch {
        return false;
    }
}
const voteKey = /^(?:feed:[1-9]\d{0,15}|music:[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}|films:[a-z]{1,20})$/;
function settings(data) {
    if (!owner)
        return null;
    if (!data) {
        save(null);
        return null;
    }
    try {
        const input = JSON.parse(localStorage.getItem(personalKey()) || "null");
        if (input?.enabled !== true)
            return null;
        const s = initial(), now = Date.now();
        s.activity = input.activity === true;
        s.ai = input.ai === true;
        if (["fresh", "matched"].includes(input.feed))
            s.feed = input.feed;
        if (genres.includes(input.music))
            s.music = input.music;
        if (countries.has(input.country))
            s.country = input.country;
        // Sanitize before use or export. Never export arbitrary localStorage fields.
        if (Array.isArray(input.choices))
            for (const c of input.choices) {
                if (c && topics.includes(c.topic) && typeof c.boost === "boolean" && fresh(c.at, data.days, now) && !s.choices.some(v => v.topic === c.topic))
                    s.choices.push({ topic: c.topic, at: c.at, boost: c.boost });
            }
        if (Array.isArray(input.votes))
            for (const v of input.votes.slice(-120)) {
                if (v && typeof v.key === "string" && voteKey.test(v.key) && typeof v.good === "boolean" && fresh(v.at, data.days, now) && !s.votes.some(r => r.key === v.key))
                    s.votes.push({ key: v.key, at: v.at, good: v.good });
            }
        if (input.votes?.length !== s.votes.length || input.choices?.length !== s.choices.length)
            save(s);
        return s;
    }
    catch {
        return null;
    }
}
export function personalExport() { return settings(collection()); }
function interests(data, s) {
    const counts = new Map(), now = Date.now();
    if (s.activity)
        for (const event of data.events) {
            if (!event || event.type !== "visit" || !fresh(event.at, data.days, now))
                continue;
            const topic = event.area === "music" ? "music" : event.area === "photos" ? "photo" : undefined;
            if (topic)
                counts.set(topic, (counts.get(topic) ?? 0) + 1);
        }
    return topics.map(topic => {
        const visits = counts.get(topic) || 0, choice = s.choices.find(c => c.topic === topic);
        const score = choice ? (choice.boost ? 10 : -1) : Math.min(visits, 5);
        return { topic, visits, score, choice, reason: choice ? "вы выбрали эту тему" : "открытий раздела — " + visits };
    });
}
function filmCards() {
    return films.filter(f => countries.has(f.country) && Object.hasOwn(filmThemes, f.scene)).map(f => {
        const related = ["film", ...filmThemes[f.scene]];
        return {
            key: "films:" + f.scene, title: f.title[0] + " · " + f.year, href: "/videos?cinema=1&country=" + f.country,
            note: f.synopsis[0], topics: related, country: f.country, features: [...filmThemes[f.scene], "region:" + f.country],
            reasons: ["Раздел «Кино», " + countries.get(f.country) + ". Темы фильма — " + filmThemes[f.scene].map(t => themes[t]).join(", ") + "."], score: 0
        };
    });
}
const norm = (v) => v.trim().toLowerCase().replace(/^#/, "");
function preferences(raw) {
    const p = raw;
    for (const list of [p.topics, p.hidden_topics, p.hidden_words]) {
        if (!Array.isArray(list) || list.some(v => typeof v !== "string"))
            throw new Error();
    }
    if (!Array.isArray(p.hidden_authors) || p.hidden_authors.some(v => !Number.isSafeInteger(v) || v <= 0))
        throw new Error();
    return { topics: [...p.topics], hidden_topics: [...p.hidden_topics], hidden_words: [...p.hidden_words], hidden_authors: [...p.hidden_authors] };
}
function changes(before, choices) {
    const after = { ...before }, updates = [];
    for (const c of choices) {
        const tag = norm(themes[c.topic]), inList = c.boost ? "topics" : "hidden_topics", other = c.boost ? "hidden_topics" : "topics";
        const add = !after[inList].some(t => norm(t) === tag), remove = after[other].some(t => norm(t) === tag);
        if (!add && !remove)
            continue;
        if (add)
            after[inList] = [...after[inList], tag];
        if (remove)
            after[other] = after[other].filter(t => norm(t) !== tag);
        const reason = c.boost ? (remove ? "Убрать из скрытых и чаще показывать" : "Чаще показывать") :
            (remove ? "Убрать из интересов и скрыть" : "Скрыть");
        updates.push(reason + " #" + tag);
    }
    return { before, after, updates, selection: JSON.stringify(choices) };
}
function feedCards(page, prefs) {
    const preferred = new Set(prefs.topics.map(norm)), muted = new Set(prefs.hidden_topics.map(norm));
    return page.items.flatMap(p => {
        if (!Number.isSafeInteger(p.id) || p.id <= 0 || p.audience !== "everyone" || p.studio?.trial || !p.author || prefs.hidden_authors.includes(p.author.id))
            return [];
        const text = String(p.text || "").trim();
        const tags = [...text.matchAll(/(?:^|[^\p{L}\p{N}_])#([\p{L}\p{N}_]{1,64})(?![\p{L}\p{N}_])/gu)].map(m => norm(m[1]));
        if (tags.some(t => muted.has(t)) || prefs.hidden_words.some(w => w.trim() && text.toLowerCase().includes(w.trim().toLowerCase())))
            return [];
        const related = new Set();
        for (const tag of tags) {
            const topic = tagMap.get(tag);
            if (topic)
                related.add(topic);
        }
        if (p.photos?.length)
            related.add("photo");
        if (p.tracks?.length)
            related.add("music");
        if (p.routes?.length)
            related.add("travel");
        const match = tags.find(t => tagMap.has(t) && preferred.has(t));
        const reasons = [p.recommendation_reason ? "Причина в основной ленте — " + p.recommendation_reason + "." : "Открытая запись из ленты «Для вас»."];
        if (match)
            reasons.push("В настройках ленты выбрана тема #" + match + ".");
        return [{ key: "feed:" + p.id, title: text.length > 128 ? text.slice(0, 128) + "…" : text || "Открыть публикацию",
                note: "@" + p.author.username, href: "/p/" + p.id, topics: [...related], features: [...related], time: Date.parse(p.created_at) || 0,
                score: match ? 4 : 0, reasons }];
    });
}
function musicCards(page, prefs) {
    const hidden = new Set(prefs.hidden), follow = new Set(prefs.subscriptions.map(norm));
    if (!Array.isArray(prefs.hidden))
        throw new Error();
    const visible = page.items.filter(t => voteKey.test("music:" + t.id) && !hidden.has(t.id));
    const recent = prefs.recent.filter(t => !hidden.has(t.id)), heard = new Set(recent.map(t => t.id));
    const artists = new Set(recent.map(t => norm(t.artist)).filter(Boolean));
    const saved = new Set(visible.filter(t => t.in_my_music).map(t => norm(t.artist)).filter(Boolean));
    const knownGenres = new Set(recent.map(t => prefs.genres[t.id]).filter(Boolean));
    return visible.map(t => {
        const artist = norm(t.artist), genre = prefs.genres[t.id], reasons = [];
        let score = 0;
        if (artist && follow.has(artist)) {
            score += 6;
            reasons.push("Вы подписаны на исполнителя.");
        }
        if (artists.has(artist)) {
            score += 4;
            reasons.push("Исполнитель есть в недавних прослушиваниях.");
        }
        if (saved.has(artist)) {
            score += 3;
            reasons.push("В вашей музыке есть этот исполнитель.");
        }
        if (knownGenres.has(genre)) {
            score += 2;
            reasons.push("Жанр из недавних прослушиваний — " + genre + ".");
        }
        if (heard.has(t.id)) {
            score -= 2;
            reasons.push("Недавно слушали, поэтому приоритет ниже.");
        }
        if (!reasons.length)
            reasons.push("Для знакомства с каталогом. Совпадений по исполнителю и жанру нет.");
        return { key: "music:" + t.id, title: t.title, note: [t.artist, genre].filter(Boolean).join(" · "),
            href: "/music?track=" + encodeURIComponent(t.id), topics: ["music"], artist, genre,
            features: [artist ? "artist:" + artist : "", genre ? "genre:" + genre : ""].filter(Boolean), reasons, score };
    });
}
// A local three-nearest-neighbours classifier. Features are limited to the
// listed themes and editorial/catalogue metadata. Train at render time only
// on explicit labels still available in this same set of eligible items.
function predict(item, labels) {
    const neighbours = labels.flatMap(({ card, good }) => {
        if (item.key === card.key)
            return [];
        const shared = card.features.filter(t => item.features.includes(t)).length;
        if (!shared)
            return [];
        const similarity = shared / (item.features.length + card.features.length - shared);
        return [{ similarity, good }];
    }).sort((a, b) => b.similarity - a.similarity).slice(0, 3);
    const weight = neighbours.reduce((sum, n) => sum + n.similarity * (n.good ? 1 : -1), 0);
    return { weight, n: neighbours.length };
}
function rank(items, map, s, kind) {
    const votes = new Map(s.votes.map(v => [v.key, v.good]));
    const freshFirst = kind === "feed" && s.feed === "fresh";
    const allowed = [...new Map(items.map(c => [c.key, c])).values()].filter(c => !map.some(t => t.score < 0 && c.topics.includes(t.topic)));
    const labels = s.ai && !freshFirst ? allowed.filter(c => votes.has(c.key)).map(card => ({ card, good: !!votes.get(card.key) })) : [];
    const candidates = allowed.flatMap(item => {
        const liked = votes.get(item.key);
        if (liked === false || kind === "music" && s.music && item.genre !== s.music || kind === "films" && s.country && item.country !== s.country)
            return [];
        const matches = map.filter(t => t.score > 0 && item.topics.includes(t.topic));
        if (kind === "feed" && s.feed === "matched" && !matches.length && !item.score)
            return [];
        let score = item.score;
        const reasons = [...item.reasons];
        if (freshFirst)
            reasons.push("Сначала свежие записи в загруженной части ленты.");
        else {
            for (const t of matches) {
                score += t.score;
                reasons.push(themes[t.topic] + " — " + t.reason + ".");
            }
            if (liked) {
                score += 5;
                reasons.push("Вы отметили «Подходит».");
            }
            if (labels.length) {
                const { weight, n } = predict(item, labels);
                if (weight) {
                    score += weight * 3;
                    reasons.push("Локальная модель " + (weight > 0 ? "повысила" : "снизила") + " приоритет по вашим оценкам похожих материалов (" + n + ").");
                }
            }
        }
        return [{ ...item, reasons, score, liked }];
    }).sort((a, b) => freshFirst ? (b.time || 0) - (a.time || 0) : b.score - a.score);
    // Rotate artists without introducing a claim of affinity.
    const result = [];
    while (candidates.length && result.length < 6) {
        const index = candidates.findIndex(x => !x.artist || x.artist !== result.at(-1)?.artist);
        result.push(candidates.splice(Math.max(index, 0), 1)[0]);
    }
    return result;
}
function el(tag, text = "", cls = "") {
    const n = document.createElement(tag);
    if (text)
        n.textContent = text;
    if (cls)
        n.className = cls;
    return n;
}
function action(text, fn, pressed) {
    const b = el("button", text);
    b.type = "button";
    b.onclick = fn;
    if (pressed !== undefined)
        b.setAttribute("aria-pressed", String(pressed));
    return b;
}
function link(text, href) { const a = el("a", text); a.href = href; return a; }
function picker(name, options, value, onChange) {
    const label = el("label", name), select = el("select");
    for (const [k, title] of options)
        select.add(new Option(title, k));
    select.value = value;
    select.onchange = () => onChange(select.value);
    label.append(select);
    return label;
}
function toggle(text, on, change) {
    const label = el("label", "", "pc-check"), box = el("input");
    box.type = "checkbox";
    box.checked = on;
    box.onchange = () => change(box.checked);
    label.append(box, text);
    return label;
}
class PersonalCenter extends HTMLElement {
    tab = "map";
    revealed = false;
    preview = null;
    cards = null;
    privacy = null;
    request;
    error = "";
    notice = "";
    signature = "";
    timer;
    connectedCallback() {
        centers.add(this);
        this.reset();
        this.timer = window.setInterval(() => this.changed(), 30000);
    }
    disconnectedCallback() {
        centers.delete(this);
        window.clearInterval(this.timer);
        this.stop();
        this.replaceChildren();
    }
    stop() {
        this.request?.abort();
        this.request = undefined;
        this.privacy = null;
        this.cards = null;
        this.preview = null;
        this.error = "";
    }
    reset() {
        this.stop();
        this.notice = "";
        this.tab = "map";
        this.signature = "";
        this.revealed = false;
        this.draw();
    }
    changed() {
        const data = collection(), s = settings(data);
        if (!data || !s) {
            if (this.signature !== String(!!data))
                this.reset();
            return;
        }
        // Ignore unrelated events so tracking a visit doesn't interrupt keyboard use.
        const next = JSON.stringify([data.days, interests(data, s), s]);
        if (this.signature !== next)
            this.draw();
    }
    select(tab) {
        this.stop();
        this.notice = "";
        this.tab = tab;
        this.draw();
        if (tab === "music" || tab === "feed")
            void this.load(tab);
    }
    async load(tab) {
        this.stop();
        if (!read || !owner) {
            this.error = "Обновите страницу и войдите в аккаунт.";
            this.draw();
            return;
        }
        const task = new AbortController(), who = owner;
        this.request = task;
        this.draw();
        try {
            // All reads use the host's authenticated API. Never keep the identity
            // response or media URLs in the saved preferences or the component.
            if (tab === "privacy") {
                const me = await read("/users/me", task.signal);
                if (task.signal.aborted || who !== owner)
                    return;
                if (me?.id !== who || !me.privacy)
                    throw new Error();
                const { profile_visibility, friends_visibility, online_visibility, message_privacy, searchable } = me.privacy;
                this.privacy = { profile_visibility, friends_visibility, online_visibility, message_privacy, searchable };
            }
            else {
                const paths = tab === "music" ? ["/music/catalog", "/music/preferences"] : ["/feed?mode=recommendations&limit=30", "/feed/preferences"];
                const [page, prefs] = await Promise.all(paths.map(path => read(path, task.signal)));
                if (task.signal.aborted || owner !== who || !personalExport())
                    return;
                this.cards = tab === "music" ? musicCards(page, prefs) : feedCards(page, preferences(prefs));
            }
        }
        catch {
            if (!task.signal.aborted)
                this.error = "Данные недоступны. Проверьте подключение и попробуйте ещё раз.";
        }
        finally {
            if (this.request === task) {
                this.request = undefined;
                this.draw();
            }
        }
    }
    async applyFeed(confirm = false) {
        const who = owner, s = personalExport(), preview = this.preview;
        if (!who || !read || !write || !s?.choices.length || this.request || !this.revealed || (confirm && !preview))
            return;
        this.stop();
        this.notice = "";
        const task = new AbortController();
        this.request = task;
        this.draw();
        try {
            const [raw, me] = await Promise.all([read("/feed/preferences", task.signal), read("/users/me", task.signal)]);
            if (task.signal.aborted || who !== owner)
                return;
            if (me?.id !== who)
                throw new Error();
            const current = personalExport();
            if (!current || JSON.stringify(current.choices) !== JSON.stringify(s.choices))
                throw new Error();
            const proposal = changes(preferences(raw), s.choices);
            if (proposal.after.topics.length > 100 || proposal.after.hidden_topics.length > 100) {
                this.error = "В списке может быть до 100 тем. Сократите список в параметрах ленты.";
            }
            else if (!proposal.updates.length) {
                this.notice = "Эти темы уже настроены в основной ленте.";
            }
            else if (!confirm) {
                this.preview = proposal;
            }
            else if (preview?.selection !== proposal.selection || JSON.stringify(preview.before) !== JSON.stringify(proposal.before)) {
                this.notice = "Настройки изменились. Проверьте изменения ещё раз.";
                this.preview = proposal;
            }
            else {
                const saved = preferences(await write("/feed/preferences", proposal.after));
                if (who !== owner || task.signal.aborted)
                    return;
                window.dispatchEvent(new Event("feed-preferences-updated"));
                if (changes(saved, s.choices).updates.length)
                    throw new Error();
                this.notice = "Темы основной ленты сохранены в аккаунте.";
            }
        }
        catch {
            if (!task.signal.aborted)
                this.error = "Не удалось подтвердить настройки. Проверьте параметры основной ленты и повторите попытку.";
        }
        finally {
            if (this.request === task) {
                this.request = undefined;
                this.draw();
            }
        }
    }
    update(change, note = "") {
        const s = personalExport();
        if (!s) {
            this.reset();
            return;
        }
        change(s);
        this.notice = save(s) ? note : "Не удалось сохранить изменения в этом браузере.";
        this.draw();
    }
    draw() {
        const active = this.contains(document.activeElement) ? document.activeElement : null;
        const oldKey = active?.closest("[data-pc]")?.dataset.pc;
        const oldText = active?.textContent, tag = active?.tagName;
        const data = collection(), s = settings(data);
        this.signature = s && data ? JSON.stringify([data.days, interests(data, s), s]) : String(!!data);
        if (!owner) {
            this.replaceChildren();
            return;
        }
        const panel = el("div", "", "pc-panel");
        panel.append(el("h2", "Мои рекомендации"));
        if (!s || !data) {
            panel.append(el("p", "Персонализация цифрового следа выключена. Основная лента и музыка настраиваются в своих разделах."));
            if (!data)
                panel.append(el("p", "Для персональных подборок включите локальную историю в разделе «Моя активность»."));
            if (data) {
                panel.append(el("p", "Вы сможете выбирать темы, оценивать карточки и собрать подборки. В этом браузере сохранятся настройки, отметки тем и оценки. Анализ посещений и локальная модель по умолчанию выключены."));
                panel.append(action("Включить персонализацию", () => {
                    if (collection() && save(initial())) {
                        this.reset();
                        this.revealed = true;
                        this.draw();
                    }
                    else {
                        this.notice = "Включите журнал и разрешите локальное хранилище в браузере.";
                        this.draw();
                    }
                }));
            }
        }
        else {
            const tools = el("div", "", "pc-row");
            tools.append(el("strong", "В этом браузере"), action("Отключить персонализацию", () => {
                if (save(null))
                    this.reset();
                else {
                    this.notice = "Не удалось очистить данные. Проверьте хранилище браузера.";
                    this.draw();
                }
            }));
            panel.append(tools, el("p", "При отключении удалятся местные настройки, оценки и выбранные темы. Журнал, обычная лента и музыка сохранятся."));
            panel.append(action(this.revealed ? "Скрыть рекомендации" : "Показать рекомендации", () => {
                if (this.revealed)
                    this.reset();
                else {
                    this.revealed = true;
                    this.draw();
                }
            }));
        }
        if (s && data && this.revealed) {
            const controls = el("div", "", "pc-box");
            controls.append(el("h3", "Использование данных"), toggle("Учитывать посещения разделов «Музыка» и «Фото»", s.activity, v => this.update(x => x.activity = v)), toggle("Разрешить локальному ИИ учитывать мои оценки", s.ai, v => this.update(x => x.ai = v)), el("p", "Модель сравнивает похожие карточки по темам, странам фильмов, исполнителям и жанрам. Работает в браузере, без облака. Без модели оценки влияют только на саму карточку."), el("p", "Срок хранения оценок и правок тем — " + data.days + " дн., до 120 оценок. Фильтры и разрешения действуют до отключения. Переписка и поисковые запросы в подборки не входят."));
            if (this.tab === "map")
                panel.append(controls);
            const nav = el("div", "", "pc-nav");
            nav.setAttribute("role", "group");
            nav.setAttribute("aria-label", "Раздел рекомендаций");
            const tabs = { map: "Интересы", ...section, quality: "Качество", privacy: "Приватность" };
            for (const k of Object.keys(tabs))
                nav.append(action(tabs[k], () => this.select(k), this.tab === k));
            panel.append(nav);
            if (this.tab === "map")
                this.map(panel, data, s);
            else if (this.tab === "quality")
                this.quality(panel, s);
            else if (this.tab === "privacy")
                this.helper(panel);
            else
                this.picks(panel, data, s, this.tab);
            if (this.tab !== "map")
                panel.append(controls);
        }
        if (!s)
            this.helper(panel);
        const status = el("p", this.notice || this.error || (this.request ? "Загружаем…" : ""), "pc-status");
        status.setAttribute("role", "status");
        panel.append(status);
        this.replaceChildren(panel);
        if (active) {
            const group = oldKey ? Array.from(panel.querySelectorAll("[data-pc]")).find(n => n.dataset.pc === oldKey) : panel;
            const match = Array.from((group || panel).querySelectorAll("button,input,select")).find(n => n.tagName === tag && (tag === "INPUT" ? n.parentElement?.textContent === active.parentElement?.textContent : n.textContent === oldText));
            (match || panel.querySelector(".pc-nav [aria-pressed=true],button"))?.focus({ preventScroll: true });
        }
    }
    map(panel, data, s) {
        panel.append(el("h3", "Карта интересов"), el("p", "Выберите приоритет или исключите тему. «Авто» возвращает оценку по разрешённым посещениям. Основная лента изменится только после отдельного подтверждения."));
        const grid = el("div", "", "pc-grid");
        for (const { topic, choice, visits, score } of interests(data, s)) {
            const row = el("div", "", "pc-interest");
            row.dataset.pc = topic;
            const value = choice ? (choice.boost ? "Выбрано" : "Исключено") : visits ? "Открытий · " + visits : "Без приоритета";
            const meter = el("meter");
            meter.min = 0;
            meter.max = 10;
            meter.value = Math.max(0, score);
            meter.setAttribute("aria-label", "Приоритет темы «" + themes[topic] + "»");
            row.append(picker(themes[topic], [["auto", "Авто"], ["more", "Больше"], ["skip", "Исключить"]], choice ? (choice.boost ? "more" : "skip") : "auto", v => this.update(x => {
                x.choices = x.choices.filter(c => c.topic !== topic);
                if (v !== "auto")
                    x.choices.push({ topic, at: Date.now(), boost: v === "more" });
            })), meter, el("small", value));
            grid.append(row);
        }
        panel.append(grid, action("Сбросить выбор тем", () => this.update(x => x.choices = [], "Темы снова определяются автоматически.")));
        if (!write || !read || !s.choices.length || this.request)
            return;
        if (this.preview?.selection !== JSON.stringify(s.choices))
            this.preview = null;
        if (!this.preview) {
            panel.append(action("Посмотреть изменения основной ленты", () => void this.applyFeed()));
            return;
        }
        const box = el("div", "", "pc-box"), list = el("ul");
        for (const text of this.preview.updates)
            list.append(el("li", text));
        box.append(el("h3", "Изменения во всём аккаунте"), list, el("p", "В ленту попадут только выбранные вручную настройки хештегов. Остальные фильтры сохранятся. Это завершит настройку основной ленты. Отключение персонализации здесь не отменит изменения в аккаунте."), action("Подтвердить и применить к основной ленте", () => void this.applyFeed(true)), action("Отмена", () => { this.preview = null; this.draw(); }));
        panel.append(box);
    }
    picks(panel, data, s, kind) {
        if (kind === "feed") {
            panel.append(el("h3", "Персональная лента"), el("p", "Только открытые записи из первых 30 результатов «Для вас». Совпадения определяются по хештегам и вложениям. Общие параметры ленты доступны на главной."), picker("Порядок", [["smart", "По интересам"], ["matched", "Только совпадения"], ["fresh", "Сначала свежие"]], s.feed, v => this.update(x => x.feed = v)));
        }
        else if (kind === "music") {
            panel.append(el("h3", "Музыка для вас"), el("p", "Используем каталог, вашу музыку, подписки, недавние треки и жанры. Скрытые треки пропускаем. По возможности чередуем исполнителей."), picker("Жанр", [["", "Все жанры"], ...genres.map((g) => [g, g])], s.music, v => this.update(x => x.music = v)));
        }
        else {
            panel.append(el("h3", "Моя киноподборка"), el("p", "Подборка из редакционного раздела «Кино». Ссылка открывает список фильмов страны. Доступность просмотра зависит от региона."), picker("Страна производства", [["", "Все страны"], ...countries], s.country, v => this.update(x => x.country = v)));
        }
        const items = kind === "films" ? filmCards() : this.cards;
        if (kind !== "films" && !this.request)
            panel.append(action(this.error ? "Повторить загрузку" : "Обновить подборку", () => { this.notice = ""; void this.load(kind); }));
        if (!items)
            return;
        const picks = rank(items, interests(data, s), s, kind);
        if (!picks.length)
            panel.append(el("p", "Нет подходящих материалов. Проверьте фильтры, исключённые темы и оценки."));
        for (const item of picks) {
            const card = el("article", "", "pc-card");
            card.dataset.pc = item.key;
            const h = el("h4");
            h.append(link(item.title, item.href));
            const why = el("details"), list = el("ul");
            why.append(el("summary", "Почему эта рекомендация?"));
            for (const reason of item.reasons)
                list.append(el("li", reason));
            why.append(list);
            const buttons = el("div", "", "pc-row");
            const vote = (good) => this.update(x => {
                const previous = x.votes.find(v => v.key === item.key);
                x.votes = x.votes.filter(v => v.key !== item.key);
                if (!previous || previous.good !== good)
                    x.votes.push({ key: item.key, at: Date.now(), good });
                x.votes = x.votes.slice(-120);
            }, good ? (item.liked ? "Оценка снята." : "Оценка сохранена.") : "Карточка скрыта. Отменить можно в разделе «Качество».");
            buttons.append(action("Подходит", () => vote(true), !!item.liked), action("Не подходит", () => vote(false)));
            card.append(h, el("p", item.note), why, buttons);
            panel.append(card);
        }
        const links = { feed: ["Параметры основной ленты", "/"], music: ["Открыть музыку", "/music"], films: ["Все фильмы", "/videos?cinema=1&country=all"] };
        panel.append(link(...links[kind]));
    }
    quality(panel, s) {
        panel.append(el("h3", "Качество рекомендаций"), el("p", "Доля отметок «Подходит» среди ваших оценок. Для каждого материала учитывается последняя оценка. Просмотры и пропуски не считаются."));
        if (!s.votes.length) {
            panel.append(el("p", "Пока нет оценок. Оцените запись, трек или фильм."));
            return;
        }
        for (const k of Object.keys(section)) {
            const votes = s.votes.filter(v => v.key.startsWith(k + ":"));
            const yes = votes.filter(v => v.good).length;
            const row = el("div", "", "pc-box");
            row.append(el("strong", section[k] + " · " + (votes.length ? Math.round(100 * yes / votes.length) + "% (" + yes + " из " + votes.length + ")" : "нет оценок")));
            if (votes.length) {
                const meter = el("meter");
                meter.max = votes.length;
                meter.value = yes;
                meter.setAttribute("aria-label", section[k]);
                row.append(meter);
            }
            panel.append(row);
        }
        if (s.votes.length < 10)
            panel.append(el("p", "Оценок пока мало. Одна новая отметка может заметно изменить результат."));
        const details = el("details");
        details.append(el("summary", "Оценки и скрытые карточки"));
        for (const v of [...s.votes].reverse()) {
            const [kind, id] = v.key.split(":");
            const title = kind === "films" ? films.find(f => f.scene === id)?.title[0] : undefined;
            const row = el("div", "", "pc-row");
            row.dataset.pc = v.key;
            row.append(el("span", section[kind] + " · " + (title || "#" + id.slice(0, 8)) + " · " + (v.good ? "Подходит" : "Скрыто") + " · " + new Date(v.at).toLocaleDateString("ru-RU")), action("Снять оценку", () => this.update(x => x.votes = x.votes.filter(i => i.key !== v.key), "Оценка снята.")));
            details.append(row);
        }
        panel.append(details, action("Очистить все оценки", () => this.update(x => x.votes = [], "Оценки очищены.")));
    }
    helper(panel) {
        panel.append(el("h3", "Помощник по приватности"), el("p", "По вашему запросу проверим текущие настройки профиля. Советы формируются по правилам на устройстве. Ничего не меняем и не сохраняем."));
        if (!this.request)
            panel.append(action(this.privacy ? "Проверить ещё раз" : "Проверить приватность", () => { this.notice = ""; void this.load("privacy"); }));
        if (this.privacy) {
            const p = this.privacy, advice = el("ul");
            const review = (value, label, tip) => {
                if (value === "everyone")
                    advice.append(el("li", label + " — все. " + tip));
                else if (value === "friends" || value === "only_me" || value === "nobody")
                    advice.append(el("li", label + " — " + (value === "friends" ? "друзья" : value === "only_me" ? "только вы" : "никто") + "."));
            };
            review(p.profile_visibility, "Кто видит профиль", "Ограничьте круг до друзей, если страница личная.");
            review(p.friends_visibility, "Кто видит друзей", "Скройте список, чтобы ограничить видимость ваших связей.");
            review(p.online_visibility, "Кто видит вас онлайн", "Можно скрыть время присутствия.");
            review(p.message_privacy, "Кто может писать", "Выберите друзей, чтобы ограничить незнакомые обращения.");
            if (typeof p.searchable === "boolean")
                advice.append(el("li", p.searchable ? "Профиль показывается в поиске. Отключите показ, если хотите ограничить обнаружение." : "Показ профиля в поиске отключён."));
            panel.append(advice.children.length ? advice : el("p", "Сервис не вернул настройки. Проверьте их вручную."));
        }
        const links = el("div", "", "pc-row");
        links.append(link("Настройки приватности", "/settings?tab=privacy"), link("Манго на устройстве", "/assistant?mode=device"));
        panel.append(links, el("p", "Разрешение для локальной модели действует только здесь. У Манго свой выбор режима. «Новости с ИИ» можно отключить в параметрах основной ленты."));
    }
}
if (!customElements.get("sn-personal"))
    customElements.define("sn-personal", PersonalCenter);
export function startPersonal(id, get, editorial = [], put) {
    const next = id && Number.isSafeInteger(id) && id > 0 ? id : null;
    const same = owner === next && get === read && editorial === films && put === write;
    owner = next;
    read = get;
    films = editorial;
    write = put;
    if (!same) {
        personalExport(); // prune expired feedback even if the activity page is closed
        centers.forEach(c => c.reset());
    }
}
window.addEventListener("sn:activity-changed", () => {
    if (!owner)
        return;
    if (!centers.size)
        personalExport();
    centers.forEach(c => c.changed());
});
window.addEventListener("sn:activity-clear", () => { save(null); centers.forEach(c => c.reset()); });
window.addEventListener("storage", e => {
    if (!owner)
        return;
    if (e.key === "sn-account-changed" || e.key === "sn-session-signed-out" && e.newValue === "1") {
        startPersonal(null);
        return;
    }
    if (e.key === null || e.key === personalKey() || e.key === activityKey()) {
        personalExport();
        centers.forEach(c => c.changed());
    }
});
document.addEventListener("visibilitychange", () => { if (document.hidden)
    centers.forEach(c => c.reset()); });
window.addEventListener("pagehide", () => centers.forEach(c => c.reset()));
window.addEventListener("pageshow", e => { if (e.persisted)
    centers.forEach(c => c.reset()); });
