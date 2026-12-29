import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { fullName, get } from "./api.js";
import { useLocale } from "./i18n.js";
import { useMe } from "./session.js";
// This preference is local to a browser and account. Never write post IDs,
// names or counts to storage. Retain the setting in memory if storage is denied.
const prefix = "sn-hide-counts-";
const fallback = new Map();
const changed = "sn-hide-counts-changed";
function read(key) {
    if (fallback.has(key))
        return fallback.get(key);
    try {
        return localStorage.getItem(key) === "1";
    }
    catch {
        return false;
    }
}
function usePreference(key) {
    const [, refresh] = useState(0);
    useEffect(() => {
        const update = (event) => {
            if (event instanceof StorageEvent && event.key && event.key !== key)
                return;
            refresh(n => n + 1);
        };
        window.addEventListener("storage", update);
        window.addEventListener(changed, update);
        return () => {
            window.removeEventListener("storage", update);
            window.removeEventListener(changed, update);
        };
    }, [key]);
    return read(key);
}
export function useHiddenCounts() {
    return usePreference(prefix + useMe()?.id);
}
export function ReaderSettings() {
    const en = useLocale() === "en";
    const user = useMe();
    const key = prefix + user?.id;
    const checked = usePreference(key);
    const [temporary, setTemporary] = useState(false);
    if (!user)
        return null;
    function save(hide) {
        try {
            if (hide)
                localStorage.setItem(key, "1");
            else
                localStorage.removeItem(key);
            fallback.delete(key);
            setTemporary(false);
        }
        catch {
            fallback.set(key, hide);
            setTemporary(true);
        }
        window.dispatchEvent(new Event(changed));
    }
    return h("section", { class: "stack" },
        h("h2", null, en ? "Reading posts" : "Чтение записей"),
        h("label", { class: "settings-row" },
            h("span", null, en ? "Hide reaction and share counts" : "Скрывать число реакций и репостов"),
            h("input", { type: "checkbox", checked: checked, onChange: e => save(e.currentTarget.checked) })),
        h("small", { class: "muted" }, en ? "On this browser, open Post actions → Statistics to see the counts."
            : "В этом браузере показатели можно посмотреть в меню записи «Действия» → «Статистика»."),
        h(SafetyPractice, null),
        temporary && h("small", { role: "status" }, en ? "Storage unavailable. This setting lasts until reload."
            : "Хранилище недоступно. Выбор сохранится до перезагрузки страницы."));
}
export function PostStatistics({ post }) {
    const en = useLocale() === "en";
    const [open, show] = useState(false);
    if (!useHiddenCounts())
        return null;
    return h("div", null,
        h("button", { type: "button", class: "chip", "aria-expanded": open, onClick: () => show(!open) }, en ? "Statistics" : "Статистика"),
        open && h("p", { role: "status" },
            en ? "Reactions" : "Реакции",
            " \u00B7 ",
            post.likes_count,
            " \u00B7 ",
            en ? "Shares" : "Репосты",
            " \u00B7 ",
            post.shares_count ?? 0));
}
export function CommentNotice({ post }) {
    const user = useMe();
    const en = useLocale() === "en";
    if (!user)
        return null;
    let text = en ? "Everyone with access to the original can read your reply."
        : "Ответ увидят все, кому доступен оригинал.";
    if (post.community)
        text = en ? "Your reply goes to the original post. Community visibility rules apply."
            : "Ответ появится под оригиналом. Видимость зависит от правил сообщества.";
    else if (post.audience === "everyone")
        text = en ? "Original post set to Everyone. On an open profile your reply will be public."
            : "У оригинала выбрана аудитория «Все». В открытом профиле ваш ответ будет публичным.";
    else if (post.audience === "friends")
        text = en ? "Only the author and their friends with access can read your reply."
            : "Ответ виден автору и его друзьям с доступом к оригиналу.";
    else if (post.audience === "list")
        text = en ? "Only the author and selected friends with access can read your reply."
            : "Ответ виден автору и выбранным друзьям с доступом к оригиналу.";
    else if (post.audience === "only_me")
        text = en ? "Only the author can read your reply." : "Ответ виден только автору записи.";
    return h("small", { class: "muted", style: { display: "block", lineHeight: 1.45, overflowWrap: "anywhere" } },
        en ? "Reply as " : "Отвечаете как ",
        h("bdi", null,
            fullName(user),
            " (@",
            user.username,
            ")"),
        ". ",
        text);
}
// Showing a handle is a disambiguation aid, never a verdict about a person.
export function MixedName({ user }) {
    const en = useLocale() === "en";
    const name = fullName(user).normalize("NFC");
    const scripts = [/\p{Script=Latin}/u, /\p{Script=Cyrillic}/u, /\p{Script=Greek}/u];
    if (scripts.filter(re => re.test(name)).length < 2)
        return null;
    return h("small", { title: en ? "Mixed alphabets. Check the profile address." : "В имени разные алфавиты. Проверьте адрес профиля." },
        " · ",
        h("bdi", { dir: "ltr" },
            "@",
            user.username));
}
export function PeerIdentity({ user, loaded = false }) {
    const en = useLocale() === "en";
    const [profile, set] = useState(null);
    useEffect(() => {
        let active = true;
        if (!loaded)
            get("/users/" + user.id).then(value => {
                if (active && value.id === user.id)
                    set(value);
            }, () => { if (active)
                set(null); });
        return () => { active = false; };
    }, [user.id, loaded]);
    const peer = loaded ? user : profile?.id === user.id ? profile : null;
    const status = peer?.relationship?.status;
    const stranger = status === "none" || status === "request_received" || status === "request_sent";
    return h("small", { class: "muted", style: { display: "block" } },
        h("a", { href: "/u/" + encodeURIComponent(peer?.username || user.username) },
            h("bdi", { dir: "ltr" },
                "@",
                peer?.username || user.username)),
        stranger ? (en ? " · Not a friend" : " · Не в друзьях") : status === "friends" ? (en ? " · Friend" : " · В друзьях") : "");
}
// Owner-only sample, separate from the action to restrict past posts.
export function GuestPosts({ owner }) {
    const current = useMe();
    const en = useLocale() === "en";
    const [busy, loading] = useState(false);
    const [error, failed] = useState(false);
    const [result, update] = useState(null);
    if (owner !== current?.id)
        return null;
    async function inspect() {
        if (busy)
            return;
        loading(true);
        failed(false);
        update(null);
        try {
            const { count, sample } = await get("/users/me/public-posts");
            const posts = await Promise.all(sample.slice(0, 5).map(id => get("/posts/" + id)));
            if (posts.some((p, i) => p.id !== sample[i] || p.author.id !== owner || p.audience !== "everyone" || !!p.community))
                throw new Error();
            update({ count, posts });
        }
        catch {
            failed(true);
        }
        finally {
            loading(false);
        }
    }
    return h("div", { class: "stack" },
        h("button", { type: "button", class: "chip", disabled: busy, onClick: inspect }, en ? "Review public posts and photos" : "Проверить открытые записи и фото"),
        error && h("p", { role: "alert" }, en ? "Could not verify the list. Try again." : "Не удалось сверить список. Повторите проверку."),
        result && h("div", null,
            h("p", { role: "status" },
                en ? "Personal posts set to Everyone" : "Личных записей с аудиторией «Все»",
                " \u00B7 ",
                result.count),
            h("small", null, en ? "Up to five recent examples. Distribution and individual restrictions may vary."
                : "До пяти последних примеров. Распространение и доступ конкретного человека могут различаться."),
            result.posts.map(p => h("p", { key: p.id, style: { overflowWrap: "anywhere" } },
                h("a", { href: "/p/" + p.id },
                    "\u2116",
                    p.id,
                    " ",
                    p.text.slice(0, 90)),
                " · ",
                en ? "Photos" : "Фото",
                " \u00B7 ",
                p.photos.length))));
}
// No tracking, chat access or contact with another person.
function SafetyPractice() {
    const en = useLocale() === "en";
    const [answer, choose] = useState(null);
    return h("details", { class: "stack" },
        h("summary", null, en ? "Safety exercise for families" : "Семейная тренировка безопасности"),
        h("p", null, en ? "Someone online says “Come alone. Don’t tell anyone.” What would you do?"
            : "Знакомый из сети пишет «Приходи один и никому не говори». Как поступишь?"),
        h("div", { class: "row", style: { flexWrap: "wrap" } },
            h("button", { type: "button", class: "chip", "aria-pressed": answer === "refuse", onClick: () => choose("refuse") }, en ? "Refuse and tell a trusted adult" : "Откажусь и расскажу взрослому"),
            h("button", { type: "button", class: "chip", "aria-pressed": answer === "accept", onClick: () => choose("accept") }, en ? "Agree to go alone" : "Соглашусь пойти один")),
        answer && h("p", { role: "status" },
            answer === "refuse" ? (en ? "Good choice. " : "Верно. ") : (en ? "Try again. " : "Попробуй ещё раз. "),
            en ? "A request for secrecy can put you at risk. Stay away, keep your address private and tell a trusted adult. You can block and report the person."
                : "Просьба скрыть встречу может быть опасной. Не ходи на встречу, не называй адрес и обратись к взрослому, которому доверяешь. Можно заблокировать собеседника и пожаловаться."));
}
export function DocumentHint() {
    const en = useLocale() === "en";
    return h("small", { class: "chat-picker-hint" }, en ? "Before sharing a document, remove addresses, ID numbers and unrelated fields from a copy. Check the attached version."
        : "Перед отправкой документа скройте в копии адрес, номер паспорта и лишние поля. Проверьте, что прикрепили именно копию.");
}
export function MeetingDraft({ draft, apply }) {
    const en = useLocale() === "en";
    const [place, setPlace] = useState("");
    const next = (draft ? draft + "\n" : "") + (en ? "Suggested meeting place — " : "Предлагаю встретиться — ") + place.trim();
    return h("details", { class: "stack" },
        h("summary", null, en ? "Arrange a public meeting without GPS" : "Предложить место встречи без GPS"),
        h("label", null,
            en ? "Choose a busy public place. Keep your home address private." : "Выберите людное место. Домашний адрес можно не указывать.",
            h("input", { type: "text", maxLength: 120, autoComplete: "off", value: place, placeholder: en ? "At the main library entrance" : "У входа в центральную библиотеку", onInput: event => setPlace(event.currentTarget.value) })),
        next.length > 4000 && h("small", { role: "alert" }, en ? "Shorten the draft." : "Сократите текст черновика."),
        h("button", { type: "button", class: "chip", disabled: !place.trim() || next.length > 4000, onClick: () => apply(next) }, en ? "Add to draft" : "Добавить в черновик"));
}
