import { SearchHistorySettings } from "./searchhistory.js";
import {tr,translate,useLocale} from "./i18n.js";
// /search?q= — общий поиск: походы, маршруты каталога, статьи, люди,
// сообщества, музыка. «Всё» — по несколько из каждого раздела.
import { SearchLens } from "./searchlens.js";
import { h, Fragment, ComponentChildren } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { UserCard, fullName, get } from "./api.js";
import { query } from "./router.js";
import { Avatar, Empty, ErrorLine, Loading, useLoad } from "./ui.js";

interface Hit { id: number | string; [k: string]: any }
type Kind = "hikes" | "routes" | "articles" | "users" | "communities" | "tracks" | "posts" | "videos" | "clips";
const tabs: [Kind | "all", string][] = [["all", "Всё"], ["posts","Публикации"], ["videos","Видео"], ["clips","Клипы"], ["hikes", "Походы"], ["routes", "Маршруты"], ["articles", "Статьи"],
  ["users", "Люди"], ["communities", "Сообщества"], ["tracks", "Музыка"]];
const sections: Kind[] = ["users", "communities", "posts", "clips", "videos", "tracks", "articles", "hikes", "routes"];

const km = (m: number) => `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} ${tr("км")}`;

function Item({ kind, x }: { kind: Kind; x: Hit }): ComponentChildren {
  const locale=useLocale(),dateFmt=new Intl.DateTimeFormat(locale,{day:"numeric",month:"long",weekday:"short"});
  switch (kind) {
    case "posts": case "clips": return <li><a href={`/p/${x.id}`}>{String(x.text || tr("Публикация с видео")).slice(0,180)}</a><span class="muted"> · {fullName(x.author as UserCard)}</span></li>;
    case "videos": return <li><a href={`/videos?video=${x.id}`}>{x.poster_url && <img class="search-video-cover" src={String(x.poster_url)} alt="" loading="lazy"/>}{String(x.title)}</a></li>;
    case "hikes": return <li><a href={`/events/${x.id}`}>{x.title}</a> <span class="muted">{dateFmt.format(new Date(x.starts_at))} · {translate(x.capacity?"search.attendanceCapacity":"search.attendance",{count:x.going_count,capacity:x.capacity})}</span></li>;
    case "routes": return <li><a href={x.url} target="_blank" rel="noopener">{x.title}</a> <span class="muted">{km(x.distance_m)}, {translate("search.elevation",{count:x.gain_m})} · {fullName(x.author as UserCard)}</span></li>;
    case "articles": return <li><a href={`/articles/${x.id}`}>{x.title}</a> <span class="muted">{fullName(x.author as UserCard)}</span></li>;
    case "users": return <li><Avatar user={x as unknown as UserCard} size={32} /> <a href={`/u/${x.username}`}>{fullName(x as unknown as UserCard)}</a> <span class="muted">{locale==="en"?"Profile":"Профиль"} · @{x.username}</span></li>;
    case "communities": return <li><a href={`/c/${x.slug}`}>{x.name}</a> <span class="muted">{locale==="en"?"Community":"Сообщество"} · /c/{x.slug} · {x.members_count} {tr("уч.")}</span></li>;
    default: return <li><a href={`/music?track=${x.id}`}>{x.artist} — {x.title}</a></li>;
  }
}

export function SearchPage() {
  useLocale();
  const [revision, refresh] = useState(0);
  useEffect(() => {
    const update = () => { if (document.visibilityState === "visible") refresh(n => n + 1); };
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => { window.removeEventListener("focus", update); document.removeEventListener("visibilitychange", update); };
  }, []);
  const q = query("q") ?? "";
  const [type, setType] = useState<Kind | "all">(()=>tabs.some(([k])=>k===query("type"))?query("type") as Kind:"all");
  const res = useLoad(() => (q.trim().length < 2 ? Promise.resolve(null) :
    get<Record<string, Hit[]>>(`/search?q=${encodeURIComponent(q)}&type=${type}`)), [q, type, revision]);
  const data = res.data;
  // Keep the full posts list for older clients. In “All”, show each post only once.
  const clipIds = new Set(data?.clips?.map(x=>x.id));
  const d = data && type==="all" && clipIds.size ?
    {...data,posts:data.posts.filter(x=>!clipIds.has(x.id))} : data;
  return (
    <section class="search-page">
      <h1>{tr("Поиск")}{q && `: ${q}`}</h1><a class="geo-entry" href="/search/geo">{tr("⌖ Фото и записи на карте")}</a>
      <SearchHistorySettings/>
      <div class="tabs" role="tablist">
        {tabs.map(([k, label]) => <button key={k} role="tab" aria-selected={type === k} class={type === k ? "tab on" : "tab"} onClick={() => setType(k)}>{tr(label)}</button>)}
      </div>
      {q.trim().length < 2 ? <><SearchLens/><Empty>{tr("Введите хотя бы две буквы: имя, название, исполнителя или тему публикации.")}</Empty></> :
        res.error ? <ErrorLine error={res.error} /> : !d ? <Loading /> : type !== "all" ? (
          d.items.length === 0 ? <Empty>{tr("Ничего не нашлось. Попробуйте другое написание.")}</Empty> :
            <ul class="plain-list">{d.items.map((x) => <Item key={x.id} kind={type} x={x} />)}</ul>
        ) : sections.every((k) => !d[k]?.length) ? <Empty>{tr("Ничего не нашлось. Попробуйте другое написание.")}</Empty> : (
          <>{sections.filter((k) => d[k]?.length).map((k) => (
            <section key={k} class="search-section" data-kind={k}>
              <h2>{tr(tabs.find(([t]) => t === k)![1])}</h2>
              <ul class="plain-list">{d[k].map((x) => <Item key={x.id} kind={k} x={x} />)}</ul>
              {d[k].length >= 5 && <button class="link" onClick={() => setType(k)}>{tr("Показать все")}</button>}
            </section>
          ))}</>
        )}
    </section>
  );
}
