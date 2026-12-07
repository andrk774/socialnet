// /search?q= — общий поиск: походы, маршруты каталога, статьи, люди,
// сообщества, музыка. «Всё» — по несколько из каждого раздела.
import { h, Fragment, ComponentChildren } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { UserCard, fullName, get } from "./api.js";
import { query } from "./router.js";
import { Avatar, Empty, ErrorLine, Loading, useLoad } from "./ui.js";

interface Hit { id: number | string; [k: string]: any }
type Kind = "hikes" | "routes" | "articles" | "users" | "communities" | "tracks" | "posts" | "videos" | "clips";
const tabs: [Kind | "all", string][] = [["all", "Всё"], ["posts","Публикации"], ["videos","Видео"], ["clips","Клипы"], ["hikes", "Походы"], ["routes", "Маршруты"], ["articles", "Статьи"],
  ["users", "Люди"], ["communities", "Сообщества"], ["tracks", "Музыка"]];
const sections: Kind[] = ["users", "communities", "posts", "videos", "tracks", "articles", "hikes", "routes"];

const dateFmt = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", weekday: "short" });
const km = (m: number) => `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} км`;

function Item({ kind, x }: { kind: Kind; x: Hit }): ComponentChildren {
  switch (kind) {
    case "posts": case "clips": return <li><a href={`/p/${x.id}`}>{String(x.text || "Публикация с видео").slice(0,180)}</a><span class="muted"> · {fullName(x.author as UserCard)}</span></li>;
    case "videos": return <li><a href={`/videos?video=${x.id}`}>{x.poster_url && <img class="search-video-cover" src={String(x.poster_url)} alt="" loading="lazy"/>}{String(x.title)}</a></li>;
    case "hikes": return <li><a href={`/events/${x.id}`}>{x.title}</a> <span class="muted">{dateFmt.format(new Date(x.starts_at))} · идут {x.going_count}{x.capacity ? ` из ${x.capacity}` : ""}</span></li>;
    case "routes": return <li><a href={x.url} target="_blank" rel="noopener">{x.title}</a> <span class="muted">{km(x.distance_m)}, набор {x.gain_m} м · {fullName(x.author as UserCard)}</span></li>;
    case "articles": return <li><a href={`/articles/${x.id}`}>{x.title}</a> <span class="muted">{fullName(x.author as UserCard)}</span></li>;
    case "users": return <li><Avatar user={x as unknown as UserCard} size={32} /> <a href={`/u/${x.username}`}>{fullName(x as unknown as UserCard)}</a> <span class="muted">@{x.username}</span></li>;
    case "communities": return <li><a href={`/c/${x.slug}`}>{x.name}</a> <span class="muted">{x.members_count} уч.</span></li>;
    default: return <li><a href={`/music?track=${x.id}`}>{x.artist} — {x.title}</a></li>;
  }
}

export function SearchPage() {
  const q = query("q") ?? "";
  const [type, setType] = useState<Kind | "all">(()=>tabs.some(([k])=>k===query("type"))?query("type") as Kind:"all");
  const res = useLoad(() => (q.trim().length < 2 ? Promise.resolve(null) :
    get<Record<string, Hit[]>>(`/search?q=${encodeURIComponent(q)}&type=${type}`)), [q, type]);
  const d = res.data;
  return (
    <section class="search-page">
      <h1>Поиск{q && `: ${q}`}</h1><a class="geo-entry" href="/search/geo">⌖ Фото и записи на карте</a>
      <div class="tabs" role="tablist">
        {tabs.map(([k, label]) => <button key={k} role="tab" aria-selected={type === k} class={type === k ? "tab on" : "tab"} onClick={() => setType(k)}>{label}</button>)}
      </div>
      {q.trim().length < 2 ? <Empty>Введите хотя бы две буквы: имя, название, исполнителя или тему публикации.</Empty> :
        res.error ? <ErrorLine error={res.error} /> : !d ? <Loading /> : type !== "all" ? (
          d.items.length === 0 ? <Empty>Ничего не нашлось. Попробуйте другое написание.</Empty> :
            <ul class="plain-list">{d.items.map((x) => <Item key={x.id} kind={type} x={x} />)}</ul>
        ) : sections.every((k) => !d[k]?.length) ? <Empty>Ничего не нашлось. Попробуйте другое написание.</Empty> : (
          <>{sections.filter((k) => d[k]?.length).map((k) => (
            <section key={k} class="search-section" data-kind={k}>
              <h2>{tabs.find(([t]) => t === k)![1]}</h2>
              <ul class="plain-list">{d[k].map((x) => <Item key={x.id} kind={k} x={x} />)}</ul>
              {d[k].length >= 5 && <button class="link" onClick={() => setType(k)}>Показать все</button>}
            </section>
          ))}</>
        )}
    </section>
  );
}
