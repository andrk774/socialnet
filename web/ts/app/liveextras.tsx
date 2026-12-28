import { confirmTransfer } from "./wallet-guard.js";
import { celebrate } from "./socialmotion.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, get, post } from "./api.js";
import { me as currentUser, useMe } from "./session.js";
import { ErrorLine } from "./ui.js";

// Only supported video IDs are embedded; arbitrary external URLs never become frames.
export function youtubeID(value:string):string|null {
 try {
  const u=new URL(value);if(u.protocol!=="https:"||u.username||u.password||u.port)return null;
  const parts=u.pathname.split("/").filter(Boolean);let id:string|null=null;
  if(u.hostname==="youtu.be"&&parts.length===1)id=parts[0];
  if(["youtube.com","www.youtube.com","m.youtube.com"].includes(u.hostname)) {
   if(u.pathname==="/watch")id=u.searchParams.get("v");
   else if(parts.length===2&&["live","embed","shorts"].includes(parts[0]))id=parts[1];
  }
  return id&&/^[A-Za-z0-9_-]{11}$/.test(id)?id:null;
 }catch{return null}
}

export function ExternalLive({url,title}:{url:string;title:string}) {
 const id=youtubeID(url);const [loaded,setLoaded]=useState(false);
 useEffect(()=>setLoaded(false),[url]);
 return <div class="live-external-player">
  {id?<div class="live-youtube-stage">{loaded?<iframe src={`https://www.youtube-nocookie.com/embed/${id}?playsinline=1`} title={`YouTube: ${title}`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>:<div class="live-embed-prompt"><span class="live-source-label">YOUTUBE</span><h2>Смотрите эфир здесь</h2><p>При загрузке плеера браузер подключится к YouTube.</p><button class="live-primary" onClick={()=>setLoaded(true)}>Загрузить плеер YouTube</button></div>}</div>:<div class="live-external"><h2>Эфир на внешней площадке</h2><p>Для этой площадки просмотр доступен на её сайте. Обсуждение — здесь.</p></div>}
  <div class="live-external-footer"><a href={url} target="_blank" rel="noopener noreferrer">Открыть на {id?"YouTube":"сайте трансляции"} ↗</a>{id&&<small>Если плеер недоступен или автор запретил встраивание, откройте видео по ссылке.</small>}</div>
 </div>;
}

type SuggestedStream={id:number;owner_id:number;title:string;starts_at:string;status:string;recording_id?:string;external_url:string};
export function LiveRecommendations({id,owner}:{id:number;owner:number}) {
 const [items,setItems]=useState<SuggestedStream[]|null>(null),[error,setError]=useState<unknown>(null),[attempt,setAttempt]=useState(0);
 useEffect(()=>{let stopped=false;setError(null);setItems(null);get<{items:SuggestedStream[]}>("/live").then(r=>{if(!stopped)setItems((r.items||[]).filter(x=>x.id!==id&&(x.status!=="ended"||x.recording_id||x.external_url)).sort((a,b)=>{const score=(x:SuggestedStream)=>(x.status==="live"?4:x.status==="scheduled"?2:0)+(x.owner_id===owner?1:0);return score(b)-score(a)||b.id-a.id}).slice(0,5))},e=>{if(!stopped)setError(e)});return()=>{stopped=true}},[id,owner,attempt]);
 return <section class="live-recommendations" aria-labelledby="live-recommendations-title"><h2 id="live-recommendations-title">Ещё посмотреть</h2><p class="live-muted">Сначала прямые эфиры и встречи этого автора</p>{error?<div><ErrorLine error={error}/><button class="live-secondary" onClick={()=>setAttempt(n=>n+1)}>Повторить загрузку</button></div>:items===null?<p role="status">Подбираем эфиры…</p>:items.length===0?<p class="live-muted">Других доступных эфиров пока нет.</p>:<ul>{items.map(x=><li key={x.id}><a href={`/live/${x.id}`}><span class={`live-recommendation-art ${x.status==="live"?"is-live":""}`} aria-hidden="true">{x.status==="live"?"LIVE":"▶"}</span><span><strong>{x.title}</strong><small>{x.status==="live"?"В эфире":x.status==="scheduled"?"Запланирован":"Завершён"}{x.owner_id===owner?" · Этот автор":""}</small></span></a></li>)}</ul>}</section>;
}

type SupportAttempt={key:string;amount:number};
export function LiveSupport({id,owner}:{id:number;owner:number}) {
 const me=useMe(),[open,setOpen]=useState(false),[amount,setAmount]=useState("10"),[balance,setBalance]=useState<number|null>(null),[error,setError]=useState<unknown>(null),[busy,setBusy]=useState(false),[pending,setPending]=useState<SupportAttempt|null>(null),[receipt,setReceipt]=useState<number|null>(null);
 const lock=useRef(false),mounted=useRef(true);const storageKey=`live-support:${me?.id}:${owner}:${id}`;
 useEffect(()=>{mounted.current=true;try{const v=JSON.parse(sessionStorage.getItem(storageKey)||"null");if(v&&typeof v.key==="string"&&Number.isInteger(v.amount)&&v.amount>0&&v.amount<=1000000){setPending(v);setAmount(String(v.amount));setOpen(true)}}catch{}return()=>{mounted.current=false}},[storageKey]);
 useEffect(()=>{if(!open||!me||me.id===owner)return;let stopped=false;get<{balance:number}>("/wallet").then(r=>{if(!stopped)setBalance(r.balance)},e=>{if(!stopped)setError(e)});return()=>{stopped=true}},[open,me?.id,owner]);
 async function send(){
  if(lock.current)return;const n=Number(amount);if(!Number.isSafeInteger(n)||n<1||n>1000000)return;
  lock.current=true;setBusy(true);setError(null);
  try {
   const attempt=pending||{key:crypto.randomUUID(),amount:n};
   if (!await confirmTransfer({amount:attempt.amount,recipient:`Автор эфира №${id} (ID ${owner})`,kind:"live"})) return;
   if(!mounted.current || currentUser()?.id!==me?.id) return;
   // Persist before sending; retries after a lost response reuse exactly the same operation.
   sessionStorage.setItem(storageKey,JSON.stringify(attempt));setPending(attempt);
   const r=await post<{transaction_id:number;balance:number}>("/wallet/transfer",{to_user_id:owner,amount:attempt.amount,memo:`Поддержка эфира #${id}`,idempotency_key:attempt.key});
   celebrate("coins");sessionStorage.removeItem(storageKey);if(mounted.current){setPending(null);setReceipt(r.transaction_id);setBalance(r.balance)}
  }catch(e){if(mounted.current){setError(e instanceof ApiError&&e.code==="insufficient_funds"?new Error("Недостаточно монет. Пополните кошелёк или уменьшите сумму."):e instanceof ApiError&&e.code==="wallet_debt"?new Error("Переводы недоступны до погашения долга в кошельке."):e);if(e instanceof ApiError&&["insufficient_funds","wallet_debt","email_not_verified","blocked","not_found","validation_failed","rate_limited"].includes(e.code)){sessionStorage.removeItem(storageKey);setPending(null)}}}
  finally{lock.current=false;if(mounted.current)setBusy(false)}
 }
 return <section class="live-support" aria-labelledby="live-support-title"><div><span class="live-support-heart" aria-hidden="true">♡</span><h2 id="live-support-title">Поддержать автора</h2><p>Разовый перевод монет SocialNet без подписки. Автор увидит ваше имя в кошельке и уведомлении. В чате эфира перевод не появится.</p></div>
  {me?.id===owner?<a class="live-secondary" href="/wallet">Мой кошелёк</a>:!me?.email_verified?<p>Для переводов подтвердите почту в <a href="/settings">настройках</a>.</p>:receipt!==null?<p role="status">Спасибо за поддержку! Перевод №{receipt} сохранён в <a href="/wallet">кошельке</a>.</p>:!open?<button class="live-secondary" onClick={()=>setOpen(true)}>Поддержать монетами</button>:<form onSubmit={e=>{e.preventDefault();void send()}}>
   <p>Получатель: автор этого эфира, ID {owner}. {balance!==null&&`Ваш баланс: ${balance} монет.`}</p>
   <label>Сумма, монет<input type="number" min="1" max="1000000" step="1" required value={amount} disabled={busy||!!pending} onInput={e=>setAmount(e.currentTarget.value)}/></label>
   <ErrorLine error={error}/>{pending&&!busy&&<p role="status">Повторная проверка использует тот же номер перевода и не списывает монеты дважды.</p>}
   {!pending&&balance!==null&&Number(amount)>balance&&<p>Недостаточно монет. <a href="/wallet">Открыть кошелёк</a></p>}
   <button class="live-primary" disabled={busy||(!pending&&(balance===null||Number(amount)>balance))}>{busy?"Проверяем перевод…":pending?"Проверить / повторить перевод":`Подтвердить перевод ${amount||"0"} монет`}</button>
   {!pending&&<button type="button" class="live-secondary" disabled={busy} onClick={()=>setOpen(false)}>Отмена</button>}
  </form>}
 </section>;
}
