import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { checkLink } from "./link-safety.js";
import { linkCheckEnabled, setLinkCheckEnabled } from "./link-preferences.js";
import { ErrorLine } from "./ui.js";

type State="checking"|"opening"|"blocked"|"warning"|"unavailable"|"paused";
export function LinkCheckPage() {
 const [hash,setHash]=useState(location.hash);const [attempt,setAttempt]=useState(0);const [paused,setPaused]=useState(false);
 const [state,setState]=useState<State>("checking");const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{const update=()=>{setPaused(false);setHash(location.hash);};window.addEventListener("hashchange",update);return()=>window.removeEventListener("hashchange",update);},[]);
 let raw="";try{raw=decodeURIComponent(hash.slice(1));}catch{/* The local validator rejects an empty destination. */}
 const result=checkLink(raw);
 useEffect(()=>{
  const previous=document.querySelector<HTMLMetaElement>('meta[name="referrer"]');const old=previous?.content;const meta=previous||document.createElement("meta");meta.name="referrer";meta.content="no-referrer";if(!previous)document.head.appendChild(meta);
  return()=>{if(previous)meta.content=old||"";else meta.remove();};
 },[]);
 useEffect(()=>{
  const controller=new AbortController();let canceled=false;let redirect:ReturnType<typeof setTimeout>|undefined;
  const timeout=setTimeout(()=>controller.abort(),10000);
  heading.current?.focus();
  const open=()=>{setState("opening");redirect=setTimeout(()=>{if(!canceled)location.replace(result.url);},800);};
  if(result.blocked)setState("blocked");
  else if(paused)setState("paused");
  else if(!linkCheckEnabled())open();
  else {setState("checking");void(async()=>{try{
   const response=await fetch("/api/v1/links/check",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url:result.url}),credentials:"same-origin",cache:"no-store",signal:controller.signal});
   if(!response.ok)throw new Error("check unavailable");const data=await response.json();if(canceled)return;
   if(data.status==="blocked")setState("blocked");else if(data.status!=="no_known_threats")setState("unavailable");else if(result.reasons.length)setState("warning");else open();
  }catch{if(!canceled)setState("unavailable");}finally{clearTimeout(timeout);}})();}
  return()=>{canceled=true;controller.abort();clearTimeout(timeout);if(redirect)clearTimeout(redirect);};
 },[raw,attempt,paused]);
 const titles:Record<State,string>={checking:"Проверяем ссылку…",opening:"Открываем сайт…",blocked:"Переход заблокирован",warning:"Проверьте адрес сайта",unavailable:"Проверка временно недоступна",paused:"Переход отменён"};
 return <main class="link-check" id="main"><section class="link-check-card" data-state={result.blocked?"blocked":state} aria-labelledby="link-check-title">
 <a class="link-check-brand" href="/"><span class="brand-mark" aria-hidden="true">S</span>socialnet</a>
 <div class="link-check-layout">
 <div class="link-check-portrait" aria-hidden="true"><img src="/static/link-bengal.webp" width="480" height="480" alt="" fetchpriority="high"/></div>
 <div class="link-check-info">
 <p class="link-check-eyebrow">Внешняя ссылка</p>
 <h1 ref={heading} tabIndex={-1} id="link-check-title" aria-live="polite">{titles[result.blocked?"blocked":state]}</h1>
 {result.host&&<div class="link-check-address"><small>Адрес сайта</small><strong dir="ltr">{result.host}</strong><details><summary>Полная ссылка</summary><code dir="ltr">{result.url}</code></details></div>}
 {result.reasons.length>0&&<ul class="link-check-warnings">{result.reasons.map(reason=><li key={reason}>{reason}</li>)}</ul>}
 {state==="checking"&&<p>Сверяем адрес с базой известных фишинговых ссылок. После проверки сайт откроется автоматически.</p>}
 {state==="opening"&&<p>{linkCheckEnabled()?"Совпадений в базе не найдено. Переходим на сайт.":"Проверка отключена в настройках этого браузера. Переходим на сайт."}</p>}
 {state==="blocked"&&!result.blocked&&<p>Адрес найден в базе фишинговых ссылок. Автоматический переход остановлен.</p>}
 {state==="unavailable"&&<p>Не удалось получить результат проверки. Автоматический переход остановлен.</p>}
 <div class="link-check-actions"><a class="link-check-back" href="/">Остаться в SocialNet</a>{(state==="opening"||state==="checking")&&<button onClick={()=>setPaused(true)}>Отменить переход</button>}
 {state==="unavailable"&&<button onClick={()=>{setPaused(false);setAttempt(n=>n+1);}}>Повторить проверку</button>}
 {!result.blocked&&["warning","unavailable","paused"].includes(state)&&<a class="link-check-go" href={result.url} data-link-approved="true" target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Перейти на сайт<svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12 12 4M4 4h8v8"/></svg></a>}</div>
 <p class="link-check-footnote">База: Phishing.Database. Проверка известных фишинговых адресов не сканирует файлы и содержимое сайта. <a href="/settings?tab=security">Настройки проверки</a></p>
 </div></div></section></main>;
}

export function LinkSecuritySetting(){
 const [enabled,setEnabled]=useState(linkCheckEnabled);const [error,setError]=useState<unknown>(null);
 return <section><h3>Проверка ссылок</h3><label class="row"><input type="checkbox" checked={enabled} onChange={e=>{const value=e.currentTarget.checked;try{setLinkCheckEnabled(value);setEnabled(value);setError(null);}catch(err){setError(err);}}}/>Проверять внешние ссылки перед переходом</label><p class="muted">После проверки по базе известных фишинговых ссылок сайт открывается автоматически. Настройка действует в этом браузере.</p><ErrorLine error={error}/></section>;
}
