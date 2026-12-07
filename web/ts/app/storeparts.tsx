import {h} from "../vendor/preact/index.js";
import {Icon} from "./shellparts.js";

export interface StoreListing {
 id:number; owner_id:number; name:string; no_code:boolean; kind:string; category:string;
 description:string; launch_url:string; published:boolean; revision:number; editor:boolean;
 blocks:{kind:string;text:string;url?:string}[];
}
export const storeKinds:Record<string,string>={miniapp:"Приложение",game:"Игра",plugin:"Плагин"};
const palette=["#177b68","#6355b6","#bd536b","#3576b6","#ac6b26","#457b43"];
export function appColor(id:number){return palette[Math.abs(id)%palette.length]}

export function StoreGlyph({name}:{name:string}) {
 const paths:Record<string,string>={
  apps:"M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
 phone:"M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM10 5h4M11 19h2",
  game:"M7 7h10c3 0 5 11 3 12-2 1-4-4-5-4H9c-1 0-3 5-5 4C2 18 4 7 7 7zM6 11h5M8.5 8.5v5M16 10h.1M18 12h.1",
  search:"M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM16 16l5 5",
  bookmark:"M6 3h12v18l-6-4-6 4z",
  plugin:"M9 3h6v4h3v5h-3v9H9v-9H6V7h3z",
 };
 return paths[name]?<svg class="store-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>:<Icon name={name}/>;
}
export function StoreIcon({name,color,large=false,letter}:{name:string;color:string;large?:boolean;letter?:string}) {
 return <span class={`store-icon${large?" store-icon-large":""}`} style={{background:color}} aria-hidden="true">{letter?<span>{letter.slice(0,1).toLocaleUpperCase("ru")}</span>:<StoreGlyph name={name}/>}</span>;
}
export function StoreBrand(){return <a class="store-brand" href="/services"><span class="store-brand-mark"><StoreGlyph name="apps"/></span><span>socialnet <b>apps</b></span></a>}
export function StoreCard({name,description,category,url,icon,color,saved,onSave,tag,onVisit}:{name:string;description:string;category:string;url:string;icon:string;color:string;saved:boolean;onSave:()=>void;tag:string;onVisit?:()=>void}) {
 return <article class="store-card">
  <a class="store-card-link" href={url} onClick={onVisit}>
   <StoreIcon name={icon} color={color}/><div class="store-card-copy"><h3>{name}</h3><span class="store-card-category">{category}</span><p>{description||"Откройте страницу приложения, чтобы узнать больше."}</p><span class="store-card-tag">{tag}</span></div>
  </a>
  <button class="store-save" type="button" aria-pressed={saved} aria-label={`${saved?"Убрать из избранного":"В избранное"}: ${name}`} onClick={onSave}><StoreGlyph name="bookmark"/></button>
 </article>;
}
export function StoreFacts({category,kind,access}:{category:string;kind:string;access:string}) {
 return <dl class="store-facts"><div><dt>Категория</dt><dd>{category}</dd></div><div><dt>Формат</dt><dd>{kind}</dd></div><div><dt>Запуск</dt><dd>{access}</dd></div></dl>;
}
