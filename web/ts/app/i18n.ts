import { useEffect, useState } from "../vendor/preact/hooks.js";
import { catalog } from "./i18n-catalog.js";

export type Locale="ru"|"en";
let locale:Locale="ru", strings:Record<string,string>={}, generation=0;
try {if(localStorage.getItem("sn-locale")==="en")locale="en";}catch{}
const listeners=new Set<()=>void>();
const sourceKeys=new Map<string,string>(Object.entries(catalog).map(([key,value])=>[value.ru,key]));
function notify(){document.documentElement.lang=locale;listeners.forEach(fn=>fn());}
export function translate(key:string,values:Record<string,string|number>={}) {
 const fallback=(catalog as Record<string,Record<Locale,string>>)[key];
 const text=strings[key]??fallback?.[locale]??key;
 return text.replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g,(whole,name:string)=>Object.prototype.hasOwnProperty.call(values,name)?String(values[name]):whole);
}
export function tr(source:string){const key=sourceKeys.get(source);return key?translate(key):source;}
export async function setLocale(value:Locale) {
 locale=value;strings={};const current=++generation;
 try{localStorage.setItem("sn-locale",value);}catch{}
 notify();
 try {
  const response=await fetch(`/api/v1/localization/${value}`,{credentials:"omit",cache:"no-cache"});
  if(!response.ok)throw new Error("localization unavailable");
  const data=await response.json();if(current!==generation||data.locale!==value||!data.strings)return;
  for(const [key,text] of Object.entries(data.strings))if(Object.prototype.hasOwnProperty.call(catalog,key)&&typeof text==="string"&&text.length<=8000)strings[key]=text;
  notify();
 }catch{/* Embedded strings keep the interface usable when offline. */}
}
export function useLocale(){const [,update]=useState(0);useEffect(()=>{const fn=()=>update(n=>n+1);listeners.add(fn);return()=>{listeners.delete(fn);};},[]);return locale;}
export function loadLocale(){return setLocale(locale);}
