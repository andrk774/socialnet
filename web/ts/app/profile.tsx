import { celebrate } from "./socialmotion.js";
import { ProfileBadges, MusicStatus, Showcase, ShowcaseActions } from "./profileshowcase.js";
import { ProfileSupport } from "./supportcoins.js";
import { ProfileMedia } from "./profilemedia.js";
import { ProfileDetails, ProfileActions } from "./profiledetails.js";
import { ProfileCover, ProfileMotion } from "./profilecover.js";
import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { UserCard, api, fullName, get, post } from "./api.js";
import { ProfileSidebar, ProfileWall } from "./profilecolumns.js";
import { PostList } from "./posts.js";
import { navigate } from "./router.js";
import { Avatar, ErrorLine, Loading, useLoad } from "./ui.js";
import { ReportButton } from "./report.js";
import { OrganizerReviews } from "./reviews.js";
import { AvatarUpload } from "./uploads.js";
import { startCall } from "./calls.js";

interface Profile extends UserCard {
  closed: boolean; plus?: boolean; status_text?: string; city?: string; about?: string;
  relationship: { status: "self" | "friends" | "request_sent" | "request_received" | "none"; i_blocked: boolean; can_write: boolean };
  presence?: { online?: boolean; last_seen_approx?: string };
}

const friendLabel: Record<string, string> = {
  none: "Добавить в друзья", request_sent: "Отменить заявку", request_received: "Принять заявку", friends: "Удалить из друзей",
};

export function ProfilePage({ username }: { username: string }) {
  const prof = useLoad(() => get<Profile>(`/users/by-username/${encodeURIComponent(username)}`), [username]);
  const showcase = useLoad(async () => {
    const person = prof.data;
    if(!person || person.closed || person.username.toLowerCase() !== username.toLowerCase())return null;
    return {id:person.id,view:await get<Showcase>(`/users/${person.id}/showcase`)};
  },[username,prof.data]);
  const [error, setError] = useState<unknown>(null);
  if (prof.error) return <ErrorLine error={prof.error} />;
  const u = prof.data;
  if (!u || u.username.toLowerCase() !== username.toLowerCase()) return <Loading />;
  const view = !u.closed && showcase.data?.id===u.id ? showcase.data.view : undefined;
  const rel = u.relationship.status;

  async function friend() {
    setError(null);
    try {
      if (rel === "none" || rel === "request_received") {await post(`/users/${u!.id}/friend`);celebrate("friends");}
      else await api("DELETE", `/users/${u!.id}/friend`);
      prof.reload();
    } catch (e) { setError(e); }
  }

  return (
    <div class="profile" data-showcase={view?.settings.theme}>
      {!u.closed&&<ProfileCover key={u.id} id={u.id} self={rel === "self"} video={view?.cover_url}/>}<header class={u.closed?"profile-head":"profile-head profile-head-covered"}>
        {view?.avatar_url?<div class="showcase-face"><Avatar user={u} size={144}/><ProfileMotion key={view.avatar_url} url={view.avatar_url} portrait/></div>:rel === "self" ? <AvatarUpload user={u} onSaved={prof.reload} /> : <Avatar user={u} size={144} />}
        <div>
          <h1>{fullName(u)}<AccountBadge id={u.id}/>{u.plus && <span class="plus-badge" title="SocialNet Premium · Подписка «Плюс»">Плюс</span>}</h1>
          <p class="muted">@{u.username}{u.presence?.online ? " · в сети" : ""}</p>
          {u.status_text && <p class="status">{u.status_text}</p>}
          {u.city && <p class="muted">{u.city}</p>}{view?.music&&<MusicStatus track={view.music}/>}{!u.closed&&<ProfileDetails user={u}/>}{rel==="self"&&<a href="/profile-preview">Как видят мой профиль</a>}
        </div>
        {rel === "self" && <ProfileActions user={u} reload={prof.reload}/>}
        {rel !== "self" && (
          <div class="profile-actions">
            <button class={rel === "none" || rel === "request_received" ? "primary" : "ghost"} onClick={friend}>{friendLabel[rel]}</button>
            {u.relationship.can_write && <button class="ghost" onClick={() => navigate(`/im/u/${u.id}`)}>Написать</button>}
            {u.relationship.can_write && <button class="ghost" onClick={() => startCall(u)}>Позвонить</button>}
            <ReportButton target={{ type: "user", id: u.id }} cls="ghost" />
          </div>
        )}
      </header>
      <ErrorLine error={error||showcase.error} />
      {!u.closed && rel!=="self" && <ProfileSupport key={u.id} person={u} self={false} />}
      {rel==="self"&&view&&<ShowcaseActions id={u.id} plus={!!u.plus} view={view} reload={showcase.reload}/>}
      <div class={rel==="self"?"profile-columns":""}>
      <div class={rel==="self"?"profile-primary":""}>
      {(view?.settings.blocks??["about","media","reviews"]).map(block=>{
        switch(block){
          case "about": return u.about&&<p class="about">{u.about}</p>;
          case "media": return rel==="self"&&<ProfileMedia key={u.id} id={u.id}/>;
          case "reviews": return !u.closed&&<OrganizerReviews userId={u.id} />;
          case "badges": return view&&<ProfileBadges view={view}/>;
          case "interests": return view?.common?.length?<p class="showcase-common">Общие интересы · {view.common.join(" · ")}</p>:null;
          default: return null;
        }
      })}
      {u.closed ? <p class="empty">Профиль закрыт. Записи видят только друзья.</p> : (
        rel==="self"?<ProfileWall key={u.id} id={u.id}/>:<PostList path={`/users/${u.id}/posts`} empty="Записей пока нет."/>
      )}
      </div>
      {rel==="self"&&!u.closed&&<ProfileSidebar key={u.id} id={u.id}/>}
      </div>
    </div>
  );
}
import { AccountBadge } from "./account-labels.js";
