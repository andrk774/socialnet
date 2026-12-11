import {h} from '../vendor/preact/index.js';
import {useState} from '../vendor/preact/hooks.js';
import {get,post,signedIn} from './api.js';
import {ErrorLine,useLoad} from './ui.js';
import {can} from './session.js';

// Collect code locations only. Exception messages, URLs with parameters,
// document contents and account information never enter the event payload.
export function installErrorCapture(){
 let budget=5,lastReset=Date.now();
 const send=(error:unknown,fallback='Error')=>{
  if(!signedIn())return;if(Date.now()-lastReset>60000){budget=5;lastReset=Date.now()}if(budget--<=0)return;
  const e=error instanceof Error?error:null,names=['Error','TypeError','ReferenceError','SyntaxError','RangeError','URIError'];
  const type=e&&names.includes(e.name)?e.name:fallback;
  const frames:string[]=[];for(const line of (e?.stack??'').split('\n')){
   const match=line.match(/(https?:\/\/[^\s)]+):(\d+):(\d+)\)?$/);if(!match)continue;
   try{const url=new URL(match[1]);if(url.origin===location.origin&&/^\/static\/app\/[a-zA-Z0-9_-]{1,80}\.js$/.test(url.pathname))frames.push(`${url.pathname}:${match[2]}:${match[3]}`)}catch{}
  }
  const first=location.pathname.split('/')[1],component=first===''?'feed':first==='im'?'messages':['videos','clips'].includes(first)?'video':['music','booking','workflows'].includes(first)?first:'other';
  void post('/error-events',{type,component,frames:frames.slice(0,12)}).catch(()=>{});
 };
 window.addEventListener('error',event=>{if(event.error)send(event.error)});
 window.addEventListener('unhandledrejection',event=>send(event.reason,'UnhandledRejection'));
}
type Group={fingerprint:string;product:string;source:string;exception_type:string;component:string;frames:string[];occurrences:number;first_seen:string;last_seen:string;resolved_at:string|null};
export function ErrorTrackerPage(){
 const load=useLoad(()=>get<{items:Group[]}>('/error-groups'),[]),[error,setError]=useState<unknown>(null),[busy,setBusy]=useState('');
 return <section class="discover"><header class="discover-hero"><div><span class="discover-eyebrow">MANGO ERROR TRACKER</span><h1>Ошибки приложения</h1><p>Сбои подключённых приложений, Android и фоновых задач сгруппированы по месту возникновения. Повторное событие открывает решённую группу.</p></div></header><ErrorLine error={error??load.error}/><button onClick={load.reload}>Обновить</button>{load.data?.items.length===0&&<p>Собранных ошибок пока нет.</p>}<div class="discover-grid">{load.data?.items.map(g=><article class="discover-card" key={g.fingerprint}><div class="discover-card-body"><h2>{g.exception_type}</h2><p>{g.product} · {g.source} · {g.component}</p><p>{g.occurrences} событий · {g.resolved_at?'Решено':'Открыто'}</p><p>Последнее: {new Date(g.last_seen).toLocaleString()}</p><details><summary>Места в коде</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">{g.frames.join('\n')}</pre></details>{!g.resolved_at&&can('system.manage')&&<button disabled={!!busy} onClick={async()=>{setBusy(g.fingerprint);try{await post('/error-groups/'+g.fingerprint+'/resolve');load.reload()}catch(e){setError(e)}finally{setBusy('')}}}>Отметить решённой</button>}</div></article>)}</div></section>
}
