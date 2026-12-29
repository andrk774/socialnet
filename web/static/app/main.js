import { HeaderDecor } from "./headerdecor.js";
import { dockPosition } from "./photo-motion.js";
import "./motion-preferences.js";
import { LearnPage } from "./learn.js";
import { animateTargets, ActionFlourish, useSectionMotion } from "./socialmotion.js";
import { activeAnimations } from "./api.js";
import { DownloadTray } from "./loaders.js";
import { useCursorTrail } from "./cursortrail.js";
import { useTVLink } from "./tvremote.js";
import { useScreenSamples } from "./audience.js";
import { loadNetwork, useNetwork, NetworkHome, blocked } from "./network.js";
import { QuickSearch } from "./quicksearch.js";
import { RouteTeam } from "./route-team.js";
import { Calendar } from "./calendar.js";
import { tr, useLocale, loadLocale } from "./i18n.js";
import { MangoStatus, MangoToast, screenFor } from "./mango-ui.js";
import { SessionScreen } from "./session-screen.js";
import { FriendsPage } from "./friends.js";
import { DataProtectionPage } from "./dataprotection.js";
import { VideoHub } from "./videohub.js";
import { AdvertisingPage } from "./advertising.js";
import { LinkCheckPage } from "./link-check.js";
import { installLinkGuard } from "./link-safety.js";
import { DatingPage, MarketPage, SpokenPage, GamesPage, LoyaltyPage } from "./discover.js";
import { ProfileEditor } from "./profileedit.js";
import { ClipsPage } from "./clips.js";
import { CommunityAdmin } from "./communityadmin.js";
import { productEvent } from "./productevents.js";
import { ReportHistory } from "./reporthistory.js";
import { AudiencePreview } from "./audiencepreview.js";
import { IdeasPage } from "./ideas.js";
import { CollectionsPage } from "./collections.js";
import { LivePage } from "./live.js";
import { AuthorStudio } from "./authorstudio.js";
import { QuickChats } from "./quickchats.js";
import { ServicesPage } from "./services.js";
import { FormsPage } from "./forms.js";
import { BookingPage } from "./booking.js";
import { WorkflowsPage } from "./workflows.js";
import { ErrorTrackerPage, installErrorCapture } from "./errortracker.js";
import { FileManager } from "./filemanager.js";
import { UsersPage } from "./users.js";
import { TicketsPage } from "./tickets.js";
import { NotificationMenu } from "./notificationmenu.js";
import { playNotificationSound } from "./notificationsound.js";
import { NearbyPage } from "./nearby.js";
import { Studio } from "./studio.js";
import { StatisticsPage } from "./statistics.js";
import { CommentArchivePage } from "./commentarchive.js";
import { CallsPage, CallManager } from "./calls.js";
import { ConferencePage } from "./conference.js";
import { DevelopersPage } from "./developers.js";
import { AppLaunch } from "./appdirectory.js";
import { SettingsHub } from "./settingshub.js";
import { hiddenSections } from "./navprefs.js";
import { HelpPage, InfoPage, LegalIndex, SidebarFooter } from "./helpcenter.js";
import { MusicPage } from "./music.js";
import { MiniPlayer } from "./miniplayer.js";
import { PhotosPage } from "./photos.js";
import { h, Fragment, render } from "../vendor/preact/index.js";
import { useEffect, useLayoutEffect, useRef, useState } from "../vendor/preact/hooks.js";
import "./live-kit.js";
import { startTrail } from "./trail.js";
import { get, put, logout, onAuthChange, post, refresh, signedIn } from "./api.js";
import { AuthPage } from "./auth.js";
import { ChatPage, ConversationsPage, DirectPage } from "./messages.js";
import { AIChatPage } from "./ai-chat.js";
import { CommunitiesPage, CommunityPage, FeedPage, NotificationsPage, OAuthPage, PostPage, TagPage, WalletPage } from "./pages.js";
import { ProfilePage } from "./profile.js";
import { EventPage, HikeForm, HikesPage } from "./hikes.js";
import { CompanionsPage } from "./companions.js";
import { CoinGuide } from "./coins.js";
import { ConsentGate } from "./legal.js";
import { PrintPage } from "./print.js";
import { OfflinePage } from "./offlinepage.js";
import { ArticleEditor, ArticlePage, ArticlesPage } from "./articles.js";
import { RidesPage } from "./rides.js";
import { AntennasPage } from "./antennas.js";
import { PlusPage } from "./plus.js";
import { DigitalShop } from "./creatorproducts.js";
import { FundraisersPage } from "./fundraisers.js";
import { ForgotPasswordPage, ResetPasswordPage, VerifyEmailPage } from "./accountlinks.js";
import { AdminPage } from "./admin.js";
import { BookmarksPage, ScheduledPage } from "./library.js";
import { on, startRealtime, stopRealtime } from "./realtime.js";
import { match, query, usePath, resetPositions } from "./router.js";
import { applyAnimations, loadMe, me, setMe, useMe, isStaff } from "./session.js";
import { ErrorLine, ErrorToasts, Loading } from "./ui.js";
import { RecordPage } from "./record.js";
import { GeoSearchPage } from "./geosearch.js";
import { SearchPage } from "./search.js";
import { Showcase } from "./landing.js";
import { setupNative } from "./native.js";
import { QRApprovePage } from "./qrlogin.js";
import { AccountMenu, FeedAside, Icon, navIcon } from "./shellparts.js";
function routes(path, onRead, myId) {
    if (match("/admin/errors", path))
        return h(ErrorTrackerPage, null);
    if (match("/data_protection", path))
        return h(DataProtectionPage, null);
    if (match("/friends", path))
        return h(FriendsPage, { userId: myId });
    if (match("/ads", path))
        return h(AdvertisingPage, { key: myId });
    if (match("/dating", path))
        return h(DatingPage, { key: myId });
    if (match("/market", path))
        return h(MarketPage, { key: myId });
    if (match("/spoken", path))
        return h(SpokenPage, { key: myId });
    if (match("/learn", path))
        return h(LearnPage, { key: myId, userId: myId });
    if (match("/games", path))
        return h(GamesPage, { key: myId });
    if (match("/loyalty", path))
        return h(LoyaltyPage, { key: myId });
    if (match("/nearby", path))
        return h(NearbyPage, null);
    if (match("/support", path))
        return h(TicketsPage, { key: path });
    if (match("/admin/users", path))
        return h(UsersPage, null);
    if (match("/services", path))
        return h(ServicesPage, null);
    if (match("/forms", path))
        return h(FormsPage, { key: myId + ":" + path });
    if (match("/booking", path))
        return h(BookingPage, { key: myId, myId: myId });
    if (match("/workflows", path))
        return h(WorkflowsPage, { key: myId, myId: myId });
    let p;
    if ((p = match("/services/:slug", path)))
        return h(ServicesPage, { key: p.slug, slug: p.slug });
    if (match("/studio", path))
        return h(AuthorStudio, null);
    if (match("/live", path))
        return h(LivePage, null);
    if ((p = match("/live/:id", path)))
        return h(LivePage, { id: +p.id });
    if (match("/ideas", path))
        return h(IdeasPage, { key: myId, userId: myId });
    if (match("/collections", path))
        return h(CollectionsPage, null);
    if ((p = match("/collections/:id", path)))
        return h(CollectionsPage, { key: p.id, id: +p.id });
    if (match("/profile-preview", path))
        return h(AudiencePreview, { key: myId });
    if (match("/reports/mine", path))
        return h(ReportHistory, { key: myId });
    if (match("/help", path))
        return h(HelpPage, { key: path });
    if (match("/legal-info", path))
        return h(LegalIndex, null);
    for (const kind of ["about", "authors", "business", "safety"])
        if (match(`/${kind}`, path))
            return h(InfoPage, { kind: kind });
    if (path === "/" || path.startsWith("/?"))
        return h(FeedPage, null);
    if ((p = match("/u/:name", path)))
        return h(ProfilePage, { username: p.name });
    if ((p = match("/p/:id", path)))
        return h(PostPage, { id: +p.id });
    if (match("/clips", path))
        return h(ClipsPage, null);
    if ((p = match("/tag/:tag", path)))
        return h(TagPage, { tag: p.tag });
    if (match("/im", path))
        return h(ConversationsPage, null);
    if (match("/assistant", path))
        return h(AIChatPage, { key: myId });
    if ((p = match("/im/u/:id", path)))
        return h(DirectPage, { userId: +p.id });
    if ((p = match("/im/:id", path)))
        return h(ChatPage, { key: `${myId}:${p.id}`, id: +p.id });
    if (match("/notifications", path))
        return h(NotificationsPage, { onRead: onRead });
    if (match("/communities", path))
        return h(CommunitiesPage, null);
    if (match("/photos", path))
        return h(PhotosPage, null);
    if (match("/hikes/new", path))
        return h(HikeForm, null);
    if (match("/hikes", path))
        return h(HikesPage, null);
    if (match("/companions", path))
        return h(CompanionsPage, null);
    if ((p = match("/events/:id", path)))
        return h(EventPage, { id: +p.id });
    if ((p = match("/events/:id/print", path)))
        return h(PrintPage, { eventId: +p.id });
    if ((p = match("/routes/:id/team", path)))
        return h(RouteTeam, { key: p.id, id: p.id });
    if ((p = match("/routes/:id/print", path)))
        return h(PrintPage, { routeId: p.id });
    if (match("/offline", path))
        return h(OfflinePage, { userId: myId, key: myId });
    if (match("/record", path))
        return h(RecordPage, null);
    if (match("/qr-login", path))
        return h(QRApprovePage, null);
    if (match("/articles", path))
        return h(ArticlesPage, null);
    if (match("/rides", path))
        return h(RidesPage, null);
    if (match("/feeds", path))
        return h(AntennasPage, null);
    if (match("/plus", path))
        return h(PlusPage, null);
    if (match("/digital", path))
        return h(DigitalShop, null);
    if (match("/fundraisers", path))
        return h(FundraisersPage, null);
    if (match("/articles/new", path))
        return h(ArticleEditor, null);
    if ((p = match("/articles/:id/edit", path)))
        return h(ArticleEditor, { id: +p.id });
    if ((p = match("/articles/:id", path)))
        return h(ArticlePage, { id: +p.id });
    if ((p = match("/c/:slug/manage", path)))
        return h(CommunityAdmin, { slug: p.slug });
    if ((p = match("/c/:slug", path)))
        return h(CommunityPage, { slug: p.slug });
    if (match("/music", path) || match("/music/artist", path))
        return null;
    if (match("/videos", path))
        return h(VideoHub, { key: myId, userId: myId });
    if (match("/coins", path))
        return h(CoinGuide, null);
    if (match("/wallet", path))
        return h(WalletPage, null);
    if (match("/studio/insights", path))
        return h(Studio, { key: myId });
    if (match("/statistics", path))
        return h(StatisticsPage, null);
    if ((p = match("/calls/room/:id", path)))
        return h(ConferencePage, { key: p.id, id: p.id });
    if (match("/calls", path))
        return h(CallsPage, null);
    if (match("/developers", path))
        return h(DevelopersPage, null);
    if ((p = match("/mini-apps/:id", path)))
        return h(AppLaunch, { key: p.id, id: Number(p.id) });
    if (match("/help/comments", path))
        return h(CommentArchivePage, null);
    if (match("/edit", path))
        return h(ProfileEditor, null);
    if (match("/settings", path))
        return h(SettingsHub, null);
    if (match("/search/geo", path))
        return h(GeoSearchPage, null);
    if (match("/search", path))
        return h(SearchPage, null);
    if (match("/bookmarks", path))
        return h(BookmarksPage, null);
    if (match("/documents", path))
        return h(FileManager, null);
    if (match("/scheduled", path)) {
        const c = query("community");
        return h(ScheduledPage, { communityId: c ? +c : undefined });
    }
    if (match("/admin", path))
        return h(AdminPage, null);
    if (match("/oauth/authorize", path))
        return h(OAuthPage, null);
    return h(MangoStatus, { kind: 404 });
}
const navGroups = [
    ["Главное", [["/", "Лента"], ["/ideas", "Идеи"], ["/im", "Сообщения"], ["/friends", "Друзья"], ["/communities", "Сообщества"], ["/music", "Музыка"], ["/videos", "Видео"], ["/clips", "Клипы"], ["/calls", "Звонки"], ["/notifications", "Уведомления"]]],
    ["Походы", [["/hikes", "Походы"], ["/record", "Записать трек"], ["/companions", "Попутчики"], ["/rides", "Подвоз"], ["/articles", "Статьи"], ["/fundraisers", "Сборы"], ["/offline", "Офлайн"]]],
    ["Ещё", [["/studio", "Кабинет автора"], ["/feeds", "Мои ленты"], ["/nearby", "Люди рядом"], ["/photos", "Фото"], ["/bookmarks", "Закладки"], ["/documents", "Документы"], ["/scheduled", "Отложенные"],
            ["/dating", "Знакомства"], ["/market", "Маркет"], ["/spoken", "Подкасты и книги"], ["/games", "Игры"], ["/learn", "Mango Learn"], ["/loyalty", "Бонусы"], ["/ads", "Реклама"], ["/services", "Сервисы"], ["/wallet", "Кошелёк"], ["/digital", "Цифровые товары"], ["/plus", "SocialNet Premium"], ["/settings", "Настройки"]]],
];
// короткие подписи для узкой панели; полные — в aria-label
const tabs = [["/", "Лента", "Лента"], ["/clips", "Клипы", "Клипы"], ["/im", "Чаты", "Сообщения"], ["/notifications", "Новое", "Уведомления"]];
const dockPaths = {
    "/": "M3 10.6c0-.9.4-1.8 1.1-2.4l6-5a3 3 0 0 1 3.8 0l6 5a3 3 0 0 1 1.1 2.4V18a3 3 0 0 1-3 3h-3.3v-6a2.7 2.7 0 0 0-5.4 0v6H6a3 3 0 0 1-3-3Z",
    "/clips": "M9 3h6q5 0 5 5v8q0 5-5 5H9q-5 0-5-5V8q0-5 5-5ZM4 8h16M11 3 8 8m9-5-3 5m-4 3.5v6l5-3Z",
    "/im": "M21.5 11.7a9.5 9 0 0 1-9.5 9c-1.4 0-2.7-.3-3.9-.8l-5 1.1 1.2-4.2a9.5 9 0 1 1 17.2-5.1ZM8 10h8m-8 4h5",
    "/notifications": "M5.5 9.5a6.5 6.5 0 0 1 13 0c0 3 1 4.6 2 6a1.6 1.6 0 0 1-1.3 2.5H4.8a1.6 1.6 0 0 1-1.3-2.5c1-1.4 2-3 2-6ZM10 21q2 1.7 4 0",
    more: "M5 3h3q2 0 2 2v3q0 2-2 2H5q-2 0-2-2V5q0-2 2-2Zm11 0h3q2 0 2 2v3q0 2-2 2h-3q-2 0-2-2V5q0-2 2-2ZM5 14h3q2 0 2 2v3q0 2-2 2H5q-2 0-2-2v-3q0-2 2-2Zm9 3.5h7M17.5 14v7",
};
function DockIcon({ href }) {
    return h("span", { class: "sn-dock-icon", "aria-hidden": "true" },
        h("svg", { width: "24", height: "24", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.85", "stroke-linecap": "round", "stroke-linejoin": "round" },
            h("path", { d: dockPaths[href] })));
}
function Shell() {
    const design = useNetwork();
    const path = usePath();
    const user = useMe();
    useLayoutEffect(() => resetPositions, [user?.id]);
    const motion = activeAnimations(user);
    useLayoutEffect(() => window.mangoMotion.sync(user?.id, motion.enabled), [user?.id, motion.enabled]);
    useLayoutEffect(() => {
        window.MangoLive?.owner(user && !user.consent_required ? user.id : null);
        startTrail(user && !user.consent_required ? user.id : null, get, put);
        return () => { window.MangoLive?.owner(null); startTrail(null, get, put); };
    }, [user?.id, user?.consent_required]);
    useSectionMotion(path, motion.enabled);
    useCursorTrail(motion.cursor_trail, motion.cursor_style);
    useTVLink(user && !user.consent_required ? user.id : undefined);
    useScreenSamples(user && !user.consent_required ? user.id : undefined);
    useEffect(() => {
        if (!user || user.consent_required)
            return;
        const track = () => { if (document.visibilityState === "visible")
            productEvent("session"); };
        track();
        const timer = window.setInterval(track, 900000);
        document.addEventListener("visibilitychange", track);
        return () => { clearInterval(timer); document.removeEventListener("visibilitychange", track); };
    }, [user?.id, user?.consent_required]);
    const [notice, setNotice] = useState(0);
    const [unread, setUnread] = useState(0);
    const [more, setMore] = useState(false);
    const [sectionQuery, setSectionQuery] = useState("");
    const englishSections = useLocale() === "en";
    useEffect(() => { if (!more)
        setSectionQuery(""); }, [more]);
    const moreButton = useRef(null);
    const sheet = useRef(null);
    function closeMore() { setMore(false); }
    useLayoutEffect(() => {
        const dialog = sheet.current;
        if (!more || !dialog)
            return;
        const small = matchMedia("(max-width:760px)");
        const dismiss = () => setMore(false);
        const back = moreButton.current;
        dialog.showModal();
        small.addEventListener("change", dismiss);
        return () => {
            dialog.close();
            small.removeEventListener("change", dismiss);
            if (back?.isConnected && small.matches)
                back.focus({ preventScroll: true });
        };
    }, [more]);
    const musicActive = ["/music", "/music/artist"].includes(path.split("?")[0]);
    const [player, setPlayer] = useState(null);
    useEffect(() => {
        const icon = document.querySelector('link[rel="icon"]');
        if (!icon || !player)
            return;
        const original = icon.getAttribute("href");
        icon.href = player.paused ? "/static/music-play.svg" : "/static/music-pause.svg";
        return () => { if (original !== null)
            icon.setAttribute("href", original);
        else
            icon.removeAttribute("href"); };
    }, [player !== null, player?.paused]);
    const [hidden, setHidden] = useState([]);
    useEffect(() => { const update = () => setHidden(user ? hiddenSections(user.id) : []); update(); window.addEventListener("sn-navigation", update); return () => window.removeEventListener("sn-navigation", update); }, [user?.id]);
    useEffect(() => setMore(false), [path]);
    const countUnread = () => get("/notifications?limit=1").then((r) => setUnread(r.unread), () => { });
    useEffect(() => {
        countUnread();
        const notification = on("notification", () => {
            setUnread((n) => n + 1);
            setNotice(n => n + 1);
            playNotificationSound();
            animateTargets("notifications", '.notification-menu .header-action svg,nav a[href="/notifications"] svg');
        });
        const message = on("message", (m) => { if (!m.silent && user && m.sender_id && m.sender_id !== user.id)
            playNotificationSound(); });
        return () => { notification(); message(); };
    }, [user?.id]);
    if (!user)
        return h(Loading, null);
    if (user.consent_required && isReference(path.split("?")[0]))
        return h(ReferencePage, { path: path.split("?")[0] });
    if (user.consent_required && !path.startsWith("/settings") && !path.startsWith("/data_protection"))
        return h(ConsentGate, null);
    const currentPath = path.split("?")[0];
    const active = (href) => currentPath === href || (href !== "/" && currentPath.startsWith(href + "/"));
    const allGroups = !isStaff() ? navGroups
        : [...navGroups.slice(0, 2), [navGroups[2][0], [...navGroups[2][1], ["/admin", user.role === "admin" ? "Админка" : "Модерация"]]]];
    const groups = allGroups.map(([title, items]) => [title, items.filter(([url]) => !hidden.includes(url) && !blocked(design, url))]);
    const term = sectionQuery.trim().toLocaleLowerCase();
    const visibleGroups = groups.map(([title, items]) => ({
        title, links: items.filter(([, label]) => !term || (tr(title) + " " + tr(label)).toLocaleLowerCase().includes(term)),
    })).filter(group => group.links.length > 0);
    const link = (href, label, cls, full) => (h("a", { key: href, href: href, class: cls, "data-destination": navIcon(href), "aria-label": full && full !== label ? (href === "/notifications" && unread > 0 ? `${full}, новых: ${unread}` : full) : undefined, "aria-current": active(href) ? "page" : undefined },
        cls === "tab" ? h(DockIcon, { href: href }) : h(Icon, { name: navIcon(href) }),
        h("span", null, tr(label)),
        href === "/notifications" && unread > 0 && h("span", { class: "badge", "aria-label": `новых: ${unread}` }, unread > 99 ? "99+" : unread)));
    return (h("div", { class: "shell", "data-motion": motion.enabled ? "on" : "off" },
        motion.enabled && h(ActionFlourish, { key: user.id }),
        h(CallManager, null),
        h(MangoToast, { count: notice }),
        h(ErrorToasts, { key: user.id }),
        h("header", { class: "topbar" },
            h(HeaderDecor, { key: user.id, user: user.id }),
            h("div", { class: "topbar-in" },
                h("a", { href: "/", class: "wordmark", "aria-label": design.name + " — лента" },
                    h("span", { class: "brand-mark" + ([...design.mark].length > 1 ? " brand-pair" : ""), "aria-hidden": "true" }, design.mark),
                    h("span", { class: "network-name" }, design.name)),
                h(QuickSearch, { key: user.id, user: user, path: path }),
                h("div", { class: "topbar-actions" },
                    h(NotificationMenu, { unread: unread, onRead: countUnread }),
                    h("a", { href: "/music", class: "header-action", "aria-label": "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043C\u0443\u0437\u044B\u043A\u0443" },
                        h(Icon, { name: "music" }))),
                h(MiniPlayer, { player: player }),
                h(AccountMenu, { user: user }))),
        h("div", { class: path === "/" || path.startsWith("/?") ? "layout layout-feed" : "layout" },
            h("nav", { class: "sidenav", "aria-label": "\u0420\u0430\u0437\u0434\u0435\u043B\u044B" },
                h("a", { href: `/u/${user.username}`, "aria-label": "\u041C\u043E\u0439 \u043F\u0440\u043E\u0444\u0438\u043B\u044C", "aria-current": active(`/u/${user.username}`) ? "page" : undefined },
                    h(Icon, { name: "profile" }),
                    h("span", null, tr("Профиль"))),
                groups.map(([title, items], index) => index === 0 ? (h("section", { key: title, class: "nav-group" },
                    h("h2", { class: "nav-title" }, title),
                    h("ul", null, items.map(([href, label]) => h("li", { key: href }, link(href, label)))))) : h("details", { class: "nav-group nav-secondary", key: title, open: items.some(([href]) => active(href)) },
                    h("summary", null,
                        title,
                        h(Icon, { name: "chevron" })),
                    h("ul", null, items.map(([href, label]) => h("li", { key: href }, link(href, label)))))),
                h("ul", null,
                    h("li", null,
                        h("button", { class: "link", onClick: () => void logout().catch(() => { }) }, tr("Выйти")))),
                h(SidebarFooter, null)),
            h("nav", { ref: bar => dockPosition(bar), "data-navigation": motion.navigation, class: more ? "tabbar open-more" : "tabbar", "aria-label": "\u0413\u043B\u0430\u0432\u043D\u044B\u0435 \u0440\u0430\u0437\u0434\u0435\u043B\u044B" },
                tabs.filter(([url]) => !blocked(design, url)).map(([href, label, full]) => link(href, label, "tab", full)),
                h("button", { ref: moreButton, "aria-haspopup": "dialog", class: more ? "tab active" : "tab", "aria-controls": more ? "sn-more" : undefined, "aria-expanded": more, onClick: () => setMore(!more) },
                    h(DockIcon, { href: "more" }),
                    h("span", null, tr("Ещё")))),
            more && (h("dialog", { ref: sheet, id: "sn-more", class: "more-sheet", "aria-label": tr("Все разделы"), onCancel: event => { event.preventDefault(); closeMore(); }, onClick: event => {
                    const target = event.target;
                    if (target.closest("a")) {
                        closeMore();
                        return;
                    }
                    if (target !== sheet.current)
                        return;
                    const box = target.getBoundingClientRect();
                    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)
                        closeMore();
                } },
                h("div", { class: "sn-sheet-head" },
                    h("h2", null, tr("Все разделы")),
                    h("button", { class: "sn-dismiss", "aria-label": tr("Закрыть меню"), onClick: closeMore },
                        h("svg", { viewBox: "0 0 24 24", width: "20", height: "20", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "aria-hidden": "true" },
                            h("path", { d: "m6 6 12 12M18 6 6 18" })))),
                h("label", { class: "section-lookup" },
                    h(Icon, { name: "search" }),
                    h("input", { type: "search", "aria-label": englishSections ? "Find a section" : "Найти раздел", placeholder: englishSections ? "Find a section" : "Найти раздел", value: sectionQuery, onInput: event => setSectionQuery(event.currentTarget.value) })),
                visibleGroups.map(({ title, links }) => (h("section", { key: title },
                    h("h2", { class: "nav-title" },
                        tr(title),
                        h("span", null, links.length)),
                    h("div", { class: "more-grid" }, links.map(([href, label]) => link(href, label, "more-item")))))),
                !visibleGroups.length && h("p", { class: "section-empty", role: "status" },
                    englishSections ? "No matching sections" : "Разделы не найдены",
                    h("button", { class: "link", onClick: () => setSectionQuery("") }, englishSections ? "Clear search" : "Сбросить поиск")),
                h("button", { class: "ghost", onClick: () => void logout().catch(() => { }) }, tr("Выйти")),
                h(SidebarFooter, null))),
            h("main", { class: "content", id: "main", tabIndex: -1 },
                h(Calendar, { key: user.id, due: true }),
                !user.email_verified && h(VerifyBanner, { email: user.email }),
                h("div", { hidden: !musicActive },
                    h(MusicPage, { key: user.id, userId: user.id, active: musicActive, onPlayerChange: setPlayer })),
                (path === "/" || path.startsWith("/?")) && h(NetworkHome, { design: design }),
                blocked(design, path) ? h("section", { class: "music-panel" },
                    h("h1", null, "\u0420\u0430\u0437\u0434\u0435\u043B \u043E\u0442\u043A\u043B\u044E\u0447\u0451\u043D"),
                    h("a", { href: "/" }, "\u041F\u0435\u0440\u0435\u0439\u0442\u0438 \u0432 \u043B\u0435\u043D\u0442\u0443")) : routes(path, () => setUnread(0), user.id)),
            h(DownloadTray, { key: user.id, style: motion.download }),
            h(QuickChats, { key: user.id, path: path }),
            (path === "/" || path.startsWith("/?")) && h(FeedAside, null))));
}
function VerifyBanner({ email }) {
    const [sent, setSent] = useState(false);
    const [error, setError] = useState(null);
    return (h("div", { class: "banner", role: "status" },
        h("p", null,
            "\u041F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u0435 \u043F\u043E\u0447\u0442\u0443 ",
            email,
            ": \u0431\u0435\u0437 \u044D\u0442\u043E\u0433\u043E \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B \u043A\u043E\u0448\u0435\u043B\u0451\u043A \u0438 \u043F\u043E\u043A\u0443\u043F\u043A\u0438."),
        sent ? h("p", { class: "muted" }, "\u041F\u0438\u0441\u044C\u043C\u043E \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u043E. \u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u043F\u043E\u0447\u0442\u0443 \u0438 \u043F\u0430\u043F\u043A\u0443 \u00AB\u0421\u043F\u0430\u043C\u00BB.") :
            h("button", { class: "ghost", onClick: () => post("/users/me/email/verification").then(() => setSent(true), setError) }, "\u041E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u043F\u0438\u0441\u044C\u043C\u043E \u0435\u0449\u0451 \u0440\u0430\u0437"),
        h(ErrorLine, { error: error })));
}
const publicInfo = ["/about", "/authors", "/business", "/safety"];
function isReference(path) {
    return publicInfo.includes(path) || ["/help", "/legal-info", "/coins"].includes(path)
        || (path === "/developers" && ["home", "docs", "api", "rules"].includes(query("tab") || "home"));
}
function ReferencePage({ path }) {
    return h("main", { class: "content public-reference" },
        h("nav", { "aria-label": "\u0418\u043D\u0444\u043E\u0440\u043C\u0430\u0446\u0438\u044F \u043E \u0441\u0435\u0440\u0432\u0438\u0441\u0435" },
            h("a", { class: "wordmark", href: "/" }, "socialnet"),
            h("a", { href: "/help" }, "\u041F\u043E\u043C\u043E\u0449\u044C"),
            h("a", { href: "/legal-info" }, "\u041F\u0440\u0430\u0432\u0438\u043B\u0430"),
            h("a", { href: "/coins" }, "\u041C\u043E\u043D\u0435\u0442\u044B"),
            h("a", { href: "/" }, me() ? "К согласию" : "Войти")),
        path === "/legal-info" ? h(LegalIndex, null) : path === "/help" ? h(HelpPage, null) : path === "/coins" ? h(CoinGuide, null) :
            path === "/developers" ? h(DevelopersPage, null) : h(InfoPage, { kind: path.slice(1) }),
        h("nav", { "aria-label": "\u041E SocialNet" },
            h("a", { href: "/about" }, "\u041E \u0441\u0435\u0440\u0432\u0438\u0441\u0435"),
            h("a", { href: "/authors" }, "\u0410\u0432\u0442\u043E\u0440\u0430\u043C"),
            h("a", { href: "/business" }, "\u0421\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430\u043C"),
            h("a", { href: "/developers" }, "\u0420\u0430\u0437\u0440\u0430\u0431\u043E\u0442\u0447\u0438\u043A\u0430\u043C"),
            h("a", { href: "/safety" }, "\u0426\u0438\u0444\u0440\u043E\u0432\u043E\u0439 \u043A\u043E\u043C\u0444\u043E\u0440\u0442")));
}
function App() {
    useLocale();
    useEffect(() => { void loadLocale(); loadNetwork(); window.addEventListener("online", loadNetwork); return () => window.removeEventListener("online", loadNetwork); }, []);
    const [state, setState] = useState("loading");
    const [failure, setFailure] = useState(null);
    function failed(e) {
        setFailure(screenFor(Number(e?.status) || 0, navigator.onLine));
        setState("error");
    }
    const [attempt, setAttempt] = useState(0);
    const lp = usePath().split("?")[0];
    useEffect(() => {
        let active = true, restoring = false, generation = 0;
        const updates = on("action_animations", data => applyAnimations(data.user_id, data.animations));
        const reconnect = on("realtime_connected", () => {
            const id = me()?.id;
            if (id)
                void get("/users/me/animations")
                    .then(a => { if (active)
                    applyAnimations(id, a); })
                    .catch(() => { });
        });
        const identify = async () => {
            const run = ++generation;
            setState("loading");
            try {
                await loadMe();
                if (!active || run !== generation)
                    return;
                if (!signedIn()) {
                    setMe(null);
                    setState("out");
                    return;
                }
                startRealtime();
                setState("in");
            }
            catch (e) {
                if (active && run === generation)
                    failed(e);
            }
        };
        const off = onAuthChange((inNow) => {
            if (inNow) {
                if (!restoring)
                    void identify();
            }
            else {
                ++generation;
                stopRealtime();
                setMe(null);
                if (active)
                    setState("out");
            }
        });
        const restore = async () => {
            if (restoring)
                return;
            restoring = true;
            setState("loading");
            try {
                const ok = signedIn() || await refresh();
                if (!active)
                    return;
                if (ok)
                    await identify();
                else
                    setState("out");
            }
            catch (e) {
                if (active)
                    failed(e);
            }
            finally {
                restoring = false;
            }
        };
        const online = () => { if (!me())
            void restore(); };
        window.addEventListener("online", online);
        void restore();
        return () => { active = false; ++generation; off(); updates(); reconnect(); window.removeEventListener("online", online); };
    }, [attempt]);
    // ссылки из писем и восстановление пароля — без входа
    if (lp === "/verify-email")
        return h(VerifyEmailPage, null);
    if (lp === "/data_protection" && state !== "in")
        return h(DataProtectionPage, { standalone: true });
    if (lp === "/reset-password")
        return h(ResetPasswordPage, null);
    if (lp === "/forgot-password" && state !== "in")
        return h(ForgotPasswordPage, null);
    if (state === "loading")
        return h(SessionScreen, null);
    if (state === "error" && !navigator.onLine && lp !== "/assistant")
        return h("main", { class: "content offline-only" },
            h(OfflinePage, null),
            h("button", { class: "ghost", onClick: () => setAttempt(n => n + 1) }, tr("Повторить")));
    if (state === "error" && failure && lp !== "/offline")
        return h("main", { class: "content" },
            h(MangoStatus, { kind: failure, retry: () => setAttempt(n => n + 1) }));
    if (lp === "/assistant" && (state === "error" || (state === "out" && !navigator.onLine)))
        return h("main", { class: "content offline-only" },
            h(AIChatPage, { offlineOnly: true }));
    if (state === "error")
        return h(Fragment, null,
            h(SessionScreen, { error: true, retry: () => setAttempt(n => n + 1) }),
            lp === "/offline" && h(OfflinePage, null));
    // A reachable LAN server can return 401 even when the browser reports offline.
    if (state === "out" && location.pathname === "/offline")
        return h("main", { class: "content offline-only" },
            h(OfflinePage, null),
            h("p", null,
                h("a", { href: "/" }, "\u0412\u043E\u0439\u0442\u0438")));
    if (state === "in")
        return h(Shell, null);
    if (isReference(lp))
        return h(ReferencePage, { path: lp });
    // гость на главной — форма входа и витрина; по ссылке вглубь — только вход
    return lp === "/" ? h(Fragment, null,
        h(AuthPage, null),
        h(Showcase, null)) : h(AuthPage, null);
}
setupNative(); // в приложении для Android — фоновая запись трека
installLinkGuard();
installErrorCapture();
// A standalone public screen: no account lookup, previews or destination network requests.
const appRoot = document.getElementById("app");
appRoot.replaceChildren();
render(location.pathname === "/away" ? h(LinkCheckPage, null) : h(App, null), appRoot);
if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch((e) => console.warn("service worker", e));
}
