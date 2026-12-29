import { HeaderDecor } from "./headerdecor.js";
import { dockPosition } from "./photo-motion.js";
import "./motion-preferences.js";
import { LearnPage } from "./learn.js";
import { animateTargets, ActionFlourish, useSectionMotion } from "./socialmotion.js";
import { activeAnimations } from "./api.js";
import { DownloadTray } from "./loaders.js";
import { useCursorTrail } from "./cursortrail.js";
import {useTVLink} from "./tvremote.js";
import { useScreenSamples } from "./audience.js";
import {loadNetwork, useNetwork, NetworkHome, blocked} from "./network.js";
import { QuickSearch } from "./quicksearch.js";
import { RouteTeam } from "./route-team.js";
import { Calendar } from "./calendar.js";
import { tr, useLocale, loadLocale } from "./i18n.js";
import { MangoStatus, MangoToast, screenFor, ScreenKind } from "./mango-ui.js";
import {SessionScreen} from "./session-screen.js";
import { FriendsPage } from "./friends.js";
import { DataProtectionPage } from "./dataprotection.js";
import { VideoHub } from "./videohub.js";
import { AdvertisingPage } from "./advertising.js";
import { LinkCheckPage } from "./link-check.js";
import { installLinkGuard } from "./link-safety.js";
import {DatingPage,MarketPage,SpokenPage,GamesPage,LoyaltyPage} from "./discover.js";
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
import {AppLaunch} from "./appdirectory.js";
import { SettingsHub } from "./settingshub.js";
import { hiddenSections } from "./navprefs.js";
import { HelpPage, InfoPage, LegalIndex, SidebarFooter } from "./helpcenter.js";
import { MusicPage } from "./music.js";
import { MiniPlayer, MiniPlayerState } from "./miniplayer.js";
import { PhotosPage } from "./photos.js";
import { h, Fragment, render, ComponentChildren } from "../vendor/preact/index.js";
import { useEffect, useLayoutEffect, useRef, useState } from "../vendor/preact/hooks.js";
import "./live-kit.js";
import { startTrail } from "./trail.js";
import { ActionAnimations, get, put, logout, onAuthChange, post, refresh, signedIn } from "./api.js";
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

function routes(path: string, onRead: () => void, myId: number): ComponentChildren {
  if (match("/admin/errors",path)) return <ErrorTrackerPage/>;
  if (match("/data_protection", path)) return <DataProtectionPage/>;
  if (match("/friends", path)) return <FriendsPage userId={myId}/>;
  if (match("/ads", path)) return <AdvertisingPage key={myId}/>;
  if (match("/dating", path)) return <DatingPage key={myId}/>;
  if (match("/market", path)) return <MarketPage key={myId}/>;
  if (match("/spoken", path)) return <SpokenPage key={myId}/>;
  if (match("/learn", path)) return <LearnPage key={myId} userId={myId}/>;
  if (match("/games", path)) return <GamesPage key={myId}/>;
  if (match("/loyalty", path)) return <LoyaltyPage key={myId}/>;
  if (match("/nearby", path)) return <NearbyPage />;
  if (match("/support",path)) return <TicketsPage key={path}/>;
  if (match("/admin/users",path)) return <UsersPage/>;
  if (match("/services",path)) return <ServicesPage/>;
  if (match("/forms",path)) return <FormsPage key={myId+":"+path}/>;
  if (match("/booking",path)) return <BookingPage key={myId} myId={myId}/>;
  if (match("/workflows",path)) return <WorkflowsPage key={myId} myId={myId}/>;
  let p;
  if ((p=match("/services/:slug",path))) return <ServicesPage key={p.slug} slug={p.slug}/>;
  if (match("/studio",path)) return <AuthorStudio/>;
  if (match("/live",path)) return <LivePage/>;
  if ((p=match("/live/:id",path))) return <LivePage id={+p.id}/>;
  if (match("/ideas",path)) return <IdeasPage key={myId} userId={myId}/>;
  if (match("/collections",path)) return <CollectionsPage/>;
  if ((p=match("/collections/:id",path))) return <CollectionsPage key={p.id} id={+p.id}/>;
  if (match("/profile-preview",path)) return <AudiencePreview key={myId}/>;
  if (match("/reports/mine",path)) return <ReportHistory key={myId}/>;
  if (match("/help",path)) return <HelpPage key={path}/>;
  if (match("/legal-info",path)) return <LegalIndex/>;
  for (const kind of ["about","authors","business","safety"]) if(match(`/${kind}`,path)) return <InfoPage kind={kind}/>;
  if (path === "/" || path.startsWith("/?")) return <FeedPage />;
  if ((p = match("/u/:name", path))) return <ProfilePage username={p.name} />;
  if ((p = match("/p/:id", path))) return <PostPage id={+p.id} />;
  if (match("/clips", path)) return <ClipsPage />;
  if ((p = match("/tag/:tag", path))) return <TagPage tag={p.tag} />;
  if (match("/im", path)) return <ConversationsPage />;
  if (match("/assistant", path)) return <AIChatPage key={myId}/>;
  if ((p = match("/im/u/:id", path))) return <DirectPage userId={+p.id} />;
  if ((p = match("/im/:id", path))) return <ChatPage key={`${myId}:${p.id}`} id={+p.id} />;
  if (match("/notifications", path)) return <NotificationsPage onRead={onRead} />;
  if (match("/communities", path)) return <CommunitiesPage />;
  if (match("/photos", path)) return <PhotosPage />;
  if (match("/hikes/new", path)) return <HikeForm />;
  if (match("/hikes", path)) return <HikesPage />;
  if (match("/companions", path)) return <CompanionsPage />;
  if ((p = match("/events/:id", path))) return <EventPage id={+p.id} />;
  if ((p = match("/events/:id/print", path))) return <PrintPage eventId={+p.id} />;
  if ((p = match("/routes/:id/team", path))) return <RouteTeam key={p.id} id={p.id}/>;
  if ((p = match("/routes/:id/print", path))) return <PrintPage routeId={p.id} />;
  if (match("/offline", path)) return <OfflinePage userId={myId} key={myId}/>;
  if (match("/record", path)) return <RecordPage />;
  if (match("/qr-login", path)) return <QRApprovePage />;
  if (match("/articles", path)) return <ArticlesPage />;
  if (match("/rides", path)) return <RidesPage />;
  if (match("/feeds", path)) return <AntennasPage />;
  if (match("/plus", path)) return <PlusPage />;
  if (match("/digital", path)) return <DigitalShop />;
  if (match("/fundraisers", path)) return <FundraisersPage />;
  if (match("/articles/new", path)) return <ArticleEditor />;
  if ((p = match("/articles/:id/edit", path))) return <ArticleEditor id={+p.id} />;
  if ((p = match("/articles/:id", path))) return <ArticlePage id={+p.id} />;
  if ((p = match("/c/:slug/manage", path))) return <CommunityAdmin slug={p.slug}/>;
  if ((p = match("/c/:slug", path))) return <CommunityPage slug={p.slug} />;
  if (match("/music", path) || match("/music/artist", path)) return null;
  if (match("/videos", path)) return <VideoHub key={myId} userId={myId} />;
  if (match("/coins", path)) return <CoinGuide />;
  if (match("/wallet", path)) return <WalletPage />;
  if (match("/studio/insights", path)) return <Studio key={myId}/>;
  if (match("/statistics", path)) return <StatisticsPage />;
  if ((p=match("/calls/room/:id",path))) return <ConferencePage key={p.id} id={p.id}/>;
  if (match("/calls", path)) return <CallsPage />;
  if (match("/developers", path)) return <DevelopersPage />;
  if ((p=match("/mini-apps/:id",path))) return <AppLaunch key={p.id} id={Number(p.id)}/>;
  if (match("/help/comments", path)) return <CommentArchivePage />;
  if (match("/edit", path)) return <ProfileEditor/>;
  if (match("/settings", path)) return <SettingsHub />;
  if (match("/search/geo", path)) return <GeoSearchPage />;
  if (match("/search", path)) return <SearchPage />;
  if (match("/bookmarks", path)) return <BookmarksPage />;
  if (match("/documents", path)) return <FileManager />;
  if (match("/scheduled", path)) { const c = query("community"); return <ScheduledPage communityId={c ? +c : undefined} />; }
  if (match("/admin", path)) return <AdminPage />;
  if (match("/oauth/authorize", path)) return <OAuthPage />;
  return <MangoStatus kind={404}/>;
}

// Разделы по группам: на компьютере — боковое меню с заголовками, на
// телефоне — нижняя панель из главных разделов и экран «Ещё».
type NavItem = [string, string];
const navGroups: [string, NavItem[]][] = [
  ["Главное", [["/", "Лента"], ["/ideas", "Идеи"], ["/im", "Сообщения"], ["/friends", "Друзья"], ["/communities", "Сообщества"], ["/music", "Музыка"], ["/videos", "Видео"], ["/clips", "Клипы"], ["/calls", "Звонки"], ["/notifications", "Уведомления"]]],
  ["Походы", [["/hikes", "Походы"], ["/record", "Записать трек"], ["/companions", "Попутчики"], ["/rides", "Подвоз"], ["/articles", "Статьи"], ["/fundraisers", "Сборы"], ["/offline", "Офлайн"]]],
  ["Ещё", [["/studio","Кабинет автора"], ["/feeds", "Мои ленты"], ["/nearby", "Люди рядом"], ["/photos", "Фото"], ["/bookmarks", "Закладки"], ["/documents", "Документы"], ["/scheduled", "Отложенные"],
    ["/dating", "Знакомства"], ["/market", "Маркет"], ["/spoken", "Подкасты и книги"], ["/games", "Игры"], ["/learn", "Mango Learn"], ["/loyalty", "Бонусы"], ["/ads", "Реклама"], ["/services", "Сервисы"], ["/wallet", "Кошелёк"], ["/digital", "Цифровые товары"], ["/plus", "SocialNet Premium"], ["/settings", "Настройки"]]],
];
// короткие подписи для узкой панели; полные — в aria-label
const tabs: [string, string, string][] = [["/", "Лента", "Лента"], ["/clips", "Клипы", "Клипы"], ["/im", "Чаты", "Сообщения"], ["/notifications", "Новое", "Уведомления"]];

const dockPaths: Record<string,string> = {
  "/": "M3 10.6c0-.9.4-1.8 1.1-2.4l6-5a3 3 0 0 1 3.8 0l6 5a3 3 0 0 1 1.1 2.4V18a3 3 0 0 1-3 3h-3.3v-6a2.7 2.7 0 0 0-5.4 0v6H6a3 3 0 0 1-3-3Z",
  "/clips": "M9 3h6q5 0 5 5v8q0 5-5 5H9q-5 0-5-5V8q0-5 5-5ZM4 8h16M11 3 8 8m9-5-3 5m-4 3.5v6l5-3Z",
  "/im": "M21.5 11.7a9.5 9 0 0 1-9.5 9c-1.4 0-2.7-.3-3.9-.8l-5 1.1 1.2-4.2a9.5 9 0 1 1 17.2-5.1ZM8 10h8m-8 4h5",
  "/notifications": "M5.5 9.5a6.5 6.5 0 0 1 13 0c0 3 1 4.6 2 6a1.6 1.6 0 0 1-1.3 2.5H4.8a1.6 1.6 0 0 1-1.3-2.5c1-1.4 2-3 2-6ZM10 21q2 1.7 4 0",
  more: "M5 3h3q2 0 2 2v3q0 2-2 2H5q-2 0-2-2V5q0-2 2-2Zm11 0h3q2 0 2 2v3q0 2-2 2h-3q-2 0-2-2V5q0-2 2-2ZM5 14h3q2 0 2 2v3q0 2-2 2H5q-2 0-2-2v-3q0-2 2-2Zm9 3.5h7M17.5 14v7",
};
function DockIcon({href}:{href:string}) {
  return <span class="sn-dock-icon" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d={dockPaths[href]}/></svg></span>;
}

function Shell() {
  const design=useNetwork();
  const path = usePath();
  const user = useMe();
  useLayoutEffect(()=>resetPositions,[user?.id]);
  const motion=activeAnimations(user);
  useLayoutEffect(()=>window.mangoMotion.sync(user?.id,motion.enabled),[user?.id,motion.enabled]);
  useLayoutEffect(()=>{
    window.MangoLive?.owner(user && !user.consent_required ? user.id : null);
    startTrail(user && !user.consent_required ? user.id : null,get,put);
    return ()=>{window.MangoLive?.owner(null);startTrail(null,get,put)};
  },[user?.id,user?.consent_required]);
  useSectionMotion(path,motion.enabled);
  useCursorTrail(motion.cursor_trail,motion.cursor_style);
  useTVLink(user && !user.consent_required ? user.id : undefined);
  useScreenSamples(user && !user.consent_required ? user.id : undefined);
  useEffect(() => {
    if (!user || user.consent_required) return;
    const track = () => { if (document.visibilityState === "visible") productEvent("session"); };
    track();
    const timer = window.setInterval(track, 900000);
    document.addEventListener("visibilitychange", track);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", track); };
  }, [user?.id, user?.consent_required]);
  const [notice,setNotice]=useState(0);
  const [unread, setUnread] = useState(0);
  const [more, setMore] = useState(false);
  const [sectionQuery, setSectionQuery] = useState("");
  const englishSections = useLocale() === "en";
  useEffect(() => { if (!more) setSectionQuery(""); }, [more]);
  const moreButton=useRef<HTMLButtonElement>(null);
  const sheet=useRef<HTMLDialogElement>(null);
  function closeMore(){ setMore(false); }
  useLayoutEffect(()=>{
    const dialog=sheet.current;
    if(!more || !dialog)return;
    const small=matchMedia("(max-width:760px)");
    const dismiss=()=>setMore(false);
    const back=moreButton.current;
    dialog.showModal();
    small.addEventListener("change",dismiss);
    return ()=>{
      dialog.close();
      small.removeEventListener("change",dismiss);
      if(back?.isConnected && small.matches) back.focus({preventScroll:true});
    };
  },[more]);
  const musicActive=["/music","/music/artist"].includes(path.split("?")[0]);

  const [player,setPlayer]=useState<MiniPlayerState|null>(null);
  useEffect(()=>{
    const icon=document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if(!icon||!player)return;
    const original=icon.getAttribute("href");
    icon.href=player.paused?"/static/music-play.svg":"/static/music-pause.svg";
    return ()=>{if(original!==null)icon.setAttribute("href",original);else icon.removeAttribute("href");};
  },[player!==null,player?.paused]);

  const [hidden,setHidden] = useState<string[]>([]);
  useEffect(()=>{const update=()=>setHidden(user?hiddenSections(user.id):[]);update();window.addEventListener("sn-navigation",update);return()=>window.removeEventListener("sn-navigation",update);},[user?.id]);
  useEffect(() => setMore(false), [path]);

  const countUnread = () => get<{ unread: number }>("/notifications?limit=1").then((r) => setUnread(r.unread), () => {});
  useEffect(() => {
    countUnread();
    const notification = on("notification", () => { setUnread((n) => n + 1); setNotice(n=>n+1); playNotificationSound();
      animateTargets("notifications",'.notification-menu .header-action svg,nav a[href="/notifications"] svg'); });
    const message = on("message", (m) => { if (!m.silent && user && m.sender_id && m.sender_id !== user.id) playNotificationSound(); });
    return () => { notification(); message(); };
  }, [user?.id]);

  if (!user) return <Loading />;
  if (user.consent_required && isReference(path.split("?")[0])) return <ReferencePage path={path.split("?")[0]} />;
  if (user.consent_required && !path.startsWith("/settings") && !path.startsWith("/data_protection")) return <ConsentGate />;
  const currentPath = path.split("?")[0];
  const active = (href: string) => currentPath === href || (href !== "/" && currentPath.startsWith(href + "/"));
  const allGroups: [string, NavItem[]][] = !isStaff() ? navGroups
    : [...navGroups.slice(0, 2), [navGroups[2][0], [...navGroups[2][1], ["/admin", user.role === "admin" ? "Админка" : "Модерация"]]]];
  const groups: [string,NavItem[]][] = allGroups.map(([title,items])=>[title,items.filter(([url])=>!hidden.includes(url)&&!blocked(design,url))]);
  const term = sectionQuery.trim().toLocaleLowerCase();
  const visibleGroups = groups.map(([title, items]) => ({
    title, links: items.filter(([,label]) => !term || (tr(title)+" "+tr(label)).toLocaleLowerCase().includes(term)),
  })).filter(group => group.links.length > 0);
  const link = (href: string, label: string, cls?: string, full?: string) => (
    <a key={href} href={href} class={cls} data-destination={navIcon(href)} aria-label={full && full !== label ? (href === "/notifications" && unread > 0 ? `${full}, новых: ${unread}` : full) : undefined} aria-current={active(href) ? "page" : undefined}>
      {cls==="tab" ? <DockIcon href={href}/> : <Icon name={navIcon(href)} />}<span>{tr(label)}</span>{href === "/notifications" && unread > 0 && <span class="badge" aria-label={`новых: ${unread}`}>{unread>99?"99+":unread}</span>}
    </a>
  );
  return (
    <div class="shell" data-motion={motion.enabled?"on":"off"}>
      {motion.enabled && <ActionFlourish key={user.id}/>}
      <CallManager />
      <MangoToast count={notice}/>
      <ErrorToasts key={user.id}/>
      <header class="topbar"><HeaderDecor key={user.id} user={user.id}/><div class="topbar-in">
        <a href="/" class="wordmark" aria-label={design.name+" — лента"}><span class={"brand-mark"+([...design.mark].length>1?" brand-pair":"")} aria-hidden="true">{design.mark}</span><span class="network-name">{design.name}</span></a>
        <QuickSearch key={user.id} user={user} path={path}/>
        <div class="topbar-actions"><NotificationMenu unread={unread} onRead={countUnread}/><a href="/music" class="header-action" aria-label="Открыть музыку"><Icon name="music" /></a></div>
        <MiniPlayer player={player}/>
        <AccountMenu user={user} />
      </div></header>
      <div class={path === "/" || path.startsWith("/?") ? "layout layout-feed" : "layout"}>
      <nav class="sidenav" aria-label="Разделы">
        <a href={`/u/${user.username}`} aria-label="Мой профиль" aria-current={active(`/u/${user.username}`) ? "page" : undefined}><Icon name="profile" /><span>{tr("Профиль")}</span></a>
        {groups.map(([title, items], index) => index === 0 ? (
          <section key={title} class="nav-group"><h2 class="nav-title">{title}</h2><ul>{items.map(([href,label])=><li key={href}>{link(href,label)}</li>)}</ul></section>
        ) : <details class="nav-group nav-secondary" key={title} open={items.some(([href])=>active(href))}><summary>{title}<Icon name="chevron"/></summary><ul>{items.map(([href,label])=><li key={href}>{link(href,label)}</li>)}</ul></details>)}
        <ul><li><button class="link" onClick={() => void logout().catch(() => {})}>{tr("Выйти")}</button></li></ul>
        <SidebarFooter/>
      </nav>
      <nav ref={bar=>dockPosition(bar)} data-navigation={motion.navigation} class={more?"tabbar open-more":"tabbar"} aria-label="Главные разделы">
        {tabs.filter(([url])=>!blocked(design,url)).map(([href, label, full]) => link(href, label, "tab", full))}
        <button ref={moreButton} aria-haspopup="dialog" class={more ? "tab active" : "tab"} aria-controls={more?"sn-more":undefined} aria-expanded={more} onClick={() => setMore(!more)}>
          <DockIcon href="more"/><span>{tr("Ещё")}</span>
        </button>
      </nav>
      {more && (
        <dialog ref={sheet} id="sn-more" class="more-sheet" aria-label={tr("Все разделы")}
          onCancel={event=>{event.preventDefault();closeMore();}}
          onClick={event=>{
            const target=event.target as HTMLElement;
            if(target.closest("a")){closeMore();return;}
            if(target!==sheet.current)return;
            const box=target.getBoundingClientRect();
            if(event.clientX<box.left || event.clientX>box.right || event.clientY<box.top || event.clientY>box.bottom)closeMore();
          }}>
          <div class="sn-sheet-head"><h2>{tr("Все разделы")}</h2>
            <button class="sn-dismiss" aria-label={tr("Закрыть меню")} onClick={closeMore}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
            </button>
          </div>
          <label class="section-lookup">
            <Icon name="search"/>
            <input type="search" aria-label={englishSections?"Find a section":"Найти раздел"}
              placeholder={englishSections?"Find a section":"Найти раздел"} value={sectionQuery}
              onInput={event=>setSectionQuery(event.currentTarget.value)}/>
          </label>
          {visibleGroups.map(({title,links}) => (
            <section key={title}><h2 class="nav-title">{tr(title)}<span>{links.length}</span></h2>
              <div class="more-grid">{links.map(([href,label])=>link(href,label,"more-item"))}</div>
            </section>
          ))}
          {!visibleGroups.length && <p class="section-empty" role="status">
            {englishSections?"No matching sections":"Разделы не найдены"}
            <button class="link" onClick={()=>setSectionQuery("")}>{englishSections?"Clear search":"Сбросить поиск"}</button>
          </p>}
          <button class="ghost" onClick={() => void logout().catch(() => {})}>{tr("Выйти")}</button>
          <SidebarFooter/>
        </dialog>
      )}
      <main class="content" id="main" tabIndex={-1}>
        <Calendar key={user.id} due/>
        {!user.email_verified && <VerifyBanner email={user.email} />}
        {<div hidden={!musicActive}><MusicPage key={user.id} userId={user.id} active={musicActive} onPlayerChange={setPlayer}/></div>}
        {(path==="/"||path.startsWith("/?"))&&<NetworkHome design={design}/>}
        {blocked(design,path)?<section class="music-panel"><h1>Раздел отключён</h1><a href="/">Перейти в ленту</a></section>:routes(path, () => setUnread(0), user.id)}
      </main>
      <DownloadTray key={user.id} style={motion.download}/>
      <QuickChats key={user.id} path={path}/>
      {(path === "/" || path.startsWith("/?")) && <FeedAside />}
      </div>
    </div>
  );
}

function VerifyBanner({ email }: { email: string }) {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <div class="banner" role="status">
      <p>Подтвердите почту {email}: без этого недоступны кошелёк и покупки.</p>
      {sent ? <p class="muted">Письмо отправлено. Проверьте почту и папку «Спам».</p> :
        <button class="ghost" onClick={() => post("/users/me/email/verification").then(() => setSent(true), setError)}>Отправить письмо ещё раз</button>}
      <ErrorLine error={error} />
    </div>
  );
}

const publicInfo = ["/about","/authors","/business","/safety"];
function isReference(path:string) {
  return publicInfo.includes(path) || ["/help","/legal-info","/coins"].includes(path)
    || (path === "/developers" && ["home","docs","api","rules"].includes(query("tab")||"home"));
}
function ReferencePage({path}:{path:string}) {
  return <main class="content public-reference">
    <nav aria-label="Информация о сервисе">
      <a class="wordmark" href="/">socialnet</a>
      <a href="/help">Помощь</a><a href="/legal-info">Правила</a><a href="/coins">Монеты</a>
      <a href="/">{me()?"К согласию":"Войти"}</a>
    </nav>
    {path==="/legal-info"?<LegalIndex/>:path==="/help"?<HelpPage/>:path==="/coins"?<CoinGuide/>:
      path==="/developers"?<DevelopersPage/>:<InfoPage kind={path.slice(1)}/>}
    <nav aria-label="О SocialNet">
      <a href="/about">О сервисе</a><a href="/authors">Авторам</a><a href="/business">Сообществам</a>
      <a href="/developers">Разработчикам</a><a href="/safety">Цифровой комфорт</a>
    </nav>
  </main>;
}

function App() {
  useLocale();
  useEffect(()=>{void loadLocale();loadNetwork();window.addEventListener("online",loadNetwork);return()=>window.removeEventListener("online",loadNetwork)},[]);
  const [state, setState] = useState<"loading" | "in" | "out" | "error">("loading");
  const [failure,setFailure]=useState<ScreenKind|null>(null);
  function failed(e:unknown){
    setFailure(screenFor(Number((e as {status?:number})?.status)||0,navigator.onLine));
    setState("error");
  }
  const [attempt, setAttempt] = useState(0);
  const lp = usePath().split("?")[0];
  useEffect(() => {
    let active = true, restoring = false, generation = 0;
    const updates = on("action_animations", data => applyAnimations(data.user_id, data.animations));
    const reconnect = on("realtime_connected", () => {
      const id = me()?.id;
      if (id) void get<ActionAnimations>("/users/me/animations")
        .then(a => { if (active) applyAnimations(id, a); })
        .catch(() => { /* keep the profile value until the next update */ });
    });
    const identify = async () => {
      const run = ++generation;
      setState("loading");
      try {
        await loadMe();
        if (!active || run !== generation) return;
        if (!signedIn()) { setMe(null); setState("out"); return; }
        startRealtime(); setState("in");
      } catch (e) {
        if (active && run === generation) failed(e);
      }
    };
    const off = onAuthChange((inNow) => {
      if (inNow) { if (!restoring) void identify(); }
      else { ++generation; stopRealtime(); setMe(null); if (active) setState("out"); }
    });
    const restore = async () => {
      if (restoring) return;
      restoring = true;
      setState("loading");
      try {
        const ok = signedIn() || await refresh();
        if (!active) return;
        if (ok) await identify(); else setState("out");
      } catch (e) { if (active) failed(e); }
      finally { restoring = false; }
    };
    const online = () => { if (!me()) void restore(); };
    window.addEventListener("online", online);
    void restore();
    return () => { active = false; ++generation; off(); updates(); reconnect(); window.removeEventListener("online", online); };
  }, [attempt]);
  // ссылки из писем и восстановление пароля — без входа
  if (lp === "/verify-email") return <VerifyEmailPage />;
  if (lp === "/data_protection" && state !== "in") return <DataProtectionPage standalone/>;
  if (lp === "/reset-password") return <ResetPasswordPage />;
  if (lp === "/forgot-password" && state !== "in") return <ForgotPasswordPage />;
  if (state === "loading") return <SessionScreen />;
  if (state==="error" && !navigator.onLine && lp!=="/assistant") return <main class="content offline-only"><OfflinePage /><button class="ghost" onClick={()=>setAttempt(n=>n+1)}>{tr("Повторить")}</button></main>;
  if (state==="error" && failure && lp!=="/offline") return <main class="content"><MangoStatus kind={failure} retry={()=>setAttempt(n=>n+1)}/></main>;
  if (lp === "/assistant" && (state === "error" || (state === "out" && !navigator.onLine))) return <main class="content offline-only"><AIChatPage offlineOnly /></main>;
  if (state === "error") return <><SessionScreen error retry={() => setAttempt(n => n + 1)}/>{lp === "/offline" && <OfflinePage />}</>;
  // A reachable LAN server can return 401 even when the browser reports offline.
  if (state === "out" && location.pathname === "/offline") return <main class="content offline-only"><OfflinePage /><p><a href="/">Войти</a></p></main>;
  if (state === "in") return <Shell />;
  if (isReference(lp)) return <ReferencePage path={lp}/>;
  // гость на главной — форма входа и витрина; по ссылке вглубь — только вход
  return lp === "/" ? <><AuthPage /><Showcase /></> : <AuthPage />;
}

setupNative(); // в приложении для Android — фоновая запись трека
installLinkGuard();
installErrorCapture();
// A standalone public screen: no account lookup, previews or destination network requests.
const appRoot = document.getElementById("app")!;
appRoot.replaceChildren();
render(location.pathname === "/away" ? <LinkCheckPage /> : <App />, appRoot);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch((e) => console.warn("service worker", e));
}
