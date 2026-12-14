import {h} from "../vendor/preact/index.js";
import {useEffect, useState} from "../vendor/preact/hooks.js";
import {services} from "./servicecatalog.js";

export interface Design {
  name:string; mark:string; tagline:string; palette:string; home:string[]; disabled:string[];
}
export interface Published {revision:number;design:Design;previous?:Design}
export const defaults:Design={name:"socialnet",mark:"S",palette:"blue",tagline:"",home:[],disabled:[]};
export const modules=["dating","market","games","spoken","loyalty","booking","forms","clips"];
export const choices=[...modules,"music","videos","photos","studio","communities","hikes","calls","collections","documents","assistant","live","services"];
export function label(id:string){return services.find(s=>s.url==="/"+id)?.name??"Сервисы"}
export function blocked(design:Design,path:string) {
  const [first,second]=path.split("?")[0].slice(1).split("/");
  return design.disabled.includes(first==="services" ? second : first);
}
let current=defaults, revision=-1;
const watchers=new Set<(design:Design)=>void>();
export function publishNetwork(data:Published){
  if(!data?.design || !Number.isInteger(data.revision)||data.revision<revision)return;
  current=data.design;
  revision=data.revision;
  document.documentElement.dataset.network=current.palette;
  document.title=current.name;
  watchers.forEach(fn=>fn(current));
}
export function useNetwork(){
  const [value,setValue]=useState(current);
  useEffect(()=>{watchers.add(setValue);setValue(current);return ()=>{watchers.delete(setValue)}},[]);
  return value;
}
export function loadNetwork(){
  // A configuration error must not prevent login or offline access.
  void fetch("/api/v1/client-config",{cache:"no-store",credentials:"same-origin"})
    .then(async r=>{if(r.ok)publishNetwork((await r.json()).network)}).catch(()=>{});
}
export function NetworkHome({design}:{design:Design}){
  if(!design.home.length&&!design.tagline)return null;
  return <section class="network-home" aria-label="Быстрый доступ">
    {design.tagline&&<strong>{design.tagline}</strong>}
    <div>{design.home.map(k=><a href={"/"+k} key={k}>{label(k)}</a>)}</div>
  </section>
}
