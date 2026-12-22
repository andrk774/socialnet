// Витрина для гостей под формой входа: ближайшие походы и маршруты
// каталога (GET /showcase, без входа).
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { UserCard, fullName } from "./api.js";

interface Hike { id: number; title: string; place: string; starts_at: string; difficulty: number | null; capacity: number | null; going_count: number }
interface RouteHit { id: string; title: string; distance_m: number; gain_m: number; author: UserCard; url: string }

import { useLocale } from "./i18n.js";

export function Showcase() {
  const en = useLocale() === "en";
  const dateFmt = new Intl.DateTimeFormat(en ? "en-GB" : "ru-RU", { day: "numeric", month: "long", weekday: "short" });
  const levels = en ? ["", "Easy", "Moderate", "Intermediate", "Difficult", "Very difficult"] :
    ["", "Лёгкий", "Несложный", "Средний", "Трудный", "Очень трудный"];
  const features = [
    [en ? "Friends" : "Друзья и общение", en ? "Share news in group chats or catch up on a video call." : "Обсуждайте новости в чатах и созванивайтесь по видео.",
      "M4 18l-1 4 5-2h7a6 6 0 0 0 6-6v-4a6 6 0 0 0-6-6H9a6 6 0 0 0-6 6v4q0 2 1 4M8 12h.2m3.8 0h.2m3.8 0h.2"],
    [en ? "Music" : "Музыка", en ? "Collect favourite tracks in playlists and share them with friends." : "Собирайте любимые треки в плейлисты и делитесь ими с друзьями.",
      "M9 17V6l11-3v12M9 10l11-3M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0M20 15a3 3 0 1 1-6 0 3 3 0 1 1 6 0"],
    [en ? "Photos and clips" : "Фото и клипы", en ? "Keep memories in albums and share short videos." : "Сохраняйте фотографии в альбомах и публикуйте короткие видео.",
      "M7 3h10q4 0 4 4v10q0 4-4 4H7q-4 0-4-4V7q0-4 4-4M3 17l4-4q1-1 2 0l2 2 5-5q1-1 2 0l3 3M10 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0"],
  ];
  const [d, setD] = useState<{ hikes: Hike[]; routes: RouteHit[] } | null>(null);
  useEffect(() => { fetch("/api/v1/showcase").then((r) => (r.ok ? r.json() : null)).then(setD, () => {}); }, []);
  return (
    <div class="sn-explore">
      <section class="showcase sn-explore-inner" aria-labelledby="sn-feature-title">
        <h2 id="sn-feature-title">{en ? "Discover SocialNet" : "Возможности SocialNet"}</h2>
        <ul class="sn-features">
          {features.map(([title, text, icon]) => <li key={title}>
            <svg width="44" height="44" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={icon}/></svg>
            <h3>{title}</h3><p>{text}</p>
          </li>)}
        </ul>
        <div class="sn-trails">
          <img src="/static/entry-trail.svg" width="680" height="250" loading="lazy" alt=""/>
          <h2>{en ? "Plan a weekend hike" : "Куда пойти в выходные?"}</h2>
          <p>{en ? "Find a route by distance and elevation gain." : "Подберите маршрут по длине и набору высоты."}</p>
          <a href="/trails">{en ? "Explore routes" : "Каталог маршрутов"} <span aria-hidden="true">→</span></a>
        </div>
        {!!d?.hikes?.length && <>
          <h2>{en ? "Upcoming hikes" : "Ближайшие походы"}</h2>
          <ul class="showcase-hikes sn-plans">
            {d.hikes.map(x => <li key={x.id}>
              <a href={`/events/${x.id}`}>{x.title}</a>
              <span>{dateFmt.format(new Date(x.starts_at))}{x.place ? " · " + x.place : ""}</span>
              <span>{x.difficulty ? levels[x.difficulty] + " · " : ""}{en ? "Going " : "Участников "}{x.going_count}{x.capacity ? (en ? " of " : " из ") + x.capacity : ""}</span>
            </li>)}
          </ul>
        </>}
        {!!d?.routes?.length && <>
          <h2>{en ? "Routes" : "Маршруты"}</h2>
          <ul class="sn-plans">
            {d.routes.map(r => <li key={r.id}>
              <a href={r.url}>{r.title}</a>
              <span>{(r.distance_m / 1000).toLocaleString(en?"en-GB":"ru-RU",{maximumFractionDigits:1})}{en ? " km · Ascent " : " км · Набор высоты "}{r.gain_m}{en ? " m" : " м"}</span>
              <span>{fullName(r.author)}</span>
            </li>)}
          </ul>
        </>}
      </section>
      <footer class="sn-explore-inner">
        <a href="#main" class="sn-back">SocialNet ↑</a>
        <a href="/about">{en?"About":"О сервисе"}</a>
        <a href="/help">{en?"Help":"Помощь"}</a>
        <a href="/safety">{en?"Safety":"Безопасность"}</a>
        <a href="/legal/terms">{en?"Terms":"Соглашение"}</a>
        <a href="/legal/privacy">{en?"Privacy":"Конфиденциальность"}</a>
      </footer>
    </div>
  );
}
