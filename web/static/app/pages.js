import { celebrate } from "./socialmotion.js";
import { StudioGroup } from "./studio.js";
import { CommunityAnswers } from "./community-answers.js";
import { Calendar } from "./calendar.js";
import { tr } from "./i18n.js";
import { LinkSecuritySetting } from "./link-check.js";
import { FeedWelcome } from "./feedwelcome.js";
import { NotificationActions } from "./notificationactions.js";
import { AdvertisementSlot } from "./advertising.js";
export { CommunitiesPage } from "./communities.js";
import { rememberCommunity } from "./communities.js";
import { sectionState, useMe } from "./session.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { del, get, post, upload } from "./api.js";
import { Composer, PostList, PostView, communityEmoji } from "./posts.js";
import { query } from "./router.js";
import { Avatar, Empty, ErrorLine, Loading, Time, UserLink, useLoad } from "./ui.js";
import { DeleteAccount } from "./legal.js";
import { CommunitySupport } from "./supportcoins.js";
import { CommunityFundraisers } from "./fundraisers.js";
import { Stories } from "./stories.js";
import { SecurityFactor } from "./securityfactor.js";
import { FeedPreferences } from "./feedprefs.js";
import { FeedNews } from "./news.js";
import { CommunitySections } from "./communitysections.js";
import { CommunityApps } from "./appdirectory.js";
import { Icon } from "./shellparts.js";
// ---------- лента, запись, хэштег ----------
const feedLabels = { recommendations: "Умная лента", subscriptions: "По времени", interests: "По интересам", friends: "Друзья", communities: "Сообщества" };
export function FeedPage() {
    const appendPost = useRef();
    const [mode, changeMode] = useState(sectionState.feed);
    function setMode(next) { sectionState.feed = next; changeMode(next); }
    const [topicsRevision, setTopicsRevision] = useState(0);
    const [filtersRevision, setFiltersRevision] = useState(0);
    const revision = topicsRevision + filtersRevision;
    const [settingsOpen, setSettingsOpen] = useState(false);
    const settings = useRef(null);
    const filter = mode === "subscriptions" || mode === "recommendations" ? "Параметры" : feedLabels[mode];
    const [settingsVersion, bumpSettings] = useState(0);
    useEffect(() => {
        const refresh = () => bumpSettings(v => v + 1);
        window.addEventListener("feed-preferences-updated", refresh);
        return () => window.removeEventListener("feed-preferences-updated", refresh);
    }, []);
    return (h("section", { class: "feed-page" },
        h("div", { class: "feed-top-card" },
            h("header", { class: "feed-heading" },
                h("h1", null, "\u041B\u0435\u043D\u0442\u0430"),
                h("nav", { class: "feed-view-tabs", "aria-label": "\u0412\u0438\u0434 \u043B\u0435\u043D\u0442\u044B" }, [["recommendations", "Для вас"], ["subscriptions", "Подписки"]].map(([value, label]) => h("button", { class: mode === value ? "active" : "", "aria-pressed": mode === value, onClick: () => setMode(value) }, label))),
                h("button", { class: "feed-options", "aria-label": "\u041F\u0430\u0440\u0430\u043C\u0435\u0442\u0440\u044B \u043B\u0435\u043D\u0442\u044B", "aria-haspopup": "dialog", onClick: () => { setSettingsOpen(true); settings.current?.showModal(); } },
                    h(Icon, { name: "settings" }),
                    h("span", null, filter))),
            h("dialog", { class: "feed-options-panel", ref: settings, "aria-labelledby": "feed-settings-title", onClose: () => setSettingsOpen(false) },
                h("header", null,
                    h("h2", { id: "feed-settings-title" }, "\u041F\u0430\u0440\u0430\u043C\u0435\u0442\u0440\u044B \u043B\u0435\u043D\u0442\u044B"),
                    h("button", { type: "button", class: "icon-btn", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u043F\u0430\u0440\u0430\u043C\u0435\u0442\u0440\u044B \u043B\u0435\u043D\u0442\u044B", onClick: () => settings.current?.close() }, "\u00D7")),
                h("label", null,
                    "\u0418\u0441\u0442\u043E\u0447\u043D\u0438\u043A",
                    h("select", { value: mode, onChange: e => setMode(e.currentTarget.value) },
                        h("option", { value: "recommendations" }, "\u0420\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0438"),
                        h("option", { value: "subscriptions" }, "\u041F\u043E\u0434\u043F\u0438\u0441\u043A\u0438"),
                        h("option", { value: "interests" }, "\u041F\u043E \u0438\u043D\u0442\u0435\u0440\u0435\u0441\u0430\u043C"),
                        h("option", { value: "friends" }, "\u0414\u0440\u0443\u0437\u044C\u044F"),
                        h("option", { value: "communities" }, "\u0421\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430"))),
                h("p", { class: "muted" }, mode === "recommendations" ? "Учитываем интересы, реакции и просмотренные записи." : "Сначала новые записи"),
                settingsOpen && h(Fragment, null,
                    h(FeedWelcome, { empty: false, key: `topics-${settingsVersion}-${filtersRevision}`, onSaved: () => setTopicsRevision(n => n + 1) }),
                    h("details", { class: "feed-preferences" },
                        h("summary", null, "\u041D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u0438\u043D\u0442\u0435\u0440\u0435\u0441\u044B \u0438 \u0441\u043A\u0440\u044B\u0442\u044B\u0435 \u0437\u0430\u043F\u0438\u0441\u0438"),
                        h(FeedPreferences, { key: `filters-${settingsVersion}-${topicsRevision}`, onSaved: () => setFiltersRevision(n => n + 1) })))),
            h(Stories, null)),
        h(Composer, { compact: true, onPosted: p => appendPost.current?.(p) }),
        h(PostList, { appendRef: appendPost, key: `${mode}:${revision}`, path: `/feed?mode=${mode}`, empty: mode === "interests" ? "Нет записей по вашим интересам. Добавьте хештеги в настройках ленты." : "В этой ленте пока нет записей с учётом ваших фильтров.", header: (_, isEmpty) => h(Fragment, null,
                isEmpty && !settingsOpen && h(FeedWelcome, { empty: true, key: settingsVersion, onSaved: () => setTopicsRevision(n => n + 1) }),
                h(FeedNews, null),
                h(AdvertisementSlot, null)) })));
}
export function PostPage({ id }) {
    const p = useLoad(() => get(`/posts/${id}`), [id]);
    if (p.error)
        return h(ErrorLine, { page: "post", retry: p.reload, error: p.error });
    return p.data ? h(PostView, { initial: p.data }) : h(Loading, null);
}
export function TagPage({ tag }) {
    return (h("section", null,
        h("h1", null,
            "#",
            tag),
        h(PostList, { path: `/hashtags/${encodeURIComponent(tag)}/posts`, empty: "\u0421 \u044D\u0442\u0438\u043C \u0445\u044D\u0448\u0442\u0435\u0433\u043E\u043C \u0437\u0430\u043F\u0438\u0441\u0435\u0439 \u043D\u0435\u0442." })));
}
// ---------- уведомления ----------
import { on } from "./realtime.js";
export const notifText = {
    ticket_update: "Обновление обращения", admin_service: "Служебное уведомление", admin_team: "Личное сообщение от команды SocialNet",
    live_reminder: "скоро начнёт эфир — откройте раздел «Эфиры»",
    like: "оценил(а) вашу запись", comment: "прокомментировал(а) запись", reply: "ответил(а) на комментарий",
    mention: "упомянул(а) вас", friend_request: "хочет добавить вас в друзья", friend_accept: "принял(а) заявку в друзья", friend_accepted: "принял(а) заявку в друзья", message: "отправил(а) вам сообщение",
    gift: "отправил(а) вам подарок", transfer: "перевёл(а) вам монеты", donation: "поддержал(а) сообщество", join_request: "просит вступить в сообщество", video_ready: "Видео обработано и опубликовано",
    hike_application: "подал(а) заявку в поход", hike_approved: "принял(а) вашу заявку в поход", hike_rejected: "отклонил(а) заявку в поход",
    hike_removed: "убрал(а) вас из похода", event_seat: "Освободилось место — вы в походе",
    hike_control_soon: "Через час контрольный срок похода — отметьте возвращение", hike_alert_sent: "Контрольный срок прошёл: доверенным контактам отправлены письма",
    hike_returned: "отметил(а), что группа вернулась",
    plus_renewed: "Подписка «Плюс» продлена ещё на 30 дней", plus_renew_failed: "Не хватило монет на продление «Плюса» — автопродление выключено",
    ride_request: "просится в вашу машину", ride_accepted: "берёт вас в поездку", ride_declined: "не сможет взять вас в поездку",
    ride_left: "передумал(а) ехать с вами", ride_canceled: "отменил(а) поездку",
};
export function NotificationsPage({ onRead }) {
    const list = useLoad(() => get("/notifications?limit=50"), []);
    const [clearing, setClearing] = useState(false);
    const [clearError, setClearError] = useState(null);
    async function clear() {
        if (clearing || !confirm(tr("Очистить все уведомления? Это действие нельзя отменить.")))
            return;
        setClearing(true);
        setClearError(null);
        try {
            await del("/notifications");
            list.reload();
            onRead();
        }
        catch (e) {
            setClearError(e);
        }
        finally {
            setClearing(false);
        }
    }
    useEffect(() => on("notification", () => list.reload()), []);
    useEffect(() => { if (list.data?.unread)
        post("/notifications/read", {}).then(onRead, () => { }); }, [list.data]);
    return (h("section", { class: "notifications-page" },
        h("header", { class: "notifications-heading" },
            h("div", { class: "notifications-heading-main" },
                h("span", { class: "notifications-heading-icon" },
                    h(Icon, { name: "bell" })),
                h("div", null,
                    h("h1", null, tr("Уведомления")),
                    h("p", null, tr("Реакции, ответы и важные события")))),
            h("button", { class: "ghost notifications-clear", disabled: clearing || !list.data?.items.length, onClick: clear, title: !list.data?.items.length ? tr("Нет уведомлений для очистки") : tr("Очистить все уведомления") },
                h(Icon, { name: "trash" }),
                h("span", null, clearing ? tr("Очистка…") : tr("Очистить")))),
        h(ErrorLine, { error: clearError }),
        list.error ? h(ErrorLine, { error: list.error }) : !list.data ? h(Loading, null) : list.data.items.length === 0 ? (h("div", { class: "notifications-empty", role: "status" },
            h("div", { class: "notifications-empty-art", "aria-hidden": "true" },
                h(Icon, { name: "bell" }),
                h("span", null, "\u2713")),
            h("h2", null, tr("Пока нет уведомлений")),
            h("p", null, tr("Здесь появятся реакции на ваши записи, ответы и другие события SocialNet.")),
            h("a", { class: "notifications-feed-link", href: "/" },
                tr("Перейти в ленту"),
                h("span", { "aria-hidden": "true" }, "\u2192")))) : (h("ul", { class: "notif-list" }, list.data.items.map((n) => (h("li", { key: n.id, class: n.read ? "" : "unread" },
            n.actor ? h(Avatar, { user: n.actor, size: 40 }) : h("span", { class: "notifications-event-icon" },
                h(Icon, { name: "bell" })),
            h("span", { class: "notifications-event-copy" },
                n.actor && h(UserLink, { user: n.actor }),
                " ",
                n.post_id ? h("a", { href: `/p/${n.post_id}` }, tr(notifText[n.type] ?? n.type)) : n.event_id ? h("a", { href: `/events/${n.event_id}` }, tr(notifText[n.type] ?? n.type))
                    : n.ride_id ? h("a", { href: `/rides#ride-${n.ride_id}` }, tr(notifText[n.type] ?? n.type)) : tr(notifText[n.type] ?? n.type),
                n.body && h("p", { class: "admin-notification-body" }, n.body),
                n.conversation_id && h("a", { class: "notification-cta", href: `/im/${n.conversation_id}` }, tr("Открыть сообщение →")),
                n.ticket_id && h("a", { class: "notification-cta", href: n.ticket_staff ? `/admin?tab=tickets&ticket=${n.ticket_id}` : `/support?ticket=${n.ticket_id}` }, tr("Открыть обращение →")),
                h("br", null),
                h(Time, { iso: n.created_at })),
            h(NotificationActions, { id: n.id, onChanged: () => { list.reload(); onRead(); } }),
            !n.read && h("span", { class: "notifications-unread-dot", "aria-label": tr("Новое уведомление") }))))))));
}
import { me as spaceUser } from "./session.js";
async function communityRooms(community) {
    const uid = spaceUser()?.id;
    const path = "/static/spaces.js";
    try {
        const { openSpaces } = await import(path);
        if (uid && spaceUser()?.id === uid)
            await openSpaces({ name: "SocialNet", css: "/static/spaces.css", community, valid: () => spaceUser()?.id === uid,
                request: (body) => post("/spaces", body), ice: () => get("/calls/config") });
    }
    catch {
        alert("Обновите страницу, чтобы открыть каналы.");
    }
}
export function CommunityPage({ slug }) {
    const me = useMe();
    const c = useLoad(() => get(`/communities/by-slug/${encodeURIComponent(slug)}`), [slug]);
    useEffect(() => { if (c.data && me)
        rememberCommunity(c.data, me.id); }, [c.data, me?.id]);
    const [msg, setMsg] = useState("");
    const [error, setError] = useState(null);
    if (c.error)
        return h(ErrorLine, { page: "page", retry: c.reload, error: c.error });
    if (!c.data)
        return h(Loading, null);
    const com = c.data;
    async function toggle() {
        setError(null);
        try {
            if (com.my_role) {
                await post(`/communities/${com.id}/leave`);
                setMsg("");
            }
            else {
                const r = await post(`/communities/${com.id}/join`);
                celebrate("subscriptions");
                setMsg(r && r.status === "requested" ? "Заявка отправлена. Администраторы рассмотрят её." : "");
            }
            c.reload();
        }
        catch (e) {
            setError(e);
        }
    }
    const canPost = ["editor", "moderator", "admin", "owner"].includes(com.my_role);
    return (h("section", null,
        h("header", { class: "community-head" },
            h("div", { class: "community-cover" }, com.cover_url && h("img", { src: com.cover_url, alt: "" })),
            h("span", { class: "community-monogram", "aria-hidden": "true" }, com.avatar_url ? h("img", { src: com.avatar_url, alt: "" }) : com.name[0]),
            h("h1", null, com.name),
            h("p", { class: "muted" },
                com.members_count,
                " \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432",
                com.visibility === "closed" ? ", закрытое" : ""),
            com.description && h("p", null, com.description),
            com.my_role !== "owner" && h("button", { class: com.my_role ? "ghost" : "primary", onClick: toggle }, com.my_role ? "Выйти" : com.visibility === "closed" ? "Подать заявку" : "Вступить"),
            ["owner", "admin"].includes(com.my_role) && h("a", { class: "ghost-link", href: `/c/${com.slug}/manage` }, "\u0423\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u043E\u043C"),
            canPost && h("a", { class: "ghost-link", href: `/scheduled?community=${com.id}` }, "\u041E\u0442\u043B\u043E\u0436\u0435\u043D\u043D\u044B\u0435 \u0437\u0430\u043F\u0438\u0441\u0438 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430"),
            msg && h("p", { class: "note" }, msg),
            h(ErrorLine, { error: error }),
            com.my_role && h("button", { class: "bot-launch", type: "button", onClick: () => communityRooms(com.id) }, "\u041A\u0430\u043D\u0430\u043B\u044B \u0438 \u0433\u043E\u043B\u043E\u0441\u043E\u0432\u044B\u0435 \u043A\u043E\u043C\u043D\u0430\u0442\u044B"),
            ["admin", "owner"].includes(com.my_role) && h(EmojiManager, { communityId: com.id })),
        h("nav", { class: "community-jump-links", "aria-label": "\u0421\u043E\u0434\u0435\u0440\u0436\u0438\u043C\u043E\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430" },
            h("a", { href: "#community-posts", "data-external": true }, "\u041F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438"),
            h("a", { href: "#community-materials", "data-external": true }, "\u041C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u044B"),
            h("a", { href: "#community-apps", "data-external": true }, "\u041F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F")),
        h(StudioGroup, { key: com.id + com.my_role, id: com.id }),
        (com.my_role || com.visibility === "open") && h(CommunitySupport, { owner: com.my_role === "owner", key: com.id, id: com.id, name: com.name, admin: ["admin", "owner"].includes(com.my_role) }),
        h(CommunityFundraisers, { communityId: com.id, admin: ["admin", "owner"].includes(com.my_role) }),
        h(CommunityAnswers, { key: com.id, id: com.id }),
        h(Calendar, { community: com.id }),
        h("div", { id: "community-materials" },
            h(CommunitySections, { id: com.id, role: com.my_role })),
        h("div", { id: "community-apps" },
            h(CommunityApps, { id: com.id })),
        h("h2", { id: "community-posts" }, "\u041F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438"),
        h(PostList, { path: `/communities/${com.id}/posts`, empty: com.visibility === "closed" && !com.my_role ? "Записи видят только участники." : "Записей пока нет.", header: (add) => (canPost ? h(Composer, { communityId: com.id, onPosted: add }) : null) })));
}
// EmojiManager — свои эмодзи сообщества (администраторам).
function EmojiManager({ communityId }) {
    const [list, setList] = useState(null);
    const [code, setCode] = useState("");
    const [file, setFile] = useState(null);
    const [error, setError] = useState(null);
    const load = (fresh = false) => communityEmoji(communityId, fresh).then(setList);
    useEffect(() => { load(); }, [communityId]);
    const add = async (e) => {
        e.preventDefault();
        if (!file)
            return;
        setError(null);
        try {
            const m = await upload("/media", file);
            await post(`/communities/${communityId}/emoji`, { shortcode: code, media_id: m.id });
            setCode("");
            setFile(null);
            load(true);
        }
        catch (err) {
            setError(err);
        }
    };
    return (h("details", { class: "create emoji-manager" },
        h("summary", null,
            "\u042D\u043C\u043E\u0434\u0437\u0438 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430",
            list ? ` (${list.length})` : ""),
        list && list.length > 0 && h("ul", { class: "emoji-list" }, list.map((e) => h("li", { key: e.id },
            h("img", { class: "emoji", src: e.url, alt: "", width: 28, height: 28 }),
            " :",
            e.shortcode,
            ":",
            h("button", { class: "link", onClick: () => del(`/communities/${communityId}/emoji/${e.id}`).then(() => load(true), setError) }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C")))),
        h("form", { class: "row", onSubmit: add },
            h("label", null,
                "\u041A\u043E\u0434",
                h("input", { value: code, required: true, pattern: "[a-z0-9_]{2,32}", title: "2\u201332 \u0441\u0438\u043C\u0432\u043E\u043B\u0430: a\u2013z, 0\u20139, _", onInput: (e) => setCode(e.target.value), placeholder: "gora" })),
            h("label", null,
                "\u041A\u0430\u0440\u0442\u0438\u043D\u043A\u0430",
                h("input", { type: "file", accept: "image/png,image/jpeg", required: true, onChange: (e) => setFile(e.target.files?.[0] ?? null) })),
            h("button", { class: "primary" }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C")),
        h("p", { class: "hint" }, "\u0423\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0438 \u0441\u043C\u043E\u0433\u0443\u0442 \u0440\u0435\u0430\u0433\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u044D\u0442\u0438\u043C\u0438 \u044D\u043C\u043E\u0434\u0437\u0438 \u043D\u0430 \u0437\u0430\u043F\u0438\u0441\u0438 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430."),
        h(ErrorLine, { error: error })));
}
// ---------- кошелёк ----------
import { productEvent } from "./productevents.js";
import { WalletGuard, receipt } from "./wallet-guard.js";
import { startPurchase, trackPurchase, finishPurchase } from "./purchase-attempt.js";
import { coins, rubles, PurchaseHistory, paymentLabel } from "./coins.js";
const txKind = { subscription: "Подписка", transfer: "Перевод", gift: "Подарок", donation: "Пожертвование", reward: "Бонус", mint: "Начисление", purchase: "Покупка", payout: "Выплата из сообщества", refund: "Возврат платежа", debt: "Погашение долга" };
export function WalletPage() {
    useEffect(() => { productEvent("store_view"); }, []);
    const w = useLoad(() => get("/wallet"), []);
    const packs = useLoad(() => get("/wallet/packages"), []);
    const [error, setError] = useState(null);
    const [status, setStatus] = useState("");
    const owner = useMe()?.id;
    const buying = useRef(false);
    const paymentId = query("payment");
    const [pending, setPending] = useState(false);
    const [refresh, setRefresh] = useState(0);
    const purchases = useLoad(() => get("/wallet/purchases"), []);
    useEffect(() => {
        if (!paymentId || !packs.data?.enabled)
            return;
        let active = true;
        setStatus("Проверяем платёж…");
        // вернулись со страницы оплаты: сервер сам сверит статус с ЮKassa
        get(`/wallet/purchases/${encodeURIComponent(paymentId)}`).then((p) => {
            if (!active)
                return;
            if (owner)
                finishPurchase(owner, p.package_id, p.id, p.status);
            setStatus(paymentLabel(p));
            w.reload();
            purchases.reload();
        }, e => { if (active) {
            setStatus("");
            setError(e);
        } });
        return () => { active = false; };
    }, [paymentId, refresh, packs.data?.enabled, owner]);
    async function buy(id) {
        if (pending || buying.current || !owner)
            return;
        buying.current = true;
        setPending(true);
        setStatus("");
        setError(null);
        try {
            const key = startPurchase(owner, id);
            productEvent("buy_click");
            const p = await post("/wallet/purchases", {
                package_id: id, idempotency_key: key
            });
            trackPurchase(owner, id, key, p.id, p.status);
            if (p.status !== "pending") {
                setStatus(p.status === "created" ? "Заказ уже создаётся. Повторите проверку через несколько секунд." : paymentLabel(p));
                w.reload();
                purchases.reload();
                return;
            }
            if (!p.confirmation_url)
                throw new Error("Страница оплаты недоступна");
            const u = new URL(p.confirmation_url);
            if (u.protocol !== "https:")
                throw new Error("Страница оплаты недоступна");
            location.assign(u.href);
        }
        catch (e) {
            setError(e);
            purchases.reload();
        }
        finally {
            buying.current = false;
            setPending(false);
        }
    }
    async function bonus() {
        setError(null);
        if (pending)
            return;
        setPending(true);
        try {
            await post("/wallet/daily-bonus");
            setStatus("Бонус получен.");
            w.reload();
        }
        catch (e) {
            setError(e);
        }
        finally {
            setPending(false);
        }
    }
    return (h("section", { class: "wallet-page" },
        h("h1", null, "\u041A\u043E\u0448\u0435\u043B\u0451\u043A"),
        h(WalletGuard, { key: owner, owner: owner },
            h("a", { href: "/loyalty?tab=promo" }, "\u0410\u043A\u0446\u0438\u0438 \u0438 \u043C\u043E\u043D\u0435\u0442\u044B \u00B7 \u0434\u0435\u043C\u043E \u0431\u0435\u0437 \u043D\u0430\u0447\u0438\u0441\u043B\u0435\u043D\u0438\u0439"),
            h("div", { class: "wallet-overview" },
                h("span", null, "\u0414\u043E\u0441\u0442\u0443\u043F\u043D\u043E"),
                w.data && h("p", { class: "balance" },
                    h("strong", null, coins(w.data.balance))),
                h("a", { href: "/coins" }, "\u041A\u0430\u043A \u0440\u0430\u0431\u043E\u0442\u0430\u044E\u0442 \u043C\u043E\u043D\u0435\u0442\u044B \u0438 \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u044B \u2192")),
            h("nav", { class: "row", "aria-label": "\u041F\u043E\u043A\u0443\u043F\u043A\u0438 \u0437\u0430 \u043C\u043E\u043D\u0435\u0442\u044B" },
                h("a", { href: "/plus" }, "SocialNet Premium"),
                h("a", { href: "/digital?library=1" }, "\u041C\u043E\u0438 \u043F\u043E\u043A\u0443\u043F\u043A\u0438 \u0438 \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0438 \u043D\u0430 \u0430\u0432\u0442\u043E\u0440\u043E\u0432"),
                h("a", { href: "/fundraisers" }, "\u0421\u0431\u043E\u0440\u044B \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432")),
            h(ErrorLine, { error: w.error || packs.error }),
            w.data && w.data.debt > 0 && (h("p", { class: "banner", role: "status" },
                "\u0414\u043E\u043B\u0433 \u043F\u043E\u0441\u043B\u0435 \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u0430 \u043F\u043E\u043A\u0443\u043F\u043A\u0438 \u2014 ",
                coins(w.data.debt),
                ". \u0427\u0430\u0441\u0442\u044C \u043C\u043E\u043D\u0435\u0442 \u0443\u0436\u0435 \u0431\u044B\u043B\u0430 \u043F\u043E\u0442\u0440\u0430\u0447\u0435\u043D\u0430. \u041F\u043E\u043A\u0430 \u0434\u043E\u043B\u0433 \u043D\u0435 \u043F\u043E\u0433\u0430\u0448\u0435\u043D, \u043F\u0435\u0440\u0435\u0432\u043E\u0434\u044B \u0438 \u043F\u043E\u0434\u0430\u0440\u043A\u0438 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B. \u041D\u043E\u0432\u044B\u0435 \u043C\u043E\u043D\u0435\u0442\u044B \u0441\u043D\u0430\u0447\u0430\u043B\u0430 \u0438\u0434\u0443\u0442 \u0432 \u0441\u0447\u0451\u0442 \u0434\u043E\u043B\u0433\u0430.")),
            status && h("p", { class: "note", role: "status" }, status),
            h(ErrorLine, { error: error }),
            h("div", { class: "row" },
                h("button", { class: "ghost", disabled: pending, onClick: bonus }, "\u0417\u0430\u0431\u0440\u0430\u0442\u044C \u0435\u0436\u0435\u0434\u043D\u0435\u0432\u043D\u044B\u0439 \u0431\u043E\u043D\u0443\u0441")),
            h("p", { class: "muted" }, "5 \u043C\u043E\u043D\u0435\u0442 \u0440\u0430\u0437 \u0432 \u0434\u0435\u043D\u044C \u043F\u043E UTC. \u041D\u0443\u0436\u043D\u0430 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0451\u043D\u043D\u0430\u044F \u043F\u043E\u0447\u0442\u0430."),
            packs.data && !packs.data.enabled && h("p", null, "\u041F\u043E\u043A\u0443\u043F\u043A\u0430 \u043C\u043E\u043D\u0435\u0442 \u0437\u0430 \u0440\u0443\u0431\u043B\u0438 \u0441\u0435\u0439\u0447\u0430\u0441 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430."),
            packs.data?.enabled && (h(Fragment, null,
                h("h2", null, "\u041A\u0443\u043F\u0438\u0442\u044C \u043C\u043E\u043D\u0435\u0442\u044B"),
                h("ul", { class: "packs" }, packs.data.items.map((p) => h("li", { key: p.id },
                    h("button", { class: "pack", disabled: pending, onClick: () => buy(p.id) },
                        h("strong", null, coins(p.coins)),
                        " ",
                        h("span", null, rubles(p.price_kopecks)))))),
                h("p", { class: "muted" },
                    "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u043F\u0430\u043A\u0435\u0442 \u0434\u043B\u044F \u043F\u0435\u0440\u0435\u0445\u043E\u0434\u0430 \u043A \u043E\u043F\u043B\u0430\u0442\u0435 \u0447\u0435\u0440\u0435\u0437 \u042EKassa. \u041F\u043E\u043B\u043D\u0430\u044F \u0446\u0435\u043D\u0430 \u0443\u043A\u0430\u0437\u0430\u043D\u0430 \u0432 \u0440\u0443\u0431\u043B\u044F\u0445. ",
                    h("a", { href: "/legal/terms" }, "\u0423\u0441\u043B\u043E\u0432\u0438\u044F \u043F\u043E\u043A\u0443\u043F\u043A\u0438")))),
            h(ErrorLine, { error: purchases.error }),
            purchases.data && h(PurchaseHistory, { items: purchases.data.items ?? [], enabled: !!packs.data?.enabled, reload: () => { purchases.reload(); w.reload(); setRefresh(n => n + 1); } }),
            h("div", { class: "row wallet-history-heading" },
                h("h2", null, "\u0418\u0441\u0442\u043E\u0440\u0438\u044F"),
                h("button", { class: "ghost", disabled: !w.data?.transactions.items.length, onClick: async () => { if (!confirm("Очистить видимую историю кошелька? Баланс и финансовые записи сохранятся."))
                        return; try {
                        await post("/wallet/history/clear");
                        w.reload();
                    }
                    catch (e) {
                        setError(e);
                    } } }, "\u041E\u0447\u0438\u0441\u0442\u0438\u0442\u044C \u0438\u0441\u0442\u043E\u0440\u0438\u044E")),
            !w.data ? (w.error ? null : h(Loading, null)) : w.data.transactions.items.length === 0 ? h(Empty, null, "\u0418\u0441\u0442\u043E\u0440\u0438\u044F \u043F\u0443\u0441\u0442\u0430. \u041D\u043E\u0432\u044B\u0435 \u043E\u043F\u0435\u0440\u0430\u0446\u0438\u0438 \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F \u0437\u0434\u0435\u0441\u044C.") : (h("table", { class: "tx" },
                h("thead", null,
                    h("tr", null,
                        h("th", { scope: "col" }, "\u041E\u043F\u0435\u0440\u0430\u0446\u0438\u044F"),
                        h("th", { scope: "col" }, "\u0421 \u043A\u0435\u043C"),
                        h("th", { scope: "col", class: "num" }, "\u0421\u0443\u043C\u043C\u0430"),
                        h("th", { scope: "col" }, "\u041A\u043E\u0433\u0434\u0430"))),
                h("tbody", null, w.data.transactions.items.map((t) => (h("tr", { key: t.id },
                    h("td", null,
                        txKind[t.kind] ?? t.kind,
                        t.memo && h("span", { class: "muted" },
                            " \u00B7 ",
                            t.memo)),
                    h("td", null, t.counterparty.name),
                    h("td", { class: t.direction === "in" ? "num in" : "num out" },
                        t.direction === "in" ? "+" : "−",
                        t.amount),
                    h("td", null,
                        h(Time, { iso: t.created_at }),
                        h("button", { class: "link sw-receipt", type: "button", onClick: () => receipt(t, txKind[t.kind] ?? t.kind) }, "\u041A\u0432\u0438\u0442\u0430\u043D\u0446\u0438\u044F")))))))))));
}
export function SettingsPage() {
    const sessions = useLoad(() => get("/sessions"), []);
    const apps = useLoad(() => get("/users/me/authorized-apps"), []);
    const [error, setError] = useState(null);
    const act = (fn, then) => fn().then(then, setError);
    return (h("section", { class: "settings" },
        h("h1", null, "\u0411\u0435\u0437\u043E\u043F\u0430\u0441\u043D\u043E\u0441\u0442\u044C"),
        h(LinkSecuritySetting, null),
        h(SecurityFactor, null),
        h(ErrorLine, { error: error }),
        h("h2", null, "\u0413\u0434\u0435 \u0432\u044B\u043F\u043E\u043B\u043D\u0435\u043D \u0432\u0445\u043E\u0434"),
        h("p", { class: "muted" }, "\u041E\u0447\u0438\u0441\u0442\u043A\u0430 \u0437\u0430\u0432\u0435\u0440\u0448\u0438\u0442 \u0441\u0435\u0430\u043D\u0441\u044B \u043D\u0430 \u043E\u0441\u0442\u0430\u043B\u044C\u043D\u044B\u0445 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0430\u0445. \u0422\u0435\u043A\u0443\u0449\u0438\u0439 \u0432\u0445\u043E\u0434 \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u0441\u044F."),
        !sessions.data ? h(Loading, null) : (h("ul", { class: "plain-list" }, sessions.data.items.map((s) => (h("li", { key: s.id },
            h("span", null,
                deviceLabel(s.user_agent),
                s.current && h("strong", null, " \u2014 \u044D\u0442\u043E \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u043E"),
                h("br", null),
                h("span", { class: "muted" },
                    s.ip ?? "",
                    " ",
                    h(Time, { iso: s.last_active }))),
            !s.current && h("button", { class: "ghost", onClick: () => act(() => del(`/sessions/${s.id}`), sessions.reload) }, "\u0417\u0430\u0432\u0435\u0440\u0448\u0438\u0442\u044C")))))),
        h("button", { class: "ghost", onClick: () => confirm("Завершить все остальные сеансы и очистить список устройств?") && act(() => post("/sessions/revoke-others"), sessions.reload) }, "\u041E\u0447\u0438\u0441\u0442\u0438\u0442\u044C \u0434\u0440\u0443\u0433\u0438\u0435 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0430"),
        h("h2", null, "\u041F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F \u0441 \u0434\u043E\u0441\u0442\u0443\u043F\u043E\u043C"),
        !apps.data ? h(Loading, null) : apps.data.items.length === 0 ? h(Empty, null, "\u0421\u0442\u043E\u0440\u043E\u043D\u043D\u0438\u043C \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F\u043C \u0434\u043E\u0441\u0442\u0443\u043F \u043D\u0435 \u0432\u044B\u0434\u0430\u0432\u0430\u043B\u0441\u044F.") : (h("ul", { class: "plain-list" }, apps.data.items.map((a) => (h("li", { key: a.app_id },
            h("span", null,
                h("strong", null, a.name),
                h("br", null),
                h("span", { class: "muted" }, a.scopes.join(", "))),
            h("button", { class: "ghost", onClick: () => act(() => del(`/users/me/authorized-apps/${a.app_id}`), apps.reload) }, "\u041E\u0442\u043E\u0437\u0432\u0430\u0442\u044C \u0434\u043E\u0441\u0442\u0443\u043F")))))),
        h("h2", null, "\u0414\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u044B"),
        h("ul", { class: "plain-list" },
            h("li", null,
                h("a", { href: "/legal/terms" }, "\u041F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044C\u0441\u043A\u043E\u0435 \u0441\u043E\u0433\u043B\u0430\u0448\u0435\u043D\u0438\u0435")),
            h("li", null,
                h("a", { href: "/legal/privacy" }, "\u041F\u043E\u043B\u0438\u0442\u0438\u043A\u0430 \u043E\u0431\u0440\u0430\u0431\u043E\u0442\u043A\u0438 \u043F\u0435\u0440\u0441\u043E\u043D\u0430\u043B\u044C\u043D\u044B\u0445 \u0434\u0430\u043D\u043D\u044B\u0445")),
            h("li", null,
                h("a", { href: "/legal/consent" }, "\u0421\u043E\u0433\u043B\u0430\u0441\u0438\u0435 \u043D\u0430 \u043E\u0431\u0440\u0430\u0431\u043E\u0442\u043A\u0443 \u043F\u0435\u0440\u0441\u043E\u043D\u0430\u043B\u044C\u043D\u044B\u0445 \u0434\u0430\u043D\u043D\u044B\u0445")),
            h("li", null,
                h("a", { href: "/legal/community" }, "\u041F\u0440\u0430\u0432\u0438\u043B\u0430 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430")),
            h("li", null,
                h("a", { href: "/legal/moderation" }, "\u041C\u043E\u0434\u0435\u0440\u0430\u0446\u0438\u044F \u0438 \u043E\u0431\u0436\u0430\u043B\u043E\u0432\u0430\u043D\u0438\u0435"))),
        h(DeleteAccount, null)));
}
export function OAuthPage() {
    const params = new URLSearchParams(location.search);
    const info = useLoad(() => get(`/oauth/authorize?${params.toString()}`), []);
    const [error, setError] = useState(null);
    async function decide(approve) {
        try {
            const body = Object.fromEntries(["response_type", "client_id", "redirect_uri", "scope", "state", "code_challenge", "code_challenge_method"].map((k) => [k, params.get(k) ?? ""]));
            const r = await post("/oauth/authorize", { ...body, approve });
            location.assign(r.redirect_to); // адрес проверен сервером по списку приложения
        }
        catch (e) {
            setError(e);
        }
    }
    if (info.error)
        return h("section", { class: "consent" },
            h("h1", null, "\u0417\u0430\u043F\u0440\u043E\u0441 \u0434\u043E\u0441\u0442\u0443\u043F\u0430 \u043E\u0442\u043A\u043B\u043E\u043D\u0451\u043D"),
            h(ErrorLine, { error: info.error }));
    if (!info.data)
        return h(Loading, null);
    const d = info.data;
    const host = (() => { try {
        return new URL(d.redirect_uri).host || d.redirect_uri;
    }
    catch {
        return d.redirect_uri;
    } })();
    return (h("section", { class: "consent" },
        h("h1", null,
            d.app.name,
            " \u043F\u0440\u043E\u0441\u0438\u0442 \u0434\u043E\u0441\u0442\u0443\u043F \u043A \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0443"),
        h("p", { class: "muted" },
            "\u0420\u0430\u0437\u0440\u0430\u0431\u043E\u0442\u0447\u0438\u043A \u2014 @",
            d.app.developer,
            ". \u041F\u043E\u0441\u043B\u0435 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u0438\u044F \u0432\u044B \u0432\u0435\u0440\u043D\u0451\u0442\u0435\u0441\u044C \u043D\u0430 ",
            host,
            "."),
        h("ul", { class: "scopes" }, d.scopes.map((s) => h("li", { key: s.name }, s.description))),
        h("p", { class: "muted" }, "\u041F\u0430\u0440\u043E\u043B\u044C, \u043F\u043E\u0447\u0442\u0430, \u0441\u0435\u0430\u043D\u0441\u044B \u0438 \u043A\u043E\u0448\u0435\u043B\u0451\u043A \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044E \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B. \u041E\u0442\u043E\u0437\u0432\u0430\u0442\u044C \u0434\u043E\u0441\u0442\u0443\u043F \u043C\u043E\u0436\u043D\u043E \u0432 \u0440\u0430\u0437\u0434\u0435\u043B\u0435 \u00AB\u0411\u0435\u0437\u043E\u043F\u0430\u0441\u043D\u043E\u0441\u0442\u044C\u00BB."),
        h(ErrorLine, { error: error }),
        h("div", { class: "row" },
            h("button", { class: "primary", onClick: () => decide(true) }, "\u0420\u0430\u0437\u0440\u0435\u0448\u0438\u0442\u044C"),
            h("button", { class: "ghost", onClick: () => decide(false) }, "\u041E\u0442\u043A\u043B\u043E\u043D\u0438\u0442\u044C"))));
}
// ---------- музыка и поиск ----------
function deviceLabel(agent) { const browser = agent.includes("Edg/") ? "Edge" : agent.includes("Firefox/") ? "Firefox" : agent.includes("Chrome/") ? "Chrome" : agent.includes("Safari/") ? "Safari" : "Браузер"; const os = agent.includes("Android") ? "Android" : /iPhone|iPad/.test(agent) ? "iOS" : agent.includes("Windows") ? "Windows" : agent.includes("Mac") ? "macOS" : agent.includes("Linux") ? "Linux" : "Неизвестное устройство"; return browser + " · " + os; }
