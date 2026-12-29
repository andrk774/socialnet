import { h } from "../vendor/preact/index.js";
import { useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, Audience, get, patch, Self } from "./api.js";
import { useLocale } from "./i18n.js";
import { me, useMe } from "./session.js";

type Profile = Self & {privacy?: {profile_visibility?: string}};

export function AudienceHint({audience, community}: {audience: Audience; community: boolean}) {
  const en = useLocale() === "en";
  const profile = (useMe() as Profile | null)?.privacy?.profile_visibility;
  let text: string;
  if (community) text = en ? "Community visibility rules apply." : "Запись увидят те, кому доступно сообщество.";
  else if (audience === "only_me" || profile === "only_me")
    text = en ? "Only you can see this post." : "Сейчас запись видна только вам.";
  else if (audience === "list")
    text = en ? "Only you and the friends you select can see this post." : "Запись увидите вы и выбранные друзья.";
  else if (audience === "friends")
    text = en ? "Only you and your friends can see this post." : "Запись увидите вы и ваши друзья.";
  else if (profile === "friends")
    text = en ? "Friends only for now. If you open your profile, anyone can read this post without following you."
      : "Сейчас запись увидят друзья. Если открыть профиль, её смогут читать и без подписки.";
  else text = en ? "On an open profile, anyone can read this post without following you."
    : "В открытом профиле запись увидят все, даже без подписки.";
  return <small role="status" class="muted" style={{display:"block",flexBasis:"100%",lineHeight:1.45}}>{text}</small>;
}

export function ShareNotice() {
  const en = useLocale() === "en";
  return <p class="muted">{en ? "A link keeps the original audience. Only people with access can open this post."
    : "Ссылка сохраняет настройки приватности. Открыть запись смогут только те, у кого есть доступ."}</p>;
}

interface Review {count: number; revision: string; sample: number[]}
const path = "/users/me/public-posts";

export function PublicPostSettings() {
  const user = useMe();
  return user ? <ReviewPanel key={user.id} owner={user.id}/> : null;
}

function ReviewPanel({owner}: {owner:number}) {
  const en = useLocale() === "en";
  const [review, preview] = useState<Review | null>(null);
  const [busy, working] = useState(false);
  const [note, notify] = useState("");
  const [error, warn] = useState("");
  const locked = useRef(false);
  async function run(confirmed?:Review) {
    if (locked.current || me()?.id !== owner) return;
    locked.current = true;
    working(true);
    notify("");
    warn("");
    try {
      if (!confirmed) {
        const result = await get<Review>(path);
        if (result.count) preview(result);
        else notify(en ? "No posts set to Everyone." : "Записей с аудиторией «Все» нет.");
      } else {
        const result = await patch<{changed:number}>(path, {revision:confirmed.revision,confirm:true});
        preview(null);
        notify(en ? `Updated ${result.changed} posts. Only friends can see them, subject to profile privacy.`
          : `Изменено записей — ${result.changed}. Аудитория теперь «Друзья». Ограничения профиля сохранены.`);
      }
    } catch (e) {
      preview(null);
      warn(e instanceof ApiError && e.status === 409
        ? (en ? "Your posts changed. Review them again." : "Список записей изменился. Проверьте его ещё раз.")
        : (en ? "Could not verify the result. Check your posts again." : "Не удалось проверить результат. Запросите список ещё раз."));
    } finally {
      locked.current = false;
      working(false);
    }
  }
  return <section class="stack">
    <h2>{en ? "Past posts" : "Опубликованные записи"}</h2>
    <p>{en ? "Review personal posts set to Everyone. They can be read without following you when your profile is open."
      : "Проверьте личные записи с аудиторией «Все». Когда профиль открыт, их можно читать без подписки."}</p>
    {review ? <div class="stack">
      <strong role="status">{en ? `Posts to restrict — ${review.count}` : `Записей для изменения — ${review.count}`}</strong>
      <div class="row" style={{flexWrap:"wrap"}}>
        <span>{en ? "Latest posts" : "Последние записи"}</span>
        {review.sample.map(id=><a key={id} href={`/p/${id}`} target="_blank" rel="noopener noreferrer">№{id}</a>)}
      </div>
      <p>{en ? "This updates all posts in the review, including those not shown above. Community posts, future posts and previously restricted posts stay unchanged. You can reopen posts individually."
        : "Изменятся все найденные записи, включая те, которых нет в примерах. Записи сообществ, будущие и уже закрытые публикации останутся без изменений. Открыть записи снова можно по одной."}</p>
      <div class="row" style={{flexWrap:"wrap"}}>
        <button type="button" class="primary" disabled={busy} onClick={()=>void run(review)}>{en ? "Limit all to friends" : "Оставить только друзьям"}</button>
        <button type="button" class="ghost" disabled={busy} onClick={()=>preview(null)}>{en ? "Cancel" : "Отмена"}</button>
      </div>
    </div> : <div><button type="button" class="ghost" disabled={busy} onClick={()=>void run()}>{en ? "Review posts" : "Проверить записи"}</button></div>}
    {error && <p role="alert">{error}</p>}
    <span role="status">{busy ? (en ? "Please wait…" : "Подождите…") : note}</span>
  </section>;
}
