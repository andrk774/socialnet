import {h} from "../vendor/preact/index.js";
import {useMemo} from "../vendor/preact/hooks.js";
import type {Post} from "./api.js";

type Format="Видео"|"Музыка"|"Фото"|"Запись";

// Reuse public cards from this response. Never issue a search or expand visibility.
export function mixByTag(items:Post[]){
 const tags=new Map<string,Map<Format,number>>();
 const seen=new Set<number>();
 for(const p of items){
  if(p.audience!=="everyone"||p.studio?.trial||seen.has(p.id))continue;
  seen.add(p.id);
  const format:Format=p.videos.length?"Видео":p.tracks.length?"Музыка":p.photos.length?"Фото":"Запись";
  const words=(p.text.toLowerCase().match(/(?:^|\s)#[\p{L}\p{N}_]{3,40}(?![\p{L}\p{N}_])/gu)??[]).slice(0,6);
  for(const word of words){
   const tag=word.trim(),group=tags.get(tag)??new Map<Format,number>();
   if(!group.has(format))group.set(format,p.id);
   tags.set(tag,group);
   if(group.size>=3)return {tag,group};
  }
 }
 return null;
}

export function TopicMix({items}:{items:Post[]}){
 const mix=useMemo(()=>mixByTag(items),[items]);
 if(!mix)return null;
 return <aside class="topic-mix feed-top-card" aria-label="Тема в трёх форматах">
  <div><strong>{mix.tag}</strong><small>Одна тема в трёх форматах из вашей ленты</small></div>
  <nav aria-label="Открыть публикацию по теме">
   {Array.from(mix.group,([name,id])=><a key={id} href={"/p/"+id}>{name}</a>)}
  </nav>
 </aside>;
}
