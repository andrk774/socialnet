import { VoiceMeter } from "./voicemeter.js";
import { DocumentHint, MeetingDraft, PeerIdentity } from "./readersafety.js";
import { LivePlayer, liveLabel, liveDoc } from "./live-chat.js";
import { openBotPanel } from "./botpanel.js";
import { emojiSections } from "./emoji-catalog.js";
import { SearchLens } from "./searchlens.js";
import { animateSocial, SocialGlyph } from "./socialmotion.js";
import { fileDrop } from "./file-drop.js";
import { attachmentAccept } from "./attachment-files.js";
import { useChatDraft } from "./chatdraft.js";
import { BusinessPanel, ChatMiniApps, VoiceTranscript } from "./chatworkspace.js";
import { useChatTranslator } from "./chattranslate.js";
import { ImportantMessages } from "./important-messages.js";
import { ReactionBar, useReactions } from "./message-reactions.js";
import { translate as t, useLocale } from "./i18n.js";
import { ChatFileDraft, useChatFiles, MAX_CHAT_FILES } from "./chatfiles.js";
import { ScheduleDraft } from "./chatextensions.js";
import { ChatTools } from "./chattools.js";
import { ChatPhoto } from "./chatphotos.js";
import { ChatDialog, useChatDesign } from "./chatdialog.js";
import { VideoRecorder, PrivateVideo, ChatGifts, chatServices, ServiceCard } from "./chatmedia.js";
import { AIChatEntry } from "./ai-chat.js";
import { useCloudBox, CloudBoxPicker } from "./cloudbox.js";
import { AIText } from "./ai.js";
import { MessageReport } from "./messagereport.js";
import { messageLinks } from "./message-links.js";
import { MessageForward } from "./message-forward.js";
import { useMessageStars } from "./message-stars.js";
import { CustomStickers } from "./customstickers.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useLayoutEffect, useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, fetchBlob, fullName, get, post, put, del, upload } from "./api.js";
import { Icon, navIcon } from "./shellparts.js";
import { DocList } from "./posts.js";
import { startCall } from "./calls.js";
import { on, sendTyping } from "./realtime.js";
import { navigate } from "./router.js";
import { me, sectionState } from "./session.js";
import { Avatar, Empty, ErrorLine, Loading, Time, duration, useLoad } from "./ui.js";
// A first message opens a new route. Keep only its identifiers until the chat mounts.
let firstSent = null;
function MessageReceipt({ read }) {
    const node = useRef(null);
    const previous = useRef(read);
    const en = useLocale() === "en";
    const label = read ? (en ? "Read" : "Прочитано") : (en ? "Sent" : "Отправлено");
    useLayoutEffect(() => {
        if (read && !previous.current)
            animateSocial(node.current, "receipts");
        previous.current = read;
    }, [read]);
    return h("span", { class: "sn-receipt", ref: node, role: "img", "aria-label": label, title: label }, read ? h(SocialGlyph, { kind: "receipts" }) : h("svg", { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "aria-hidden": "true" },
        h("path", { d: "m5 12 4 4 10-10" })));
}
const title = (c) => (c.kind === "group" ? c.title || "Беседа" : c.peer ? fullName(c.peer) : "Диалог");
function MessageField({ value, onInput }) {
    const field = useRef(null);
    useEffect(() => {
        const el = field.current;
        if (el) {
            el.style.height = "auto";
            el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
        }
    }, [value]);
    return h("textarea", { ref: field, rows: 1, value: value, onInput: onInput, placeholder: "\u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435", "aria-label": "\u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435", title: "Enter \u2014 \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C, Shift+Enter \u2014 \u043D\u043E\u0432\u0430\u044F \u0441\u0442\u0440\u043E\u043A\u0430", maxLength: 4000, onKeyDown: (e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
            }
        } });
}
const folders = [["", "Все"], ["personal", "Личные"], ["work", "Работа"], ["groups", "Группы"], ["channels", "Каналы"], ["drafts", "Черновики"]];
async function openCommunitySpaces() {
    const uid = me()?.id;
    const path = "/static/spaces.js";
    try {
        const { openSpaces } = await import(path);
        if (uid && me()?.id === uid)
            await openSpaces({ name: "SocialNet", css: "/static/spaces.css", valid: () => me()?.id === uid,
                request: (body) => post("/spaces", body), ice: () => get("/calls/config") });
    }
    catch {
        alert("Серверы временно недоступны. Обновите страницу.");
    }
}
export function ConversationsPage() {
    useChatDesign();
    const [folder, changeFolder] = useState(sectionState.folder);
    function setFolder(next) { sectionState.folder = next; changeFolder(next); }
    return h("section", null,
        h("h1", null, "\u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F"),
        h("div", { class: "chat-library" },
            h(ImportantMessages, null),
            h("a", { class: "chip", href: "/collections" }, "\u0418\u0437\u0431\u0440\u0430\u043D\u043D\u044B\u0435 \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u044B"),
            h(BusinessPanel, null)),
        h("button", { type: "button", class: "bot-launch", onClick: openCommunitySpaces }, "\u0421\u0435\u0440\u0432\u0435\u0440\u044B \u0438 \u0437\u0430\u043F\u0440\u043E\u0441\u044B"),
        h(AIChatEntry, null),
        h("button", { type: "button", class: "bot-launch", onClick: () => openBotPanel() }, "\u2726 \u0427\u0430\u0442\u044B \u0441 \u043F\u043E\u043C\u043E\u0449\u043D\u0438\u043A\u0430\u043C\u0438 Mango"),
        h("div", { role: "group", "aria-label": "\u041F\u0430\u043F\u043A\u0438 \u0447\u0430\u0442\u043E\u0432", class: "chat-folders" }, folders.map(([value, name]) => h("button", { type: "button", key: value, "aria-pressed": folder === value, onClick: () => setFolder(value) }, name))),
        h(Folder, { key: `${me()?.id}:${folder}`, folder: folder }));
}
function Folder({ folder }) {
    const [rows, setRows] = useState(), [cursor, setCursor] = useState(null);
    const [busy, setBusy] = useState(false), [changing, setChanging] = useState(), [error, setError] = useState(null);
    const sequence = useRef(0);
    async function load(before) {
        const seq = ++sequence.current;
        setBusy(true);
        setError(null);
        try {
            const params = new URLSearchParams({ limit: "50" });
            if (folder)
                params.set("folder", folder);
            if (before)
                params.set("before", String(before));
            const page = await get("/conversations?" + params);
            if (seq !== sequence.current)
                return;
            setRows(old => before ? [...(old ?? []), ...page.items] : page.items);
            setCursor(page.next_cursor);
        }
        catch (e) {
            if (seq === sequence.current)
                setError(e);
        }
        finally {
            if (seq === sequence.current)
                setBusy(false);
        }
    }
    useEffect(() => {
        const update = () => void load();
        update();
        const off = ["message", "message_updated", "chat_channel", "chat_draft", "chat_folder", "realtime_connected"].map(e => on(e, update));
        window.addEventListener("focus", update);
        return () => { sequence.current++; off.forEach(fn => fn()); window.removeEventListener("focus", update); };
    }, [folder]);
    async function work(c) {
        setChanging(c.id);
        try {
            await put(`/conversations/${c.id}/folder`, { folder: c.work ? "" : "work" });
            await load();
        }
        catch (e) {
            setError(e);
        }
        finally {
            setChanging(undefined);
        }
    }
    const empty = folder === "work" ? "Нажмите «В работу» рядом с беседой, чтобы добавить её сюда." : folder === "channels" ? "Владелец группы может включить режим канала в меню беседы." : folder === "drafts" ? "Включите «Облачный черновик» в нужном чате. Здесь появятся беседы с сохранённым текстом." : folder ? "В этой папке пока нет бесед." : "Диалогов пока нет. Напишите кому-нибудь из друзей.";
    return h("div", null,
        error && h("div", null,
            h(ErrorLine, { error: error }),
            h("button", { onClick: () => void load() }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C")),
        !rows && !error && h(Loading, null),
        rows?.length === 0 && h(Empty, null, empty),
        !!rows?.length && h("ul", { class: "conv-list" }, rows.map(c => h("li", { key: c.id, class: "chat-folder-row" },
            h("a", { href: `/im/${c.id}`, class: c.unread ? "conv unread" : "conv" },
                c.peer ? h(Avatar, { user: c.peer }) : h("span", { class: "avatar avatar-letter group", "aria-hidden": "true" }, c.members_count),
                h("span", { class: "conv-main" },
                    h("span", { class: "conv-title" },
                        c.channel && "Канал · ",
                        title(c)),
                    h("span", { class: "muted conv-last" }, c.has_draft ? h("strong", null, "\u0427\u0435\u0440\u043D\u043E\u0432\u0438\u043A") : preview(c.last_message))),
                h("span", { class: "conv-side" },
                    c.last_message && h(Time, { iso: c.last_message.created_at }),
                    c.unread > 0 && h("span", { class: "badge", "aria-label": `непрочитанных: ${c.unread}` }, c.unread))),
            h("button", { type: "button", class: "chip", disabled: changing !== undefined, "aria-pressed": !!c.work, "aria-label": `${c.work ? "Убрать из папки «Работа»" : "Добавить в папку «Работа»"} · ${title(c)}`, onClick: () => void work(c) }, c.work ? "В работе ✓" : "В работу")))),
        cursor && h("button", { disabled: busy, onClick: () => void load(cursor) }, "\u0415\u0449\u0451 \u0431\u0435\u0441\u0435\u0434\u044B"));
}
function preview(m) {
    if (!m)
        return "";
    if (m.encrypted)
        return "Зашифрованное сообщение";
    if (m.body)
        return m.body;
    return m.attachments.map((a) => liveDoc(a) ? liveLabel(a.title) : ({ video: "Видеосообщение", photo: "Фото", track: "Трек", voice: "Голосовое", document: "Документ" })[a.kind]).join(", ");
}
// /im/u/:id — открыть (или создать) личный диалог с пользователем
export function DirectPage({ userId }) {
    const sending = useRef(false);
    const [error, setError] = useState(null);
    const [text, setText] = useState("");
    const peer = useLoad(() => get(`/users/${userId}`), [userId]);
    async function send(e) {
        e.preventDefault();
        if (sending.current || !text.trim())
            return;
        sending.current = true;
        try {
            const m = await post(`/users/${userId}/messages`, { body: text });
            firstSent = { chat: m.conversation_id, message: m.id, owner: m.sender_id, until: Date.now() + 8000 };
            navigate(`/im/${m.conversation_id}`, true);
        }
        catch (err) {
            setError(err);
        }
        finally {
            sending.current = false;
        }
    }
    return (h("section", { class: "chat" },
        h("h1", null, peer.data ? fullName(peer.data) : "Новый диалог"),
        peer.data && peer.data.id === userId && h(PeerIdentity, { user: peer.data, loaded: true }),
        h(Empty, null, "\u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0439 \u0435\u0449\u0451 \u043D\u0435\u0442."),
        h("form", { class: "chat-form", onSubmit: send },
            h(MessageField, { value: text, onInput: (e) => setText(e.target.value) }),
            h("button", { class: "primary", disabled: !text.trim() }, "\u041E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C")),
        h(ErrorLine, { error: error })));
}
// No message bodies or search strings are stored. Keep a bounded set of offsets.
const readingOffsets = sectionState.chatOffsets;
export function ChatPage({ id }) {
    useChatDesign();
    const [editing, setEditing] = useState(null);
    const [reply, setReply] = useState(null);
    const [menu, setMenu] = useState(null);
    const [selected, setSelected] = useState([]);
    const [titleOpen, expandTitle] = useState(false);
    const stars = useMessageStars(id);
    const [notice, setNotice] = useState("");
    const [linksToCopy, setLinksToCopy] = useState(null);
    const [copyManually, setCopyManually] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [forward, setForward] = useState(null);
    const currentConversation = useRef(id);
    currentConversation.current = id;
    const [search, setSearch] = useState("");
    const [showSearch, setShowSearch] = useState(false);
    const cloud = useChatDraft(id);
    const [editText, setEditText] = useState("");
    const [miniApps, setMiniApps] = useState(false);
    const cloudBox = useCloudBox();
    const [showCloudBox, setShowCloudBox] = useState(false);
    const [attachMenu, setAttachMenu] = useState(false);
    const files = useChatFiles(id);
    const delivery = useRef(null);
    const [track, setTrack] = useState(null);
    const [video, setVideo] = useState(null);
    const [videoPicker, setVideoPicker] = useState(false);
    const [giftPicker, setGiftPicker] = useState(false);
    const [servicePicker, setServicePicker] = useState(false);
    const [voice, setVoice] = useState(null);
    const [musicChoices, setMusicChoices] = useState([]);
    const [emoji, setEmoji] = useState(false);
    const [emojiGroup, setEmojiGroup] = useState("Лица");
    const [suggestions, setSuggestions] = useState([]);
    const photoInput = useRef(null);
    const recorder = useRef(null);
    const recordingTimer = useRef();
    const [started, setRecording] = useState(null);
    const recording = started !== null;
    const [preparingVoice, setPreparingVoice] = useState(false);
    const voiceBusy = useRef(false), alive = useRef(true);
    function discardRecording() {
        clearTimeout(recordingTimer.current);
        const rec = recorder.current;
        recorder.current = null;
        if (!rec)
            return;
        rec.onstop = null;
        rec.ondataavailable = null;
        rec.onerror = null;
        if (rec.state !== "inactive")
            rec.stop();
        rec.stream.getTracks().forEach(t => t.stop());
        if (alive.current)
            setRecording(null);
    }
    useEffect(() => {
        void get("/stickers").then(r => setSuggestions(r.items), () => { });
        return () => { alive.current = false; discardRecording(); };
    }, []);
    async function recordVoice() {
        if (sending.current || voiceBusy.current)
            return;
        if (recorder.current) {
            if (recorder.current.state !== "inactive")
                recorder.current.stop();
            return;
        }
        voiceBusy.current = true;
        setPreparingVoice(true);
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            if (!alive.current) {
                stream.getTracks().forEach(t => t.stop());
                return;
            }
            let rec;
            try {
                rec = new MediaRecorder(stream);
            }
            catch (e) {
                stream.getTracks().forEach(t => t.stop());
                throw e;
            }
            recorder.current = rec;
            const chunks = [];
            rec.ondataavailable = e => { if (e.data.size)
                chunks.push(e.data); };
            rec.onerror = () => {
                if (recorder.current !== rec)
                    return;
                discardRecording();
                setError(new Error("Не удалось записать голосовое сообщение"));
            };
            recordingTimer.current = setTimeout(() => { if (rec.state !== "inactive")
                rec.stop(); }, 290000);
            rec.onstop = async () => {
                if (recorder.current !== rec || !alive.current)
                    return;
                discardRecording();
                if (!chunks.length) {
                    setError(new Error("Запись пустая. Попробуйте ещё раз."));
                    return;
                }
                voiceBusy.current = true;
                setPreparingVoice(true);
                try {
                    const result = await upload("/voice", new File(chunks, "voice.webm", { type: rec.mimeType }));
                    if (alive.current)
                        setVoice(result);
                }
                catch (e) {
                    if (alive.current)
                        setError(e);
                }
                finally {
                    voiceBusy.current = false;
                    if (alive.current)
                        setPreparingVoice(false);
                }
            };
            rec.start();
            setRecording(performance.now());
        }
        catch (e) {
            discardRecording();
            if (alive.current)
                setError(e);
        }
        finally {
            voiceBusy.current = false;
            if (alive.current)
                setPreparingVoice(false);
        }
    }
    async function chooseMusic() { setAttachMenu(false); try {
        setMusicChoices((await get(`/users/${me()?.id}/music?limit=50`)).items);
    }
    catch (e) {
        setError(e);
    } }
    function attachLocation() { setAttachMenu(false); navigator.geolocation.getCurrentPosition(p => { if (!alive.current || sending.current)
        return; setText(old => `${old}\nhttps://www.openstreetmap.org/?mlat=${p.coords.latitude.toFixed(5)}&mlon=${p.coords.longitude.toFixed(5)}`); }, e => setError(new Error(e.message)), { timeout: 15000 }); }
    useEffect(() => { setForward(null); setEditing(null); setReply(null); setMenu(null); setSelected([]); setVideo(null); setVideoPicker(false); setGiftPicker(false); setServicePicker(false); setShowStickers(false); setShowSearch(false); setSearch(""); }, [id]);
    useEffect(() => { const close = (e) => { if (!e.target?.closest?.(".message-actions"))
        setMenu(null); }; const esc = (e) => { if (e.key === "Escape") {
        setMenu(null);
    } }; document.addEventListener("pointerdown", close); document.addEventListener("keydown", esc); return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", esc); }; }, []);
    function updateMessage(m) {
        setMsgs(xs => xs?.map(x => {
            if (x.id === m.id)
                return m;
            if (x.reply?.id !== m.id)
                return x;
            return { ...x, reply: m.deleted_at ? { id: m.id, deleted: true } : { ...x.reply, deleted: false, author_id: m.sender_id, snippet: Array.from(m.body || "").slice(0, 160).join("") } };
        }) ?? null);
        setReply(x => x?.id === m.id ? (m.deleted_at ? null : m) : x);
        setPinned(x => x?.id === m.id ? m : x);
    }
    const [anchor, setAnchor] = useState(null);
    const jumpSeq = useRef(0);
    useEffect(() => () => { jumpSeq.current++; }, [id]);
    async function jump(mid) {
        const seq = ++jumpSeq.current;
        try {
            if (!msgs?.some(m => m.id === mid && !m.deleted_at)) {
                const page = await get(`/conversations/${id}/messages?around=${mid}`);
                if (seq !== jumpSeq.current)
                    return;
                setMsgs(xs => {
                    const merged = new Map(page.items.map(m => [m.id, m]));
                    for (const m of xs ?? [])
                        merged.set(m.id, m);
                    return [...merged.values()].sort((a, b) => a.id - b.id);
                });
            }
            setShowSearch(false);
            setAnchor(mid);
        }
        catch (e) {
            if (seq !== jumpSeq.current)
                return;
            if (e instanceof ApiError && e.status === 404) {
                setMsgs(xs => xs?.map(x => x.reply?.id === mid ? { ...x, reply: { id: mid, deleted: true } } : x) ?? null);
            }
            else
                setError(e);
        }
    }
    useEffect(() => on("message_updated", (m) => { if (m.conversation_id === id)
        updateMessage(m); }), [id]);
    function edit(m) { if (sending.current)
        return; setEditText(m.body || ""); setEditing(m); setReply(null); setMenu(null); }
    function cancelEdit() { setEditing(null); setEditText(""); }
    async function remove(m) { setMenu(null); if (!confirm(t("trash.remove")))
        return; try {
        updateMessage(await del(`/conversations/${id}/messages/${m.id}`));
        if (editing?.id === m.id)
            cancelEdit();
    }
    catch (e) {
        setError(e);
    } }
    async function star(mid) {
        const important = !stars.ids.includes(mid);
        setMenu(null);
        if (await stars.change(mid, important))
            setNotice(important ? t("stars.saved") : t("stars.removed"));
    }
    async function copy(value) { try {
        await navigator.clipboard.writeText(value);
        setNotice("Текст скопирован");
        setMenu(null);
    }
    catch (e) {
        setError(e);
    } }
    async function copyLink(value) { setMenu(null); try {
        await navigator.clipboard.writeText(value);
        setNotice("Ссылка скопирована");
        setLinksToCopy(null);
        setCopyManually(false);
    }
    catch {
        setLinksToCopy([value]);
        setCopyManually(true);
    } }
    function chooseLink(body) { const links = messageLinks(body); setMenu(null); setCopyManually(false); if (links.length === 1)
        void copyLink(links[0]);
    else if (links.length > 1)
        setLinksToCopy(links); }
    useEffect(() => { setLinksToCopy(null); setCopyManually(false); }, [id]);
    const sending = useRef(false);
    useLocale();
    const [msgs, setMsgs] = useState(null);
    const reactions = useReactions(id, (msgs ?? []).filter(m => !m.deleted_at && m.kind === "text").map(m => m.id));
    const [conv, setConv] = useState(null);
    const [sent, setSent] = useState(() => firstSent?.chat === id && firstSent.owner === me()?.id && firstSent.until > Date.now() ? firstSent.message : null);
    useLayoutEffect(() => {
        if (!sent || !msgs)
            return;
        if (firstSent?.message === sent)
            firstSent = null;
        animateSocial(document.querySelector("#message-" + sent + ".mine"), "messages");
        setSent(null);
    }, [sent, msgs]);
    const [nativeCall, setNativeCall] = useState(() => { const value = new URLSearchParams(location.search).get("call"); return value === "audio" || value === "video" ? value : null; });
    const text = editing ? editText : cloud.text;
    const setText = editing ? setEditText : cloud.setText;
    const [error, setError] = useState(null);
    const [typing, setTyping] = useState(false);
    const log = useRef(null);
    const chatKey = me()?.id + "/" + id;
    const follow = useRef(!readingOffsets.has(chatKey));
    const initial = useRef(true);
    function rememberOffset() {
        const el = log.current;
        if (!el || !msgs || el.clientHeight === 0)
            return;
        follow.current = el.scrollHeight - el.clientHeight - el.scrollTop <= 32;
        readingOffsets.delete(chatKey);
        if (!follow.current)
            readingOffsets.set(chatKey, el.scrollTop);
        if (readingOffsets.size > 60)
            readingOffsets.delete(readingOffsets.keys().next().value);
    }
    useLayoutEffect(() => {
        const el = log.current;
        if (!el)
            return;
        const observer = new ResizeObserver(() => { if (follow.current)
            el.scrollTop = el.scrollHeight; });
        observer.observe(el);
        return () => observer.disconnect();
    }, [id]);
    const lastTyping = useRef(0);
    const docInput = useRef(null);
    const [sticker, setSticker] = useState(null);
    const [showStickers, setShowStickers] = useState(false);
    const [pinned, setPinned] = useState(null);
    async function loadPin() { const r = await get(`/conversations/${id}/pin`); setPinned(r.items[0] ?? null); }
    async function pin(message_id) { try {
        await put(`/conversations/${id}/pin`, { message_id });
        await loadPin();
    }
    catch (e) {
        setError(e);
    } }
    useEffect(() => { setPinned(null); void loadPin().catch(setError); return on("conversation_pin", (d) => { if (d.conversation_id === id)
        void loadPin().catch(setError); }); }, [id]);
    useEffect(() => {
        setMsgs(null);
        get(`/conversations/${id}/messages?limit=50`).then((r) => setMsgs(r.items.slice().reverse()), setError);
        // Merge server watermarks monotonically, including a read that races the initial fetch.
        let recent;
        const syncConversation = () => get(`/conversations?conversation_id=${id}`).then(r => {
            const next = r.items.find(c => c.id === id);
            if (!next)
                return;
            setConv(old => ({ ...next, peer_read_id: Math.max(next.peer_read_id ?? 0, old?.peer_read_id ?? 0, recent && next.peer?.id === recent.user_id ? recent.up_to : 0) }));
        }, () => { });
        void syncConversation();
        const offReconnect = on("realtime_connected", syncConversation);
        const offRead = on("read", (d) => {
            if (d.conversation_id !== id || d.user_id === me()?.id || !Number.isSafeInteger(d.up_to))
                return;
            if (!recent || d.up_to > recent.up_to)
                recent = d;
            setConv(c => c?.kind === "direct" && c.peer?.id === d.user_id && (c.peer_read_id ?? 0) < d.up_to ?
                { ...c, peer_read_id: d.up_to } : c);
        });
        let t;
        const offMsg = on("message", (m) => {
            if (m.conversation_id !== id)
                return;
            setMsgs((xs) => (xs && !xs.some((x) => x.id === m.id) ? [...xs, m] : xs));
            if (m.sender_id !== me()?.id) {
                setTyping(false);
                clearTimeout(t);
            } // дописал — уже не печатает
        });
        const offTyping = on("typing", (d) => {
            if (d.conversation_id !== id)
                return;
            setTyping(true);
            clearTimeout(t);
            t = window.setTimeout(() => setTyping(false), 4000);
        });
        return () => { offReconnect(); offRead(); offMsg(); offTyping(); clearTimeout(t); };
    }, [id]);
    useLayoutEffect(() => {
        const el = log.current;
        if (!el || !msgs)
            return;
        if (initial.current || follow.current) {
            el.scrollTop = follow.current ? el.scrollHeight : (readingOffsets.get(chatKey) ?? 0);
            initial.current = false;
            rememberOffset();
        }
    }, [msgs?.length]);
    useEffect(() => {
        const last = msgs?.[msgs.length - 1];
        if (last && last.sender_id !== me()?.id)
            post(`/conversations/${id}/read`, { up_to: last.id }).catch(() => { });
    }, [msgs?.length]);
    useEffect(() => {
        if (anchor === null)
            return;
        const target = document.getElementById("message-" + anchor);
        target?.scrollIntoView({ block: "center" });
        target?.focus({ preventScroll: true });
        setAnchor(null);
    }, [anchor]);
    async function send(e) {
        e.preventDefault();
        if (readonly || sending.current || submitting || recording || voiceBusy.current || videoPicker || files.pending || (!text.trim() && !files.items.length && !sticker && !track && !voice && !video))
            return;
        sending.current = true;
        setSubmitting(true);
        setError(null);
        try {
            if (editing) {
                const m = await put(`/conversations/${id}/messages/${editing.id}`, { body: text });
                updateMessage(m);
                cancelEdit();
                return;
            }
            const body = text, reply_to_id = reply?.id;
            if (body.length > 4000)
                throw new ApiError(400, "message_too_long", "Сообщение превышает 4000 символов.");
            const attachments = [...files.references(), ...(sticker ? [{ kind: "photo", id: sticker.id }] : []), ...(track ? [{ kind: "track", id: track.id }] : []), ...(voice ? [{ kind: "voice", id: voice.id }] : []), ...(video ? [{ kind: "video", id: video.id }] : [])];
            if (attachments.length > MAX_CHAT_FILES)
                throw new ApiError(400, "attachment_limit", `Можно отправить до ${MAX_CHAT_FILES} вложений в одном сообщении.`);
            const payload = JSON.stringify({ id, body, attachments, reply_to_id });
            if (delivery.current?.payload !== payload)
                delivery.current = { payload, id: crypto.randomUUID() };
            const m = await post(`/conversations/${id}/messages`, { body, attachments, reply_to_id, client_id: delivery.current.id });
            follow.current = true;
            readingOffsets.delete(chatKey);
            setSent(m.id);
            files.clear();
            delivery.current = null;
            setTrack(null);
            setVoice(null);
            setVideo(null);
            setReply(null);
            cloud.clearSent(body);
            setSticker(null);
            setMsgs((xs) => (xs && !xs.some((x) => x.id === m.id) ? [...xs, m] : xs));
        }
        catch (err) {
            setError(err);
        }
        finally {
            sending.current = false;
            setSubmitting(false);
        }
    }
    function input(e) {
        setText(e.target.value);
        if (Date.now() - lastTyping.current > 3000) {
            lastTyping.current = Date.now();
            sendTyping(id);
        }
    }
    const legacyStars = (msgs ?? []).filter(m => !m.deleted_at && m.kind !== "service" && stars.legacy.includes(m.id)).map(m => m.id);
    useEffect(() => {
        const target = Number(new URLSearchParams(location.search).get("message"));
        if (msgs !== null && Number.isSafeInteger(target) && target > 0)
            void jump(target);
    }, [id, msgs === null]);
    const self = me()?.id;
    const encrypted = cloud.saved?.encrypted || msgs?.some(m => m.encrypted);
    const translator = useChatTranslator(id, self, !!encrypted);
    const readonly = cloud.saved?.channel && cloud.saved.role === "member";
    useEffect(() => { if (readonly && recording)
        discardRecording(); }, [readonly, recording]);
    // The existing document flow preserves GIF frames and chat access checks.
    // Never add a regular document to an encrypted chat on behalf of the user.
    const attachLive = !cloud.saved || encrypted || readonly || editing ? undefined : async (file) => {
        if (!alive.current || sending.current || currentConversation.current !== id || self !== me()?.id)
            return;
        const extra = [sticker, track, voice, video].filter(Boolean).length;
        if (files.items.length + extra >= MAX_CHAT_FILES)
            throw Error("Удалите одно из вложений и повторите.");
        setShowStickers(false);
        setGiftPicker(false);
        await files.add([file], "document", extra);
    };
    const canCompose = !editing && !readonly && !submitting && !encrypted;
    const canSchedule = !editing && !encrypted && cloud.saved && text.trim() && !reply && !files.items.length && !files.pending && !sticker && !track && !video && !voice && !recording && !preparingVoice;
    function insertTemplate(value) {
        if (!canCompose || sending.current)
            return;
        if ((text + value).length + (text ? 1 : 0) > 4000) {
            setNotice("Не хватает места для шаблона. Сократите сообщение.");
            return;
        }
        setText(old => old ? old + "\n" + value : value);
    }
    const visibleMessages = (msgs ?? []).filter(m => !showSearch || !search || m.body?.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
    return (h("section", { class: "chat" },
        h("header", { class: "chat-top" },
            h("a", { href: "/im", "aria-label": "\u0412\u0441\u0435 \u0434\u0438\u0430\u043B\u043E\u0433\u0438" },
                h(Icon, { name: "close" })),
            conv?.peer && h(Avatar, { user: conv.peer }),
            h("div", { class: "chat-identity" },
                h("h1", null,
                    h("button", { type: "button", class: "chat-title-toggle", "aria-expanded": titleOpen, title: conv ? title(conv) : "Диалог", onClick: () => expandTitle(!titleOpen) }, conv ? title(conv) : "Диалог")),
                h(AccountBadge, { id: conv?.peer?.id, compact: true }),
                h(AccountSubtitle, { id: conv?.peer?.id }),
                conv?.peer && h(PeerIdentity, { key: conv.peer.id, user: conv.peer })),
            conv?.peer && h("button", { class: "icon-btn", "aria-label": "\u041F\u043E\u0437\u0432\u043E\u043D\u0438\u0442\u044C", onClick: () => startCall(conv.peer) },
                h(Icon, { name: "phone" })),
            h("button", { class: "icon-btn", "aria-label": "\u041F\u043E\u0438\u0441\u043A \u043F\u043E \u0437\u0430\u0433\u0440\u0443\u0436\u0435\u043D\u043D\u044B\u043C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F\u043C", "aria-expanded": showSearch, onClick: () => setShowSearch(!showSearch) },
                h(Icon, { name: "search" })),
            conv && h(ChatTools, { sync: canCompose ? cloud.sync : undefined, insertTemplate: canCompose ? insertTemplate : undefined, role: cloud.saved?.role, event: !!conv.event_id, encrypted: encrypted, changed: cloud.reload, translation: translator.panel, restore: updateMessage, key: id, id: id, group: conv.kind === "group" })),
        translator.banner,
        nativeCall && conv?.peer && h("div", { class: "music-panel" },
            h("p", null,
                nativeCall === "video" ? "Видеозвонок" : "Аудиозвонок",
                ": ",
                title(conv)),
            h("button", { class: "primary", onClick: () => { const video = nativeCall === "video"; setNativeCall(null); history.replaceState(null, "", location.pathname); startCall(conv.peer, video); } }, "\u041D\u0430\u0447\u0430\u0442\u044C \u0437\u0432\u043E\u043D\u043E\u043A"),
            h("button", { class: "ghost", onClick: () => { setNativeCall(null); history.replaceState(null, "", location.pathname); } }, "\u041E\u0442\u043C\u0435\u043D\u0430")),
        showSearch && h("div", { class: "chat-search-box" },
            h("input", { autoFocus: true, type: "search", "aria-label": "\u041F\u043E\u0438\u0441\u043A \u043F\u043E \u0437\u0430\u0433\u0440\u0443\u0436\u0435\u043D\u043D\u044B\u043C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F\u043C", placeholder: "\u041F\u043E\u0438\u0441\u043A \u043F\u043E \u0437\u0430\u0433\u0440\u0443\u0436\u0435\u043D\u043D\u044B\u043C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F\u043C", value: search, onInput: e => setSearch(e.currentTarget.value), onKeyDown: e => { if (e.key === "Escape" && !search)
                    setShowSearch(false); } }),
            !search && h(SearchLens, { messages: true }),
            !!search && msgs && !visibleMessages.length && h("p", { role: "status" }, "\u0421\u0440\u0435\u0434\u0438 \u0437\u0430\u0433\u0440\u0443\u0436\u0435\u043D\u043D\u044B\u0445 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0439 \u0441\u043E\u0432\u043F\u0430\u0434\u0435\u043D\u0438\u0439 \u043D\u0435\u0442")),
        reactions.failed && h("button", { class: "link", onClick: () => void reactions.refresh() }, t("chat.retryReactions")),
        stars.error && h("div", null,
            h(ErrorLine, { error: stars.error }),
            h("button", { class: "link", onClick: () => void stars.refresh() }, t("stars.reload"))),
        legacyStars.length > 0 && h("p", null,
            t("stars.local"),
            ": ",
            legacyStars.length,
            ". ",
            h("button", { disabled: !stars.ready || stars.migrating, onClick: () => void stars.migrate(legacyStars) }, stars.migrating ? t("stars.moving") : t("stars.import"))),
        notice && h("p", { role: "status" },
            notice,
            " ",
            h("button", { class: "link", onClick: () => setNotice("") }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C")),
        linksToCopy && h(ChatDialog, { title: "\u0421\u0441\u044B\u043B\u043A\u0438 \u0432 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0438", close: () => setLinksToCopy(null) }, copyManually ? h(Fragment, null,
            h("p", null, "\u0411\u0440\u0430\u0443\u0437\u0435\u0440 \u043D\u0435 \u0440\u0430\u0437\u0440\u0435\u0448\u0438\u043B \u043A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u043D\u0438\u0435. \u0412\u044B\u0434\u0435\u043B\u0438\u0442\u0435 \u0441\u0441\u044B\u043B\u043A\u0443 \u0438 \u0441\u043A\u043E\u043F\u0438\u0440\u0443\u0439\u0442\u0435 \u0435\u0451 \u0432\u0440\u0443\u0447\u043D\u0443\u044E."),
            h("input", { "aria-label": "\u0421\u0441\u044B\u043B\u043A\u0430 \u0434\u043B\u044F \u043A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u043D\u0438\u044F", readOnly: true, value: linksToCopy[0], onFocus: e => e.currentTarget.select() })) : h("div", { class: "chat-choice-list" }, linksToCopy.map(link => h("button", { key: link, onClick: () => void copyLink(link), "aria-label": `Копировать ссылку ${link}`, style: "text-align:left;overflow-wrap:anywhere" },
            h("span", null, link))))),
        selected.length > 0 && h("div", { class: "message-selection" },
            h("strong", null,
                "\u0412\u044B\u0431\u0440\u0430\u043D\u043E: ",
                selected.length),
            h("button", { class: "primary", onClick: () => copy((msgs || []).filter(m => selected.includes(m.id)).map(m => m.body || "").join("\n")) }, "\u041A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u0442\u0435\u043A\u0441\u0442"),
            !encrypted && selected.length === 1 && msgs?.some(m => selected.includes(m.id) && m.body && !m.encrypted && !m.deleted_at) && h("button", { class: "ghost", onClick: () => openBotPanel(msgs?.find(m => selected.includes(m.id) && !m.encrypted && !m.deleted_at)?.body || "") }, "\u0412 \u0437\u0430\u0434\u0430\u0447\u0443 Mango"),
            h("button", { class: "ghost", onClick: () => setSelected([]) }, "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C \u0432\u044B\u0431\u043E\u0440")),
        forward && h(MessageForward, { key: `${id}:${forward.id}`, message: forward, close: () => setForward(null), sent: m => {
                if (currentConversation.current !== id)
                    return;
                setForward(null);
                setNotice("Сообщение переслано");
                if (m.conversation_id === id)
                    setMsgs(xs => xs && !xs.some(x => x.id === m.id) ? [...xs, m] : xs);
            } }),
        conv?.event_id && h("p", { class: "muted" },
            "\u0427\u0430\u0442 \u043F\u043E\u0445\u043E\u0434\u0430: \u0432 \u043D\u0451\u043C \u0432\u0441\u0435, \u043A\u0442\u043E \u0438\u0434\u0451\u0442. ",
            h("a", { href: `/events/${conv.event_id}` }, "\u0421\u0442\u0440\u0430\u043D\u0438\u0446\u0430 \u043F\u043E\u0445\u043E\u0434\u0430")),
        h(ErrorLine, { error: error }),
        pinned && h("aside", { class: "music-panel" },
            h("strong", null, "\u0417\u0430\u043A\u0440\u0435\u043F\u043B\u0451\u043D\u043D\u043E\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435"),
            h("p", null, preview(pinned)),
            pinned.attachments.filter(a => a.kind === "photo").map(a => h("img", { src: a.thumb_url ?? a.url, alt: "", style: "max-height:100px" })),
            h("button", { class: "link", onClick: () => document.getElementById(`message-${pinned.id}`)?.scrollIntoView({ block: "center" }) }, "\u041F\u0435\u0440\u0435\u0439\u0442\u0438"),
            h("button", { class: "link", onClick: () => pin(0) }, "\u041E\u0442\u043A\u0440\u0435\u043F\u0438\u0442\u044C")),
        h("div", { ref: log, class: "chat-log", tabIndex: 0, role: "log", "aria-label": "\u0418\u0441\u0442\u043E\u0440\u0438\u044F \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0439", "aria-live": "polite", onScroll: rememberOffset },
            msgs === null ? h(Loading, null) : visibleMessages.map((m, index) => (m.kind === "service" ? h("p", { key: m.id, class: "msg-service" }, m.body) : (h("div", { tabIndex: -1, id: `message-${m.id}`, key: m.id, class: m.sender_id === self ? "msg mine" : "msg" },
                (index === 0 || new Date(visibleMessages[index - 1]?.created_at).toDateString() !== new Date(m.created_at).toDateString()) && h("div", { class: "chat-day" }, new Date(m.created_at).toLocaleDateString("ru-RU", { day: "numeric", month: "long" })),
                h("div", { class: "message-author" },
                    m.sender_id === self ? fullName(me()) : conv?.peer?.id === m.sender_id ? fullName(conv.peer) : `Участник #${m.sender_id}`,
                    h(AccountBadge, { id: m.sender_id, compact: true }),
                    stars.ids.includes(m.id) && " ★"),
                (m.sender_id === self ? me() : conv?.peer?.id === m.sender_id ? conv.peer : null) && h("div", { class: "message-avatar" },
                    h(Avatar, { user: (m.sender_id === self ? me() : conv.peer) })),
                selected.includes(m.id) && h("span", { class: "badge" }, "\u0412\u044B\u0431\u0440\u0430\u043D\u043E"),
                m.reply && !m.deleted_at && (m.reply.deleted ? h("em", null, t("chat.deletedOriginal")) :
                    h("button", { class: "reply-preview", title: t("chat.jump"), onClick: () => void jump(m.reply.id) },
                        h("strong", null, m.reply.author || "#" + m.reply.author_id),
                        " ",
                        m.reply.snippet || t("chat.attachment"))),
                m.encrypted ? h("em", null, "\u0417\u0430\u0448\u0438\u0444\u0440\u043E\u0432\u0430\u043D\u043D\u043E\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435") : m.body && h(ServiceCard, { body: m.body }),
                translator.translation(m),
                m.attachments.map((a) => (a.kind === "photo" ? h(ChatPhoto, { key: a.id, photo: a, photos: m.attachments.filter(item => item.kind === "photo"), message: m, sender: m.sender_id === self ? me() : conv?.peer?.id === m.sender_id ? conv.peer : null, onReply: () => { if (sending.current)
                        return; setReply(m); if (editing)
                        cancelEdit(); } }) :
                    a.kind === "video" ? h(PrivateVideo, { key: a.id, url: a.url }) :
                        a.kind === "track" ? h("span", { key: a.id, class: "track" },
                            a.artist,
                            " \u2014 ",
                            a.title,
                            " ",
                            h("audio", { controls: true, preload: "none", src: a.url })) :
                            !m.deleted_at && !m.encrypted && liveDoc(a) ? h(LivePlayer, { key: a.id, doc: a }) :
                                a.kind === "document" ? h(DocList, { key: a.id, docs: [{ id: a.id, title: a.title ?? "Документ", ext: a.ext ?? "", size: a.size ?? 0, url: a.url }] }) :
                                    h("div", { key: a.id },
                                        h(VoiceNote, { url: a.url, seconds: a.duration_sec ?? 0 }),
                                        a.kind === "voice" && !m.encrypted && !m.deleted_at && !encrypted && cloud.saved && h(VoiceTranscript, { voice: a.id, id: id, mid: m.id, own: m.sender_id === self })))),
                !m.deleted_at && h(ReactionBar, { state: reactions, self: self, mid: m.id }),
                h("div", { class: "message-meta" },
                    h("span", { class: "message-time", title: new Date(m.created_at).toLocaleString("ru-RU") },
                        new Date(m.created_at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }),
                        m.edited_at && !m.deleted_at && " · изменено"),
                    m.sender_id === self && !m.deleted_at && conv && h(MessageReceipt, { read: conv.kind === "direct" && !!conv.peer && (conv.peer_read_id ?? 0) >= m.id }),
                    m.sender_id !== self && !m.deleted_at && h(MessageReport, { key: m.id, id: m.id, encrypted: m.encrypted })),
                !m.deleted_at && m.encrypted && m.sender_id === self && h("button", { class: "ghost", onClick: () => void remove(m) }, t("trash.delete")),
                !m.deleted_at && !m.encrypted && h("div", { class: "message-actions" },
                    h("button", { class: "icon-btn", "aria-label": "\u0414\u0435\u0439\u0441\u0442\u0432\u0438\u044F \u0441 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435\u043C", "aria-expanded": menu === m.id, onClick: () => setMenu(menu === m.id ? null : m.id) }, "\u2022\u2022\u2022"),
                    menu === m.id && h("div", { class: "message-menu" },
                        h("button", { disabled: submitting || readonly, onClick: () => { setReply(m); setMenu(null); if (editing)
                                cancelEdit(); } },
                            "\u21A9 ",
                            t("chat.reply")),
                        (m.body || m.attachments.length > 0) && h("button", { onClick: () => { setMenu(null); setForward(m); } }, "\u2197 \u041F\u0435\u0440\u0435\u0441\u043B\u0430\u0442\u044C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435"),
                        h("button", { disabled: !stars.ready || stars.pending.includes(m.id) || stars.migrating, onClick: () => void star(m.id) },
                            "\u2606 ",
                            stars.ids.includes(m.id) ? t("stars.remove") : t("stars.add")),
                        m.body && h("button", { onClick: () => copy(m.body) }, "\u041A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u0442\u0435\u043A\u0441\u0442"),
                        m.body && messageLinks(m.body).length > 0 && h("button", { onClick: () => chooseLink(m.body) },
                            "\u041A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u0441\u0441\u044B\u043B\u043A\u0443",
                            messageLinks(m.body).length > 1 ? "…" : ""),
                        m.sender_id === self && !readonly && h("button", { onClick: () => edit(m) },
                            h(Icon, { name: "edit" }),
                            "\u0420\u0435\u0434\u0430\u043A\u0442\u0438\u0440\u043E\u0432\u0430\u0442\u044C"),
                        m.sender_id === self && h("button", { class: "danger", onClick: () => remove(m) },
                            h(Icon, { name: "trash" }),
                            "\u0423\u0434\u0430\u043B\u0438\u0442\u044C"),
                        h("button", { onClick: () => { setSelected(xs => xs.includes(m.id) ? xs.filter(x => x !== m.id) : [...xs, m.id]); setMenu(null); } }, "\u0412\u044B\u0431\u0440\u0430\u0442\u044C"),
                        h("button", { onClick: () => { void pin(m.id); setMenu(null); } }, "\u0417\u0430\u043A\u0440\u0435\u043F\u0438\u0442\u044C"))))))),
            typing && h("p", { class: "muted typing" }, "\u043F\u0435\u0447\u0430\u0442\u0430\u0435\u0442\u2026")),
        readonly && h("p", { class: "chat-feedback" }, "\u042D\u0442\u043E \u043A\u0430\u043D\u0430\u043B. \u041F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u0442\u044C \u043C\u043E\u0433\u0443\u0442 \u0442\u043E\u043B\u044C\u043A\u043E \u0430\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0442\u043E\u0440\u044B."),
        h("fieldset", { class: "chat-composer", hidden: readonly, disabled: submitting || readonly },
            !editing && (cloud.controls || canSchedule) && h("div", { class: "chat-compose-tools" },
                cloud.controls,
                canSchedule &&
                    h(ScheduleDraft, { id: id, body: text, done: (body, date) => {
                            cloud.clearSent(body);
                            setNotice("Отправка запланирована на " + date.toLocaleString("ru-RU"));
                        } })),
            videoPicker && h(ChatDialog, { title: "\u0412\u0438\u0434\u0435\u043E\u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435", close: () => setVideoPicker(false) },
                h(VideoRecorder, { key: id, close: () => setVideoPicker(false), done: v => { setVideo(v); setVideoPicker(false); } })),
            giftPicker && conv?.peer && h(ChatDialog, { title: "\u041F\u043E\u0434\u0430\u0440\u043E\u043A \u0441\u043E\u0431\u0435\u0441\u0435\u0434\u043D\u0438\u043A\u0443", close: () => setGiftPicker(false) },
                h(ChatGifts, { key: id, attach: attachLive, recipient: conv.peer.id, close: () => setGiftPicker(false) })),
            h("div", { class: "chat-ai-helper" }, !encrypted && cloud.saved && h(AIText, { text: text, apply: value => { if (alive.current && !sending.current)
                    setText(value); } })),
            showStickers && h(ChatDialog, { title: "\u0421\u0442\u0438\u043A\u0435\u0440\u044B", close: () => setShowStickers(false) },
                h(CustomStickers, { key: id, attach: attachLive, select: x => { setSticker(x); setShowStickers(false); } })),
            !editing && text.trim().length > 1 && suggestions.some(x => x.title.toLocaleLowerCase().includes(text.trim().toLocaleLowerCase())) && h("div", { class: "chat-sticker-suggestions" }, suggestions.filter(x => x.title.toLocaleLowerCase().includes(text.trim().toLocaleLowerCase())).slice(0, 5).map(x => h("button", { title: x.title, onClick: () => { setSticker(x); setText(""); } },
                h("img", { src: x.url, alt: x.title })))),
            h(ChatFileDraft, { files: files, disabled: submitting }),
            files.items.some(item => item.kind === "document") && h(DocumentHint, null),
            track && h(DraftAttachment, { title: track.title, icon: "music", remove: () => setTrack(null) }),
            video && h("div", null,
                h(PrivateVideo, { key: video.id, url: video.url }),
                h("button", { onClick: () => setVideo(null) }, "\u0423\u0431\u0440\u0430\u0442\u044C \u0432\u0438\u0434\u0435\u043E")),
            attachMenu && h(ChatDialog, { title: "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0432 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435", close: () => setAttachMenu(false) },
                h("div", { class: "chat-attachment-grid" },
                    h(AttachmentOption, { icon: "photo", title: "\u0424\u043E\u0442\u043E", description: "\u0418\u0437 \u0433\u0430\u043B\u0435\u0440\u0435\u0438 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0430", action: () => { photoInput.current?.click(); setAttachMenu(false); } }),
                    h(AttachmentOption, { icon: "music", title: "\u041C\u0443\u0437\u044B\u043A\u0430", description: "\u0418\u0437 \u0432\u0430\u0448\u0435\u0439 \u043C\u0435\u0434\u0438\u0430\u0442\u0435\u043A\u0438", action: chooseMusic }),
                    h(AttachmentOption, { icon: "file", title: "\u0424\u0430\u0439\u043B", description: "\u0424\u043E\u0442\u043E, \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442 \u0438\u043B\u0438 \u0430\u0440\u0445\u0438\u0432", action: () => { docInput.current?.click(); setAttachMenu(false); } }),
                    !encrypted && cloudBox && h(AttachmentOption, { icon: "file", title: "CloudBox", description: "\u0421\u0441\u044B\u043B\u043A\u0430 \u043D\u0430 \u0444\u0430\u0439\u043B \u0438\u043B\u0438 \u043F\u0430\u043F\u043A\u0443", action: () => { setShowCloudBox(true); setAttachMenu(false); } }),
                    h(AttachmentOption, { icon: "grid", title: "\u041C\u0438\u043D\u0438-\u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435", description: "\u0418\u0437 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0430 SocialNet", action: () => { setMiniApps(true); setAttachMenu(false); } }),
                    h(AttachmentOption, { icon: "grid", title: "\u0421\u0435\u0440\u0432\u0438\u0441", description: "\u0420\u0430\u0437\u0434\u0435\u043B SocialNet", action: () => { setServicePicker(true); setAttachMenu(false); } }),
                    conv?.peer && h(AttachmentOption, { icon: "heart", title: "\u041F\u043E\u0434\u0430\u0440\u043E\u043A", description: "\u0414\u043B\u044F \u0441\u043E\u0431\u0435\u0441\u0435\u0434\u043D\u0438\u043A\u0430", action: () => { setGiftPicker(true); setAttachMenu(false); } }),
                    h(AttachmentOption, { icon: "nearby", title: "\u0413\u0435\u043E\u043F\u043E\u0437\u0438\u0446\u0438\u044F", description: "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0442\u043E\u0447\u043A\u0443 \u043D\u0430 \u043A\u0430\u0440\u0442\u0435", action: attachLocation })),
                h(DocumentHint, null),
                h(MeetingDraft, { draft: text, apply: value => { setText(value); setAttachMenu(false); } }),
                h("p", { class: "chat-picker-hint" }, "\u0412\u044B\u0431\u0440\u0430\u043D\u043D\u043E\u0435 \u043F\u043E\u044F\u0432\u0438\u0442\u0441\u044F \u0432 \u0447\u0435\u0440\u043D\u043E\u0432\u0438\u043A\u0435. \u041E\u0442\u043F\u0440\u0430\u0432\u044C\u0442\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435, \u043A\u043E\u0433\u0434\u0430 \u0431\u0443\u0434\u0435\u0442\u0435 \u0433\u043E\u0442\u043E\u0432\u044B.")),
            showCloudBox && cloudBox && canCompose && h(ChatDialog, { title: "CloudBox", close: () => setShowCloudBox(false), back: () => { setShowCloudBox(false); setAttachMenu(true); } },
                h(CloudBoxPicker, { key: chatKey, chat: true, base: cloudBox, draft: text, limit: 4000, disabled: submitting, apply: value => { setText(value); setShowCloudBox(false); } })),
            miniApps && h(ChatDialog, { title: "\u041F\u043E\u0434\u0435\u043B\u0438\u0442\u044C\u0441\u044F \u043C\u0438\u043D\u0438-\u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435\u043C", close: () => setMiniApps(false), back: () => { setMiniApps(false); setAttachMenu(true); } },
                h(ChatMiniApps, { select: value => { setText(old => old ? old + "\n" + value : value); setMiniApps(false); } })),
            servicePicker && h(ChatDialog, { title: "\u041F\u043E\u0434\u0435\u043B\u0438\u0442\u044C\u0441\u044F \u0441\u0435\u0440\u0432\u0438\u0441\u043E\u043C", close: () => setServicePicker(false), back: () => { setServicePicker(false); setAttachMenu(true); } },
                h("p", { class: "chat-picker-intro" }, "\u0427\u0442\u043E \u0445\u043E\u0442\u0438\u0442\u0435 \u043F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0441\u043E\u0431\u0435\u0441\u0435\u0434\u043D\u0438\u043A\u0443?"),
                h("div", { class: "chat-service-icons" }, chatServices.map(s => h("button", { type: "button", class: "chat-service-icon", "aria-label": s.name, title: s.name, "data-label": s.name, onClick: () => { setText(t => `${t ? t + "\n" : ""}Сервис socialnet: ${s.name}\n${s.path}`); setServicePicker(false); } },
                    h(Icon, { name: navIcon(s.path) })))),
                h("p", { class: "chat-picker-hint" }, "\u0421\u0441\u044B\u043B\u043A\u0430 \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u0441\u044F \u0432\u043C\u0435\u0441\u0442\u0435 \u0441 \u0432\u0430\u0448\u0438\u043C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435\u043C.")),
            voice && h("div", { class: "chat-draft-attachment", role: "group", "aria-label": "\u041F\u0440\u0438\u043A\u0440\u0435\u043F\u043B\u0451\u043D\u043D\u043E\u0435 \u0433\u043E\u043B\u043E\u0441\u043E\u0432\u043E\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435" },
                h("span", { class: "chat-tool-symbol" },
                    h(Icon, { name: "message" })),
                h("div", null,
                    h("strong", null, "\u0413\u043E\u043B\u043E\u0441\u043E\u0432\u043E\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435"),
                    h("small", null,
                        duration(voice.duration_sec),
                        " \u00B7 \u0413\u043E\u0442\u043E\u0432\u043E \u043A \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u0435")),
                h("button", { type: "button", class: "icon-btn", "aria-label": "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0433\u043E\u043B\u043E\u0441\u043E\u0432\u043E\u0435 \u0438\u0437 \u0447\u0435\u0440\u043D\u043E\u0432\u0438\u043A\u0430", onClick: () => setVoice(null) },
                    h(Icon, { name: "trash" })),
                h("div", { class: "voice-preview" },
                    h(VoiceNote, { key: voice.id, url: voice.url, seconds: voice.duration_sec }))),
            musicChoices.length > 0 && h(ChatDialog, { title: "\u041F\u0440\u0438\u043A\u0440\u0435\u043F\u0438\u0442\u044C \u043C\u0443\u0437\u044B\u043A\u0443", close: () => setMusicChoices([]) },
                h("div", { class: "chat-choice-list" }, musicChoices.map(t => h("button", { onClick: () => { setTrack(t); setMusicChoices([]); } },
                    h(Icon, { name: "music" }),
                    t.title)))),
            emoji && h("section", { class: "mango-emoji-panel", "aria-label": "\u042D\u043C\u043E\u0434\u0437\u0438" },
                h("div", { class: "emoji-groups" }, Object.keys(emojiSections).map(group => h("button", { key: group, type: "button", "aria-pressed": emojiGroup === group, onClick: () => setEmojiGroup(group) }, group))),
                h("div", { key: emojiGroup, class: "mango-emoji-grid" }, emojiSections[emojiGroup].split(" ").map(icon => h("button", { type: "button", key: icon, onClick: e => {
                        const field = e.currentTarget.closest(".mango-emoji-panel")?.parentElement?.querySelector(".chat-form textarea");
                        const from = field?.selectionStart ?? text.length, to = field?.selectionEnd ?? from;
                        if (text.length + icon.length - (to - from) > 4000) {
                            setNotice("Не хватает места для эмодзи");
                            return;
                        }
                        setText(text.slice(0, from) + icon + text.slice(to));
                        setEmoji(false);
                        requestAnimationFrame(() => { if (field?.isConnected) {
                            field.focus();
                            field.setSelectionRange(from + icon.length, from + icon.length);
                        } });
                    } }, icon)))),
            sticker && h(DraftAttachment, { title: sticker.title, image: sticker.url, remove: () => setSticker(null) }),
            started !== null && recorder.current && h(VoiceMeter, { started: started, stream: recorder.current.stream, stop: recordVoice, cancel: discardRecording }),
            h("form", { class: "chat-form", hidden: recording, onSubmit: send, ...fileDrop(selected => {
                    if (!sending.current)
                        void files.add(selected, "document", [sticker, track, voice, video].filter(Boolean).length).catch(setError);
                }, !!editing || submitting) },
                (editing || reply) && h("div", { class: "message-context" },
                    h("strong", null, editing ? "Редактируемое сообщение" : t("chat.replying")),
                    h("p", null, (editing || reply)?.body || t("chat.attachment")),
                    h("button", { type: "button", "aria-label": "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C", onClick: () => editing ? cancelEdit() : setReply(null) },
                        h(Icon, { name: "close" }))),
                h("input", { ref: docInput, type: "file", accept: attachmentAccept, multiple: true, hidden: true, disabled: submitting, "aria-label": "\u0412\u044B\u0431\u0440\u0430\u0442\u044C \u0444\u0430\u0439\u043B\u044B", onChange: e => { const selected = Array.from(e.currentTarget.files || []); e.currentTarget.value = ""; if (sending.current)
                        return; void files.add(selected, "document", [sticker, track, voice, video].filter(Boolean).length).catch(setError); } }),
                h("input", { ref: photoInput, type: "file", multiple: true, accept: "image/png,image/jpeg,image/gif", hidden: true, disabled: submitting, "aria-label": "\u0412\u044B\u0431\u0440\u0430\u0442\u044C \u0444\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u0438", onChange: e => { const selected = Array.from(e.currentTarget.files || []); e.currentTarget.value = ""; if (sending.current)
                        return; void files.add(selected, "photo", [sticker, track, voice, video].filter(Boolean).length).catch(setError); } }),
                !editing && h("button", { type: "button", class: "icon-btn", "aria-label": "\u041F\u0440\u0438\u043A\u0440\u0435\u043F\u0438\u0442\u044C", "aria-haspopup": "dialog", "aria-expanded": attachMenu, onClick: () => setAttachMenu(true) },
                    h(Icon, { name: "plus" })),
                h("button", { type: "button", class: "icon-btn", "aria-label": "\u0421\u0442\u0438\u043A\u0435\u0440\u044B", title: "\u0421\u0442\u0438\u043A\u0435\u0440\u044B", onClick: () => setShowStickers(true) },
                    h(Icon, { name: "sticker" })),
                h(MessageField, { value: text, onInput: input }),
                h("button", { type: "button", class: "icon-btn", "aria-label": "\u042D\u043C\u043E\u0434\u0437\u0438", title: "\u042D\u043C\u043E\u0434\u0437\u0438", "aria-pressed": emoji, onClick: () => setEmoji(!emoji) },
                    h(Icon, { name: "smile" })),
                !editing && h("button", { type: "button", class: "icon-btn", disabled: recording, "aria-label": "\u0417\u0430\u043F\u0438\u0441\u0430\u0442\u044C \u0432\u0438\u0434\u0435\u043E\u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435", title: "\u0412\u0438\u0434\u0435\u043E\u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435", onClick: () => setVideoPicker(true) },
                    h(Icon, { name: "camera" })),
                !editing && h("button", { type: "button", class: `icon-btn ${recording ? "is-recording" : ""}`, title: recording ? "Закончить запись" : "Голосовое сообщение", "aria-pressed": recording, disabled: videoPicker || preparingVoice, "aria-label": recording ? "Закончить запись" : "Записать голосовое сообщение", onClick: recordVoice },
                    h(Icon, { name: recording ? "stop" : "microphone" })),
                h("button", { class: "primary chat-send", "aria-label": editing ? "Сохранить" : "Отправить", title: editing ? "Сохранить" : "Отправить", disabled: submitting || recording || preparingVoice || videoPicker || files.pending || (editing ? !text.trim() : !text.trim() && !files.items.length && !sticker && !track && !voice && !video) }, editing ? "✓" : "➤")))));
}
function AttachmentOption({ icon, title, description, action }) {
    return h("button", { type: "button", class: "chat-attachment-option", onClick: action },
        h("span", { class: "chat-tool-symbol" },
            h(Icon, { name: icon })),
        h("strong", null, title),
        h("small", null, description));
}
function DraftAttachment({ title, image, icon = "photo", remove }) {
    return h("div", { class: "chat-draft-attachment" },
        image ? h("img", { class: "draft-thumbnail", src: image, alt: "\u041F\u0440\u0435\u0434\u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440 \u0432\u043B\u043E\u0436\u0435\u043D\u0438\u044F" }) : h("span", { class: "chat-tool-symbol" },
            h(Icon, { name: icon })),
        h("div", null,
            h("strong", null, title),
            h("small", null, "\u0413\u043E\u0442\u043E\u0432\u043E \u043A \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u0435")),
        h("button", { type: "button", class: "icon-btn", "aria-label": "Удалить вложение: " + title, onClick: remove },
            h(Icon, { name: "trash" })));
}
// Голосовые закрыты токеном — их нельзя дать <audio> по ссылке, грузим через fetch.
function VoiceNote({ url, seconds }) {
    const [src, setSrc] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const object = useRef(""), alive = useRef(true);
    useEffect(() => () => { alive.current = false; URL.revokeObjectURL(object.current); }, []);
    async function load() {
        if (busy)
            return;
        setBusy(true);
        setError(null);
        try {
            const blob = await fetchBlob(url);
            if (alive.current) {
                object.current = URL.createObjectURL(blob);
                setSrc(object.current);
            }
        }
        catch (e) {
            if (alive.current)
                setError(e);
        }
        finally {
            if (alive.current)
                setBusy(false);
        }
    }
    return h("div", null,
        h(ErrorLine, { error: error }),
        src ? h("audio", { controls: true, autoPlay: true, src: src }) : h("button", { type: "button", class: "chip", disabled: busy, onClick: load }, busy ? "Загружаем…" : "▶ Прослушать · " + duration(seconds)));
}
import { AccountBadge, AccountSubtitle } from "./account-labels.js";
